"""Paired BENI session and motion controls used by the choreography transport."""
import asyncio
from collections import deque
from contextlib import suppress
from ipaddress import IPv4Address
import secrets
import time

from aiortc.contrib.media import MediaBlackhole
from google.protobuf.message import DecodeError
import zenoh

from beni_protocol import decode, encode
from beni_version import PORT, ProtocolError, close_stream, open_robot

ROBOT = "device/status/robot/status"
SCHEDULER = "device/status/scheduler/status"
POWER = "device/status/pmu/osd_status"
JOYSTICK = "app/cmd/rc/joystick"
JOYSTICK_FIELDS = {
    "forward": (0, 2000, 1000), "turn": (11, 2000, 1000), "gimbal": (22, 2000, 1000),
    "pitch": (33, 62, 31), "roll": (39, 63, 31), "height": (45, 31, 15),
    "jump": (50, 1, 0), "flip": (51, 4, 0), "speed": (54, 2, 0),
    "navigation": (56, 2, 0), "pause": (58, 1, 0), "lock": (59, 1, 0),
    "pitch_stick": (60, 1, 0), "third_person": (61, 1, 0), "long_jump": (62, 1, 0),
    "no_liveview": (63, 1, 0),
}
DRIVE_FIELDS = ("forward", "turn", "gimbal", "pitch", "roll", "height", "speed", "navigation",
                "pitch_stick", "third_person", "no_liveview")
FOLD_TIMEOUT = 5.0


class Robot:
    def __init__(self):
        self.ip = ""
        self.profile = None
        self.link_lock = asyncio.Lock()
        self.joystick_lock = asyncio.Lock()
        self.connection = self.session = self.motion_task = self.fold_task = None
        self.session_id = b""
        self.control_session = secrets.token_hex(12)
        self.mode = "offline"
        self.stage = "等待连接"
        self.link_error = False
        self.phase = None
        self.tcp_probe = None
        self.latest = {}
        self.sequence = secrets.randbits(30)
        self.deadline = 0
        self.motion = {}
        self.motion_flags = {}
        self.gesture = None
        self.stopped_gestures = deque(maxlen=32)

    def snapshot(self):
        return {"ip": self.ip, "mode": self.mode, "stage": self.stage, "latest": self.latest,
                "linkError": self.link_error, "canReconnect": self.profile is not None,
                "driveIssue": self.drive_issue(), "controlSession": self.control_session,
                "phase": self.phase, "tcpProbe": self.tcp_probe}

    def progress(self, stage, phase=None):
        self.stage = stage
        if phase:
            self.phase = phase

    def data(self, key):
        return self.latest.get(key, {}).get("data", {})

    async def stop_motion(self):
        self.deadline = 0
        tasks = [t for t in (self.fold_task, self.motion_task) if t is not None]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self.fold_task = self.motion_task = None

    async def disconnect(self):
        await self.stop_motion()
        if self.connection is not None:
            self.connection.cancel()
            await asyncio.gather(self.connection, return_exceptions=True)
            self.connection = None
        self.mode = "offline"
        self.stage = "等待连接"
        self.phase = None
        self.link_error = False

    async def connect(self, ip, psk):
        await self.disconnect()
        self.ip, self.profile = ip, (ip, psk)
        self.mode = "connecting"
        self.progress("开始连接 BENI")
        self.connection = asyncio.create_task(self.live(ip, psk))

    async def reconnect(self, ip):
        if self.profile is None:
            raise ProtocolError("请先选择凭据 JSON")
        saved_ip, psk = self.profile
        await self.connect(str(IPv4Address(ip or saved_ip)), psk)

    async def probe(self, ip):
        if self.mode in ("live", "connecting"):
            raise ProtocolError("已有真机连接或协商正在进行")
        if not (ip or self.ip):
            raise ProtocolError("请先填写机器人的局域网 IP")
        address = str(IPv4Address(ip or self.ip))
        end = f"{address}:{PORT}"
        started = time.monotonic()
        writer = None
        try:
            _, writer = await asyncio.wait_for(asyncio.open_connection(address, PORT), 2)
        except ConnectionRefusedError:
            result = "目标拒绝连接"
        except TimeoutError:
            result = "连接超时"
        except OSError as exc:
            result = exc.strerror or type(exc).__name__
        else:
            result = "TCP 端口可达"
        elapsed = round((time.monotonic() - started) * 1000)
        if writer is not None:
            await close_stream(writer)
        self.tcp_probe = {"endpoint": end, "result": result,
                          "ms": elapsed, "time": time.time()}
        return self.tcp_probe

    async def live(self, ip, psk):
        loop = asyncio.get_running_loop()
        generation = self.control_session
        sink = MediaBlackhole()
        try:
            async with open_robot(ip, psk, self.progress, on_track=sink.addTrack) as (session, sid, closed):
                await sink.start()

                def inbound(sample):
                    loop.call_soon_threadsafe(self.receive, generation, str(sample.key_expr), sample.payload.to_bytes())

                listeners = []
                try:
                    for topic in (ROBOT, SCHEDULER, POWER):
                        listeners.append(await asyncio.to_thread(session.declare_subscriber, topic, inbound))
                    self.session, self.session_id = session, sid
                    self.mode = "live"
                    self.progress("已连接 BENI", "ready")
                    await closed.wait()
                    self.progress("BENI 已断开连接")
                finally:
                    self.session = None
                    for listener in listeners:
                        await asyncio.to_thread(listener.undeclare)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            self.link_error = True
            self.progress(f"连接失败 · {exc}")
        finally:
            self.mode = "offline"
            self.control_session = secrets.token_hex(12)
            await self.stop_motion()
            await sink.stop()
            self.session_id = b""
            self.latest.clear()
            self.motion_flags.clear()
            self.motion.clear()
            self.stopped_gestures.clear()
            self.gesture = None

    def receive(self, generation, key, payload):
        if generation != self.control_session:
            return
        try:
            _, data = decode(key, payload)
        except (ValueError, TypeError, DecodeError):
            return
        self.latest[key] = {"data": data, "time": time.time()}
        if key == SCHEDULER:
            for flag, field in (("pause", "is_paused"), ("lock", "is_locked")):
                if flag in self.motion_flags and self.motion_flags[flag] == data.get(field):
                    del self.motion_flags[flag]

    def drive_issue(self):
        if self.mode != "live":
            return "等待建立真机会话"
        scheduler, body = self.data(SCHEDULER), self.data(ROBOT)
        if not scheduler or not body:
            return "等待机身和调度回馈"
        if self.mode == "live" and time.time() - min(self.latest[SCHEDULER]["time"], self.latest[ROBOT]["time"]) > 2:
            return "机身或调度回馈已过期"
        if scheduler.get("current_mode") != 1 or scheduler.get("sub_mode", 0) not in (0, 1):
            return "请先切换到相机手动或聚焦任务"
        if scheduler.get("is_paused") or self.motion_flags.get("pause"):
            return "运动已暂停"
        if self.folding or scheduler.get("is_locked") or self.motion_flags.get("lock") or body.get("robot_state") != 3:
            return "等待机身起身并进入活动状态"
        if scheduler.get("ego_active"):
            return "设备自主互动正在接管"
        if body.get("abnormal_flags"):
            return "机身回报异常，请检查 HMS 故障"
        return None

    def require_manual(self):
        if issue := self.drive_issue():
            raise ProtocolError(issue)

    @property
    def folding(self):
        return self.fold_task is not None and not self.fold_task.done()

    async def posture_frame(self, current, **overrides):
        await self.joystick({
            **self.motion, "forward": 1000, "turn": 1000, "gimbal": 1000,
            "pause": current.get("is_paused", 0), "lock": current.get("is_locked", 0),
            **(self.motion_flags | overrides),
        })

    async def joystick(self, requested):
        number = 0
        for name, (shift, limit, default) in JOYSTICK_FIELDS.items():
            value = int(requested.get(name, default))
            if not 0 <= value <= limit:
                raise ValueError(f"{name} 超出 0–{limit}")
            number |= value << shift
        if self.mode != "live" or self.session is None:
            raise ProtocolError("请先连接 BENI")
        self.sequence = self.sequence % (2**32 - 1) + 1
        payload = encode(JOYSTICK, self.sequence, {"joystick": str(number)})
        await asyncio.to_thread(self.session.put, JOYSTICK, payload,
                                encoding=zenoh.Encoding.APPLICATION_PROTOBUF, attachment=self.session_id)

    async def button(self, move, *, centered=False):
        async with self.joystick_lock:
            if centered:
                # Discrete dance actions start independently of the preceding continuous clip.
                self.deadline = 0
                self.motion = {**self.motion, "forward":1000, "turn":1000, "gimbal":1000,
                               "pitch":31, "roll":31, "height":15, "speed":0}
            if move in ("jump", "long_jump", "flip1", "flip2", "flip3", "flip4"):
                self.require_manual()
                if self.data(POWER).get("soc", 100) < 25:
                    raise ProtocolError("电量不足，固件限制跳跃和空翻")
                fields = {"flip": int(move[-1])} if move.startswith("flip") else {
                    "jump": 1, "long_jump": int(move == "long_jump")
                }
                for _ in range(9 if move.startswith("flip") else 10):
                    await self.joystick({**self.motion, **fields})
                    await asyncio.sleep(0.02)
                await self.joystick(self.motion)
            elif move in ("pause", "resume", "lock", "unlock"):
                current = self.data(SCHEDULER)
                if self.mode == "live" and not current:
                    raise ProtocolError("等待调度回馈，以便保留设备的当前暂停和收纳状态")
                self.stopped_gestures.append(self.gesture)
                self.deadline = 0
                if self.folding and move != "unlock":
                    self.motion_flags["lock"] = 1
                if self.folding and move in ("pause", "unlock"):
                    self.fold_task.cancel()
                    self.fold_task = None
                flag = "pause" if move in ("pause", "resume") else "lock"
                self.motion_flags[flag] = int(move in ("pause", "lock"))
                started = time.time()
                await self.posture_frame(current)
                if move == "lock" and self.mode == "live" and not self.folding:
                    self.fold_task = asyncio.create_task(self.finish_fold(started))
            else:
                raise ValueError("未知驾驶动作")

    async def finish_fold(self, started):
        deadline = time.monotonic() + FOLD_TIMEOUT
        try:
            while time.monotonic() < deadline:
                await asyncio.sleep(0.02)
                async with self.joystick_lock:
                    if self.mode != "live":
                        return
                    current = self.data(SCHEDULER)
                    body = self.data(ROBOT)
                    if (current.get("is_locked") == 1 and body.get("robot_state") == 0
                            and min(self.latest[SCHEDULER]["time"], self.latest[ROBOT]["time"]) >= started):
                        self.stage = "收纳完成"
                        return
                    if time.monotonic() >= deadline:
                        break
                    await self.posture_frame(current, lock=1)
            self.stage = "收纳超时，未收到机身释放回馈"
        except (ProtocolError, ValueError, zenoh.ZError) as exc:
            self.stage = f"收纳发送中断 · {exc}"
        finally:
            if self.fold_task is asyncio.current_task():
                self.motion_flags.pop("lock", None)

    def hold(self, values, active, gesture):
        if not active:
            self.stopped_gestures.append(gesture)
            if self.gesture == gesture:
                self.deadline = 0
            return
        if gesture in self.stopped_gestures:
            return
        self.require_manual()
        self.gesture = gesture
        self.motion = {key: value for key, value in values.items() if key in DRIVE_FIELDS}
        self.deadline = time.monotonic() + 0.35
        if self.motion_task is None or self.motion_task.done():
            self.motion_task = asyncio.create_task(self.drive_loop())

    async def drive_loop(self):
        try:
            while time.monotonic() < self.deadline:
                async with self.joystick_lock:
                    self.require_manual()
                    if time.monotonic() >= self.deadline:
                        break
                    await self.joystick(self.motion)
                await asyncio.sleep(0.02)
        except (ValueError, ProtocolError) as exc:
            self.stage = str(exc)
        finally:
            self.motion = {**self.motion, "forward": 1000, "turn": 1000, "gimbal": 1000}
            if self.mode == "live":
                async with self.joystick_lock:
                    current = self.data(SCHEDULER)
                    with suppress(ProtocolError, ValueError, zenoh.ZError):
                        if self.folding:
                            await self.posture_frame(current, lock=1)
                        else:
                            await self.posture_frame(current)

