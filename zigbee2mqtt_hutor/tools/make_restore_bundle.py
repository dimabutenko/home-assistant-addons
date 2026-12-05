"""Build the restore_bundle option value from a folder. Usage: python make_restore_bundle.py FOLDER OUTPUT_FILE

FOLDER holds configuration.yaml, coordinator_backup.json, database.db (and optionally state.json).
The base64 text goes to OUTPUT_FILE only, never to stdout. It contains the network key: delete the file after use.
"""
import base64
import io
import sys
import tarfile
from pathlib import Path

REQUIRED = ("configuration.yaml", "coordinator_backup.json", "database.db")
OPTIONAL = ("state.json",)
MAX_TOTAL = 2 * 1024 * 1024


def _plain(info):
    info.uid = info.gid = 0
    info.uname = info.gname = ""
    return info


def build(folder):
    buf = io.BytesIO()
    total = 0
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for name in REQUIRED + OPTIONAL:
            f = Path(folder) / name
            if not f.is_file():
                if name in REQUIRED:
                    raise SystemExit(f"missing {name} in {folder}")
                continue
            total += f.stat().st_size
            tar.add(f, arcname=name, filter=_plain)
    if total > MAX_TOTAL:
        raise SystemExit("files are larger than 2 MB unpacked; the add-on would refuse the bundle")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def main(argv):
    if len(argv) != 3:
        raise SystemExit(__doc__)
    text = build(argv[1])
    out = Path(argv[2])
    out.write_text(text, encoding="ascii")
    print(f"wrote {len(text)} characters to {out.name}")


if __name__ == "__main__":
    main(sys.argv)
