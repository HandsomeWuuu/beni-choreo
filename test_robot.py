"""Exercise the studio's motion transport with a local stand-in for the paired link."""
import asyncio
from contextlib import asynccontextmanager
import unittest
from unittest.mock import Mock, patch

from beni_protocol import decode, encode
from beni_version import ProtocolError
from robot import JOYSTICK, POWER, ROBOT, SCHEDULER, Robot


class RobotTransportTest(unittest.IsolatedAsyncioTestCase):
    async def test_pair_stand_hold_release_and_reconnect(self):
        robot, session = Robot(), Mock()
        topics = []
        session.declare_subscriber.side_effect = lambda topic, callback: topics.append(topic) or Mock()
        closed = asyncio.Event()

        @asynccontextmanager
        async def paired(ip, psk, progress, **options):
            self.assertEqual((ip, psk), ("127.0.0.1", b"test"))
            yield session, b"simulated-session", closed

        def report(key, body):
            robot.receive(robot.control_session, key, encode(key, 0, body))

        def last_frame():
            call = session.put.call_args
            self.assertEqual(call.args[0], JOYSTICK)
            self.assertEqual(call.kwargs["attachment"], b"simulated-session")
            return int(decode(JOYSTICK, call.args[1])[1]["joystick"])

        with patch("robot.open_robot", paired):
            await robot.connect("127.0.0.1", b"test")
            try:
                async with asyncio.timeout(2):
                    while robot.mode != "live":
                        await asyncio.sleep(.01)
                self.assertCountEqual(topics, (SCHEDULER, ROBOT, POWER))
                report(SCHEDULER, {"current_mode": 1, "sub_mode": 0, "is_locked": 1})
                report(ROBOT, {"robot_state": 0})
                with self.assertRaises(ProtocolError):
                    robot.hold({}, True, "too-early")
                await robot.button("unlock", centered=True)
                self.assertEqual((last_frame() >> 59) & 1, 0)
                self.assertEqual(last_frame() & 2047, 1000)
                report(SCHEDULER, {"current_mode": 1, "sub_mode": 0, "is_locked": 0})
                report(ROBOT, {"robot_state": 3})
                self.assertIsNone(robot.drive_issue())
                robot.hold({"forward": 1100}, True, "stick")
                async with asyncio.timeout(2):
                    while last_frame() & 2047 != 1100:
                        await asyncio.sleep(.01)
                robot.hold({}, False, "stick")
                await robot.motion_task
                self.assertEqual(last_frame() & 2047, 1000)
                running_generation = robot.control_session
                closed.set()
                await robot.connection
                self.assertEqual(robot.mode, "offline")
                robot.receive(running_generation, ROBOT, encode(ROBOT, 0, {"robot_state": 3}))
                self.assertEqual(robot.latest, {})
                self.assertTrue(robot.snapshot()["canReconnect"])
                closed.clear()
                await robot.reconnect("")
                async with asyncio.timeout(2):
                    while robot.mode != "live":
                        await asyncio.sleep(.01)
                self.assertNotEqual(running_generation, robot.control_session)
            finally:
                await robot.disconnect()
