"""Pure functions: which old alias a message was delivered to, and the sender domain. No network, no I/O."""
from email.utils import getaddresses, parseaddr

HEADERS = ["From", "To", "Cc", "Delivered-To", "X-Original-To", "Date"]


def header_map(msg):
    """{lowercased header name: [values]} from a Gmail message resource (format=metadata)."""
    out = {}
    for h in msg.get("payload", {}).get("headers", []):
        out.setdefault(h["name"].lower(), []).append(h["value"])
    return out


def addresses(values):
    return {a.lower() for _, a in getaddresses(values) if a}


def domain_of(addr):
    return addr.rsplit("@", 1)[1].strip(">").strip() if "@" in addr else "unknown"


def sender_addr(headers):
    for v in headers.get("from", []):
        addr = parseaddr(v)[1].lower()
        if addr:
            return addr
    return ""


def sender_domain(headers):
    return domain_of(sender_addr(headers))


def recipient_addr(headers):
    """First To recipient (else first Cc): the counterpart of an outgoing message."""
    for key in ("to", "cc"):
        for _, a in getaddresses(headers.get(key, [])):
            if a:
                return a.lower()
    return ""


def classify(msg, aliases):
    """Return (direction, alias, via, reason).

    direction: 'in' (arrived at an old alias), 'out' (sent from an old alias, From header) or None (not counted).
    via: 'delivered' (Delivered-To / X-Original-To, reliable), 'tocc' (To/Cc only), 'from' (outgoing).
    reason: why direction is None ('draft', 'outgoing-other', 'no-match'); '' otherwise.
    aliases: set of lowercased watched addresses of this mailbox.
    """
    labels = set(msg.get("labelIds", []))
    h = header_map(msg)
    if "DRAFT" in labels:
        return None, None, "", "draft"
    if "SENT" in labels:
        frm = sender_addr(h)
        if frm in aliases:
            return "out", frm, "from", ""
        return None, None, "", "outgoing-other"  # sent from the new address, e.g. a mail to an old alias
    delivered = addresses(h.get("delivered-to", []) + h.get("x-original-to", []))
    hit = sorted(delivered & aliases)
    if hit:
        return "in", hit[0], "delivered", ""
    named = addresses(h.get("to", []) + h.get("cc", []))
    hit = sorted(named & aliases)
    if hit:
        return "in", hit[0], "tocc", ""
    return None, None, "", "no-match"
