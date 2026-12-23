"""Mail Alias Audit: count incoming mail to the old-domain aliases of Google Workspace users, export metrics to VictoriaMetrics.

Read-only: Directory users.list and Gmail messages.list/get (format=metadata, a few headers). No bodies, no writes to Google.
Local run:  python -m mail_audit --once --dry-run --options opts.json --key key.json --data-dir DIR
Env overrides (local runs): MAILAUDIT_ADMIN, MAILAUDIT_KEY.
"""
import argparse
import hashlib
import json
import logging
import os
import signal
import sys
import time
import urllib.error
from pathlib import Path

from . import metrics, parse
from .store import Store

# The Supervisor passes the version from config.yaml as BUILD_VERSION (see Dockerfile).
VERSION = os.environ.get("ADDON_VERSION") or "unknown"
log = logging.getLogger("mail_audit")
DEFAULTS = {"admin_user": "", "old_domain": "butenko.by", "key_json": "", "key_file": "service-account.json", "interval": 15,
            "backfill_days": 90, "victoria_url": "http://1bd4a9fb-victoria-metrics:8428", "log_level": "info"}
OVERLAP_MS = 24 * 3600 * 1000     # re-read the last day each cycle; the primary key drops duplicates
KEY_DIR = Path("/config")         # map addon_config -> /config inside the container


def tag(user):
    """Short stable tag for logs instead of the address."""
    return hashlib.sha1(user.encode()).hexdigest()[:6]


def load_options(path):
    opts = dict(DEFAULTS)
    try:
        opts.update(json.loads(Path(path).read_text(encoding="utf-8")))
    except (OSError, ValueError):
        pass
    if os.environ.get("MAILAUDIT_ADMIN"):
        opts["admin_user"] = os.environ["MAILAUDIT_ADMIN"]
    return opts


def load_key(opts, key_arg=None):
    """Service-account key as a dict: the pasted option key_json, else a file. Returns None (never the content) on problems."""
    try:
        if opts.get("key_json") and not key_arg:
            info = json.loads(opts["key_json"])
        else:
            info = json.loads(Path(key_arg or os.environ.get("MAILAUDIT_KEY") or KEY_DIR / opts["key_file"]).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return info if isinstance(info, dict) and info.get("private_key") and info.get("client_email") else None


def build_query(direction, alias, start_ms):
    if direction == "out":  # sent from the old address (the From header)
        return "from:%s in:sent after:%d" % (alias, start_ms // 1000)
    return "(to:%s OR cc:%s OR deliveredto:%s) after:%d -in:sent -in:drafts" % (alias, alias, alias, start_ms // 1000)


def folder_of(msg, direction):
    """Folder at first sight: spam / trash from the Gmail labels, everything else (also archived) is 'inbox'."""
    if direction == "out":
        return "sent"
    labels = set(msg.get("labelIds", []))
    return "trash" if "TRASH" in labels else "spam" if "SPAM" in labels else "inbox"


def poll_user(box, store, user, aliases, backfill_ms, now_ms, reread=False):
    """Fetch new messages of one mailbox. Returns (fetched, counted).

    reread=True (one-time migration to 0.1.2): ignore the stored `since` and read the whole backfill window again, now with
    spam and trash; messages already stored are skipped (they keep their folder).
    """
    watched = set(aliases)
    fetched = counted = 0
    for alias in aliases:
        for direction in ("in", "out"):
            since = store.since(user, alias, direction)
            start = (since - OVERLAP_MS) if since and not reread else (now_ms - backfill_ms)
            for mid in box.ids(build_query(direction, alias, start), spam_trash=(direction == "in")):
                if store.seen(user, mid):
                    continue
                msg = box.headers(mid, parse.HEADERS)
                fetched += 1
                found, found_alias, via, reason = parse.classify(msg, watched)
                h = parse.header_map(msg)
                peer = ""
                if found == "in":
                    peer = parse.sender_addr(h)
                elif found == "out":
                    peer = parse.recipient_addr(h)
                store.add(user, mid, int(msg.get("internalDate", now_ms)), found, found_alias, via or reason,
                          peer, parse.domain_of(peer) if peer else ("unknown" if found else ""),
                          folder_of(msg, found) if found else None)
                counted += 1 if found else 0
            store.set_since(user, alias, direction, now_ms)
            store.commit()
    return fetched, counted


def cycle(opts, google, store, backfill_ms):
    """One poll of all mailboxes. Returns (metric lines, users whose backfill is in the lines and not yet marked done)."""
    now_ms = int(time.time() * 1000)
    users = google.users(opts["old_domain"])
    aliases_by_user = dict(users)
    poll_ok, last_poll = {}, {}
    for user, aliases in users:
        try:
            fetched, counted = poll_user(google.mailbox(user), store, user, aliases, backfill_ms, now_ms,
                                         reread=not store.get_meta("fo:" + user))
            store.set_meta("fo:" + user, str(now_ms // 1000))  # one-time spam/trash re-read done
            poll_ok[user] = 1
            store.set_meta("lastok:" + user, str(now_ms // 1000))
            log.info("user %s: %d aliases, %d new messages fetched, %d counted", tag(user), len(aliases), fetched, counted)
        except Exception as e:  # one broken mailbox (no delegation, quota) must not stop the others
            poll_ok[user] = 0
            status = getattr(getattr(e, "resp", None), "status", "")
            log.warning("user %s: poll failed (%s %s)", tag(user), type(e).__name__, status)
        last_poll[user] = int(store.get_meta("lastok:" + user) or 0)
    store.commit()
    last_ms = {(d, u, a): store.last_ms(u, a, d) for u, al in users for a in al for d in ("in", "out")}
    lines, pending = [], []
    for user, _ in users:  # first successful poll of a user: hourly history of the backfill window
        if poll_ok[user] and not store.get_meta("bf2:" + user):
            lines += metrics.backfill(store.times(user), now_ms - backfill_ms, now_ms, user)
            pending.append(user)
    lines += metrics.live(store.totals(), aliases_by_user, last_ms, poll_ok, last_poll, now_ms / 1000)
    return lines, pending


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--once", action="store_true", help="run one cycle and exit")
    ap.add_argument("--dry-run", action="store_true", help="print a summary of the metrics, do not push them")
    ap.add_argument("--options", default="/data/options.json")
    ap.add_argument("--key", help="service-account key file (default: option key_json, else <addon config>/<key_file>, or MAILAUDIT_KEY)")
    ap.add_argument("--data-dir", help="folder of the SQLite file (default: the folder of --options)")
    a = ap.parse_args(argv)
    opts = load_options(a.options)
    logging.basicConfig(level=getattr(logging, str(opts["log_level"]).upper(), logging.INFO),
                        format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
    key = load_key(opts, a.key)
    if not opts["admin_user"] or key is None:
        log.error("admin_user is not set, or the key is missing or is not a service-account JSON (option key_json or the key file)")
        return 2
    from .google import Google  # imported late so the pure modules and tests need no Google libraries
    data_dir = Path(a.data_dir or Path(a.options).resolve().parent)
    store = Store(str(data_dir / "mail.sqlite"))
    google = Google(key, opts["admin_user"])
    backfill_ms = int(opts["backfill_days"]) * 86400 * 1000
    log.info("Mail Alias Audit %s: old domain %s, every %s min, backfill %s days%s", VERSION, opts["old_domain"],
             opts["interval"], opts["backfill_days"], " (dry run)" if a.dry_run else "")
    failures = 0
    if not (a.once or a.dry_run):
        # PID 1 ignores SIGTERM by default: the add-on was killed after 10 s (exit 137) and stayed in state "error".
        signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    while True:
        started = time.monotonic()
        try:
            lines, pending = cycle(opts, google, store, backfill_ms)
            if a.dry_run:
                names = {}
                for ln in lines:
                    names[ln.split("{")[0]] = names.get(ln.split("{")[0], 0) + 1
                print("metrics lines:", names)
            else:
                metrics.push(opts["victoria_url"], lines)
                for user in pending:  # only after a successful push, so a failed push repeats the history
                    store.set_meta("bf2:" + user, str(int(time.time())))
                store.commit()
                if failures:
                    log.info("recovered")
                failures = 0
        except (urllib.error.URLError, OSError) as e:
            failures += 1
            log.error("cycle failed (%d in a row): %s", failures, type(e).__name__)
        except Exception as e:
            failures += 1
            status = getattr(getattr(e, "resp", None), "status", "")
            log.error("cycle failed (%d in a row): %s %s", failures, type(e).__name__, status)
        if a.once:
            return 0 if not failures else 1
        time.sleep(max(30, int(opts["interval"]) * 60 - (time.monotonic() - started)))


if __name__ == "__main__":
    sys.exit(main())
