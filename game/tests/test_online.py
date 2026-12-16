"""オンライン協力(WebSocket)のテスト。`python manage.py test game` で実行する。"""

from channels.testing import WebsocketCommunicator
from django.test import SimpleTestCase

from config.asgi import application
from game.rooms import Lobby, Player, clean_name, lobby

ORIGIN = [(b"origin", b"http://testserver")]


async def connect():
    comm = WebsocketCommunicator(application, "/ws/play/", headers=ORIGIN)
    ok, _ = await comm.connect()
    assert ok
    return comm


class LobbyLogicTests(SimpleTestCase):
    def test_roles_follow_host_preference(self):
        lb = Lobby()
        a, b = Player(conn=1, role_pref="flip"), Player(conn=2, role_pref="flip")
        room = lb.create(a)
        lb.join(room.code, b)
        self.assertEqual(room.roles[a], "flip")
        self.assertEqual(room.roles[b], "pound")

    def test_quick_match_pairs_two_players(self):
        lb = Lobby()
        a, b = Player(conn=1), Player(conn=2)
        self.assertIsNone(lb.quick(a))
        room = lb.quick(b)
        self.assertIsNotNone(room)
        self.assertEqual(set(room.roles.values()), {"pound", "flip"})
        self.assertIs(lb.partner(a), b)

    def test_leave_returns_partner_and_closes_room(self):
        lb = Lobby()
        a, b = Player(conn=1), Player(conn=2)
        room = lb.create(a)
        lb.join(room.code, b)
        self.assertIs(lb.leave(a), b)
        self.assertNotIn(room.code, lb.rooms)
        self.assertIsNone(lb.partner(b))

    def test_clean_name(self):
        self.assertEqual(clean_name("  もち\x00お\n "), "もちお")
        self.assertEqual(clean_name("あ" * 30), "あ" * 10)
        self.assertEqual(clean_name(123), "あいて")


class ConsumerTests(SimpleTestCase):
    def tearDown(self):
        lobby.rooms.clear()
        lobby.queue.clear()
        lobby.room_of.clear()

    async def test_create_join_start_and_relay(self):
        host, guest = await connect(), await connect()
        await host.send_json_to({"t": "create", "name": "ホスト", "role": "flip", "difficulty": "hard"})
        room = await host.receive_json_from()
        self.assertEqual(room["t"], "room")
        await guest.send_json_to({"t": "join", "code": room["code"], "name": "<b>ゲスト</b>"})
        s1, s2 = await host.receive_json_from(), await guest.receive_json_from()
        self.assertEqual((s1["t"], s2["t"]), ("start", "start"))
        self.assertEqual(s1["seed"], s2["seed"])
        self.assertEqual((s1["role"], s2["role"]), ("flip", "pound"))
        self.assertEqual(s2["difficulty"], "hard")
        self.assertEqual(s1["partner"]["name"], "<b>ゲスト</b>"[:10])

        await host.send_json_to({"t": "note", "id": 3, "grade": "PERFECT", "delta": 12.345})
        self.assertEqual(await guest.receive_json_from(), {"t": "note", "id": 3, "grade": "PERFECT", "delta": 12.3})
        await guest.send_json_to({"t": "hand", "x": 0.2, "y": -0.1, "down": True})
        self.assertEqual((await host.receive_json_from())["t"], "hand")

        await guest.disconnect()
        self.assertEqual(await host.receive_json_from(), {"t": "partner_left"})
        await host.disconnect()

    async def test_invalid_messages_are_rejected(self):
        c = await connect()
        await c.send_to(text_data="not json")
        self.assertEqual((await c.receive_json_from())["code"], "bad_json")
        await c.send_json_to({"t": "join", "code": "12a4"})
        self.assertEqual((await c.receive_json_from())["code"], "bad_code")
        await c.send_json_to({"t": "join", "code": "9999"})
        self.assertEqual((await c.receive_json_from())["code"], "not_found")
        await c.send_json_to({"t": "note", "id": -1, "grade": "WOW"})
        self.assertEqual((await c.receive_json_from())["code"], "bad_note")
        await c.send_to(text_data="x" * 600)
        out = await c.receive_output()
        self.assertEqual(out["type"], "websocket.close")

    async def test_foreign_origin_is_refused(self):
        comm = WebsocketCommunicator(application, "/ws/play/", headers=[(b"origin", b"https://evil.example")])
        ok, _ = await comm.connect()
        self.assertFalse(ok)
