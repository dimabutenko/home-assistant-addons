"""The preview of the editor: one stream of frames at the frame rate of the garland."""
import asyncio
import base64
import json
import time

import harness  # noqa: F401  (a temporary DATA_DIR)

from app import layered, main

FPS = 20


def session() -> str:
    layout = harness.layouts()["wall"]
    item = {**layered.default_item("wave", "t"),
            "bind": {"brightness": {"sensor": {"entity": "sensor.x"}, "from": 0.1, "to": 1.0}}}
    return main._new_session(layered.LayeredScene(item, layout, source=lambda i: (None, 0.0), history=lambda i: []), FPS)


async def check() -> None:
    sid = session()
    body = (await main.api_live_preview_stream(sid)).body_iterator
    t0 = time.monotonic()
    got = [json.loads(await anext(body)) for _ in range(21)]
    took = time.monotonic() - t0
    assert 0.9 < took < 1.4, f"21 frames at {FPS} a second took {took:.2f} s"
    assert all(len(base64.b64decode(g["frame"])) == 3 * 180 for g in got)

    # "try by hand" is in the very next frame
    main.api_live_preview_manual(sid, main.LiveManual(name="brightness", value=0.7))
    assert json.loads(await anext(body))["values"]["brightness"]["count"] == 0
    for _ in range(20):
        values = json.loads(await anext(body))["values"]
    assert values["brightness"]["value"] > 0.5, values

    # a newer stream of the same preview takes over, the older one ends
    newer = (await main.api_live_preview_stream(sid)).body_iterator
    await anext(newer)
    assert await anext(body, None) is None

    main.api_live_preview_stop(sid)
    assert await anext(newer, None) is None
    try:
        await main.api_live_preview_stream(sid)
    except main.HTTPException as exc:
        assert exc.status_code == 404 and "expired" in exc.detail
    else:
        raise AssertionError("a stopped preview still streams")

    # a failure of the effect is said to the page and ends the stream
    sid = session()
    def broken():
        raise ValueError("boom")
    main._live[sid]["scene"].frame = broken
    body = (await main.api_live_preview_stream(sid)).body_iterator
    assert "boom" in json.loads(await anext(body))["error"]
    assert await anext(body, None) is None


asyncio.run(check())
print("preview stream: OK")
