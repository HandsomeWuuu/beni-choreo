"""Portable, versioned studio libraries. Audio is streamed into ordinary ZIP files."""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import tempfile
import uuid
from zipfile import ZIP_DEFLATED, ZipFile

from aiohttp import web

WORKS = Path(__file__).resolve().parent / "works"
REVISION = r"[0-9]{8}-[0-9]{12}-[0-9a-f]{8}"
MAX_AUDIO = 96 * 1024 * 1024
MAX_INDEX = 64 * 1024 * 1024
FIXED_KEYS = {"beni.motion.groups.v1", "beni.rehearsal.amplitude.v1", "beni.dance.composites.v1",
              "beni.dance.activeSong", "beni.dance.zuixuan.edits.v1", "beni.dance.zuixuan.edits.v1.project"}


def validate(index):
    if index.get("version") != 1 or not isinstance(index.get("songs"), list) or not isinstance(index.get("settings"), list):
        raise ValueError("作品包格式无效")
    ids = set()
    for song in index["songs"]:
        if not isinstance(song["id"], str) or song["id"] in ids or not isinstance(song["fields"]["score"], dict):
            raise ValueError("曲目记录无效")
        if not isinstance(song["size"], int) or not 0 < song["size"] <= MAX_AUDIO:
            raise ValueError("单条音轨需在 96 MB 以内")
        ids.add(song["id"])
    for key, value in index["settings"]:
        if not isinstance(value, str) or not (key in FIXED_KEYS or re.fullmatch(r"beni\.dance\.song\.[\w.-]+", key)):
            raise ValueError("作品包包含编舞以外的设置")


async def save(request):
    reader = await request.multipart()
    first = await reader.next()
    if first is None or first.name != "library":
        raise ValueError("作品包缺少目录")
    raw = bytearray()
    while chunk := await first.read_chunk(65536):
        raw.extend(chunk)
        if len(raw) > MAX_INDEX:
            raise ValueError("舞谱目录过大")
    index = json.loads(raw)
    validate(index)
    WORKS.mkdir(exist_ok=True)
    revision = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S%f") + "-" + uuid.uuid4().hex[:8]
    with tempfile.NamedTemporaryFile(dir=WORKS, suffix=".part", delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        with ZipFile(temp_path, "w") as archive:
            archive.writestr("library.json", bytes(raw), compress_type=ZIP_DEFLATED)
            for n, song in enumerate(index["songs"]):
                part = await reader.next()
                if part is None or part.name != f"audio-{n}":
                    raise ValueError("作品包缺少音轨")
                count = 0
                with archive.open(f"audio/{n}", "w") as output:
                    while chunk := await part.read_chunk(262144):
                        count += len(chunk)
                        if count > song["size"]:
                            raise ValueError("音轨长度不符")
                        output.write(chunk)
                if count != song["size"]:
                    raise ValueError("音轨传输不完整")
            if await reader.next() is not None:
                raise ValueError("存在未登记的音轨")
        temp_path.replace(WORKS / f"{revision}.zip")
    finally:
        temp_path.unlink(missing_ok=True)
    return web.json_response({"revision": revision})


async def latest(_):
    versions = sorted(p for p in WORKS.glob("*.zip") if re.fullmatch(REVISION, p.stem))
    result = {"revision": None}
    if versions:
        path = versions[-1]
        with ZipFile(path) as archive:
            index = json.loads(archive.read("library.json"))
        validate(index)
        result = {"revision": path.stem, **index}
    return web.json_response(result, headers={"Cache-Control": "no-store"})


async def audio(request):
    revision, number = request.match_info["revision"], request.match_info["number"]
    path = WORKS / f"{revision}.zip"
    if not path.is_file():
        raise web.HTTPNotFound()
    with ZipFile(path) as archive:
        try:
            payload = archive.read(f"audio/{number}")
        except KeyError:
            raise web.HTTPNotFound() from None
    return web.Response(body=payload, content_type="application/octet-stream")
