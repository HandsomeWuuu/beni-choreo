"""Local console helpers for timestamped lyrics and scoped choreography suggestions."""
import asyncio
import json
from contextlib import asynccontextmanager
import os
from pathlib import Path
import shutil
import tempfile

from aiohttp import web

beat_job = asyncio.Lock()
lyrics_job = asyncio.Lock()
edit_job = asyncio.Lock()
MAX_AUDIO = 96 * 1024 * 1024

async def run(*args, cwd, timeout, prompt=None):
    process = await asyncio.create_subprocess_exec(
        *args, cwd=cwd, stdin=asyncio.subprocess.PIPE if prompt else asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        output, errors = await asyncio.wait_for(process.communicate(prompt), timeout)
    except TimeoutError as exc:
        raise ValueError("本机工具执行超时，请重试") from exc
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()
    if process.returncode:
        raise ValueError("本机工具执行失败 · " + errors.decode(errors="replace").strip()[-400:])
    return output

async def analyze_beats(request):
    if beat_job.locked():
        raise ValueError("另一段音频正在分析")
    async with beat_job, _temporary_job() as folder:
        path = folder / "selection.wav"
        with path.open("wb") as output:
            async for chunk in request.content.iter_chunked(262144):
                if output.tell() + len(chunk) > MAX_AUDIO:
                    raise ValueError("音频选区超过 96 MB")
                output.write(chunk)
        result = await run(shutil.which("uv") or "uv", "run", "--no-project", "--python", "3.11",
                           "--with", "beat-this==1.1.0", "--with", "scipy==1.15.3", "python",
                           str(Path(__file__).with_name("dance_beats.py").resolve()), str(path),
                           cwd=folder, timeout=900)
        return web.json_response(json.loads(result))

async def transcribe(request, *, speech=False):
    if lyrics_job.locked():
        raise ValueError("正在识别另一段录音")
    async with lyrics_job, _temporary_job() as folder:
        audio = folder / "audio"
        size = 0
        with audio.open("wb") as file:
            async for chunk in request.content.iter_chunked(256 * 1024):
                size += len(chunk)
                if speech and size > 12 * 1024 * 1024:
                    raise ValueError("请选择 12 MB 以内的语音片段")
                if size > MAX_AUDIO:
                    raise ValueError("音轨超过 96 MB")
                file.write(chunk)
        if not size:
            raise ValueError("请先选择录音")
        output = await run(shutil.which("uv") or "uv", "run", "--script",
                           str(Path(__file__).with_name("dance_lyrics.py").resolve()), str(audio),
                           *(["--speech"] if speech else []), cwd=folder, timeout=90 if speech else 900)
        return web.json_response({"lines":json.loads(output)})

@asynccontextmanager
async def _temporary_job():
    with tempfile.TemporaryDirectory(prefix="beni-dance-") as name:
        yield Path(name)

async def choreograph(body):
    choices=body.get("choices")
    if not isinstance(choices,dict) or not 1 <= len(choices) <= 60:
        raise ValueError("动作库无效")
    if not all(isinstance(k,str) and k.isidentifier() and isinstance(v,str) and len(v)<=60 for k,v in choices.items()):
        raise ValueError("动作名称无效")
    context={k:body.get(k) for k in ("range","lyrics","current","instruction")}
    if not isinstance(context["instruction"],str) or not context["instruction"].strip() or len(json.dumps(context))>16000:
        raise ValueError("请写下这个区间的编辑想法")
    schema={"type":"object","additionalProperties":False,"properties":{
        "reason":{"type":"string"},
        "steps":{"type":"array","items":{"type":"object","additionalProperties":False,"properties":{
            "move":{"type":"string","enum":list(choices)},"amp":{"type":"integer","minimum":1,"maximum":100},
            "cycle":{"type":"integer","enum":[1,2,4,8]}},"required":["move","amp","cycle"]}}},"required":["reason","steps"]}
    if edit_job.locked():
        raise ValueError("正在生成另一条片段编辑")
    async with edit_job, _temporary_job() as folder:
        (folder/"schema.json").write_text(json.dumps(schema))
        prompt=("为 BENI 选中区间生成 1 至 8 个等分舞步，根据时间、歌词语义和用户想法选择动作。"
                "默认幅度 85–95。不要执行命令、读取文件或控制设备。用中文解释这段如何改。\n"+
                json.dumps({"动作库":choices,"片段":context},ensure_ascii=False))
        model=os.getenv("BENI_DANCE_MODEL")
        model_args=("-m",model) if model else ()
        await run(shutil.which("codex") or "codex","exec","--ephemeral","--ignore-user-config",
                  "--skip-git-repo-check",*model_args,
                  "--sandbox","read-only","-c","features.shell_tool=false","-c","mcp_servers={}",
                  "--output-schema","schema.json","-o","result.json","-",cwd=folder,
                  timeout=150,prompt=prompt.encode())
        result=json.loads((folder/"result.json").read_text())
        steps=result["steps"]
        if not 1<=len(steps)<=8 or not all(s["move"] in choices and 1<=s["amp"]<=100 and s["cycle"] in (1,2,4,8) for s in steps):
            raise ValueError("AI 未返回有效舞步")
        return web.json_response(result)
