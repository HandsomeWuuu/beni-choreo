# /// script
# requires-python = ">=3.13,<3.14"
# dependencies = ["aiohttp>=3.12,<4", "aiortc==1.14.0", "cryptography>=44", "eclipse-zenoh==1.10.2", "protobuf>=6"]
# ///
"""Local Beni Choreo studio."""
import argparse
import asyncio
from pathlib import Path
import webbrowser

from aiohttp import web

from beni_version import parse_credentials
from dance_assist import analyze_beats, choreograph, transcribe
from hevc import install_hevc
from robot import Robot
import works

ROOT = Path(__file__).resolve().parent
PORT = 8770


def create_app(robot, port=PORT):
    origin = f"http://127.0.0.1:{port}"

    @web.middleware
    async def loopback(request, handler):
        if request.host != origin.removeprefix("http://"):
            raise web.HTTPForbidden()
        if request.method not in ("GET", "HEAD") and (
            request.headers.get("Origin") != origin or request.headers.get("X-Beni-Panel") != "1"
        ):
            raise web.HTTPForbidden()
        try:
            return await handler(request)
        except web.HTTPException:
            raise
        except Exception as exc:
            return web.json_response({"error": str(exc) or type(exc).__name__}, status=400)

    app = web.Application(middlewares=[loopback], client_max_size=12 * 1024 * 1024)

    async def index(_):
        return web.FileResponse(ROOT / "studio" / "index.html")

    async def state(_):
        return web.json_response({"app": "beni-choreo", **robot.snapshot()}, headers={"Cache-Control": "no-store"})

    async def connection(request):
        op = request.match_info["op"]
        body = await request.json()
        async with robot.link_lock:
            if op == "probe":
                return web.json_response(await robot.probe(body.get("ip")))
            if op == "connect":
                await robot.connect(*parse_credentials(body["credentials"], body.get("ip")))
            elif op == "reconnect":
                await robot.reconnect(body.get("ip"))
            else:
                await robot.disconnect()
        return web.json_response({"ok": True})

    async def motion(request):
        body = await request.json()
        async with robot.link_lock:
            if robot.mode != "live" or body.get("controlSession") != robot.control_session:
                raise ValueError("会话已变更，请在连接后重新操作")
            if request.match_info["op"] == "button":
                await robot.button(body["action"], centered=True)
            else:
                robot.hold(body.get("data", {}), body["active"], body["gesture"])
        return web.json_response({"ok": True})

    async def beats(_):
        return web.json_response({"model": "small0", "onsets": "SuperFlux"})

    async def match(request):
        return await choreograph(await request.json())

    async def cleanup(_):
        await robot.disconnect()

    app.router.add_get("/", index)
    app.router.add_get("/api/state", state)
    app.router.add_get("/api/works", works.latest)
    app.router.add_post("/api/works", works.save)
    app.router.add_get(r"/api/works/{revision:[0-9a-f-]+}/{number:[0-9]+}", works.audio)
    app.router.add_post("/api/{op:connect|reconnect|probe|disconnect}", connection)
    app.router.add_post("/api/{op:hold|button}", motion)
    app.router.add_get("/api/beat-analysis", beats)
    app.router.add_post("/api/beat-analysis", analyze_beats)
    app.router.add_post("/api/lyrics", transcribe)
    app.router.add_post("/api/choreograph", match)
    app.router.add_static("/assets", ROOT / "studio")
    app.router.add_static("/sim", ROOT / "sim")
    app.on_cleanup.append(cleanup)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    install_hevc()
    app = create_app(Robot())
    if args.open:
        async def launch(_):
            asyncio.get_running_loop().call_later(0.5, webbrowser.open, f"http://127.0.0.1:{PORT}/")
        app.on_startup.append(launch)
    web.run_app(app, host="127.0.0.1", port=PORT, access_log=None)
