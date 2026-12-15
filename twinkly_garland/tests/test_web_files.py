"""What the browser may keep of the built page: the hashed files for good, the rest not."""
import asyncio
import tempfile
from pathlib import Path

import harness  # noqa: F401  (a temporary DATA_DIR)

from app import main


async def check() -> None:
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder) / "media").mkdir()
        names = ["main-CWZPL2US.js", "chunk-x5Avlw_W.js", "styles-7WEB7C62.css", "media/roboto-latin-LOX3CHMS.woff2",
                 "index.html", "3rdpartylicenses.txt"]
        for name in names:
            (Path(folder) / name).write_text("x")
        files = main.WebFiles(directory=folder)

        async def cache(name, *headers):
            got = await files.get_response(str(Path(name)), {"type": "http", "method": "GET", "headers": list(headers)})
            return got.status_code, got.headers["cache-control"], got.headers.get("etag", "")

        for name in names[:4]:
            status, control, etag = await cache(name)
            assert status == 200 and "immutable" in control, (name, control)
            status, control, _ = await cache(name, (b"if-none-match", etag.encode()))
            assert status == 304 and "immutable" in control, (name, status, control)
        for name in names[4:]:
            assert (await cache(name))[:2] == (200, "no-cache"), name


asyncio.run(check())
print("web files: ok")
