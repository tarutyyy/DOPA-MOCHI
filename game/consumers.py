"""オンライン協力の WebSocket。部屋の作成・参加・マッチングと、プレイ中の判定の中継だけを行う。

ゲームの判定は各端末で行う(自分の役割の分だけ)。サーバーは中身を検証して相手に渡すだけ。
"""

import json
import math
import time

from channels.generic.websocket import AsyncWebsocketConsumer

from .rooms import DIFFICULTIES, LobbyError, Player, clean_name, lobby

MAX_MESSAGE_BYTES = 512
RATE_PER_SEC = 60  # 1 接続あたりの受信上限(長押しの位置 ~20/秒 + 判定)
GRADES = {"CRITICAL", "PERFECT", "GREAT", "GOOD", "MISS"}


def _num(v, lo, hi):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and lo <= v <= hi


class PlayConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.player = Player(conn=self)
        self.tokens = RATE_PER_SEC
        self.last = time.monotonic()
        await self.accept()

    async def disconnect(self, code):
        partner = lobby.leave(self.player)
        if partner is not None:
            await partner.conn.send_json({"t": "partner_left"})

    async def send_json(self, data):
        await self.send(text_data=json.dumps(data, ensure_ascii=False))

    def _allow(self) -> bool:
        now = time.monotonic()
        self.tokens = min(RATE_PER_SEC, self.tokens + (now - self.last) * RATE_PER_SEC)
        self.last = now
        if self.tokens < 1:
            return False
        self.tokens -= 1
        return True

    async def receive(self, text_data=None, bytes_data=None):
        if text_data is None or len(text_data.encode()) > MAX_MESSAGE_BYTES:
            return await self.close(code=4400)
        if not self._allow():
            return  # 多すぎる分は黙って捨てる
        try:
            msg = json.loads(text_data)
        except ValueError:
            return await self._error("bad_json", "不正なメッセージです。")
        if not isinstance(msg, dict) or not isinstance(msg.get("t"), str):
            return await self._error("bad_message", "不正なメッセージです。")
        handler = getattr(self, f"on_{msg['t']}", None)
        if handler is None:
            return await self._error("unknown", "知らないメッセージです。")
        try:
            await handler(msg)
        except LobbyError as e:
            await self._error(e.code, e.message)

    async def _error(self, code, message):
        await self.send_json({"t": "error", "code": code, "message": message})

    # ---------- ロビー ----------
    def _profile(self, msg):
        p = self.player
        p.name = clean_name(msg.get("name"))
        p.role_pref = msg.get("role") if msg.get("role") in ("pound", "flip", "auto") else "auto"
        p.difficulty = msg.get("difficulty") if msg.get("difficulty") in DIFFICULTIES else "normal"

    async def on_create(self, msg):
        self._profile(msg)
        room = lobby.create(self.player)
        await self.send_json({"t": "room", "code": room.code})

    async def on_join(self, msg):
        self._profile(msg)
        room = lobby.join(msg.get("code"), self.player)
        await self._send_start(room)

    async def on_quick(self, msg):
        self._profile(msg)
        room = lobby.quick(self.player)
        if room is None:
            await self.send_json({"t": "waiting"})
        else:
            await self._send_start(room)

    async def on_leave(self, msg):
        partner = lobby.leave(self.player)
        if partner is not None:
            await partner.conn.send_json({"t": "partner_left"})

    async def _send_start(self, room):
        for p in room.players():
            await p.conn.send_json(lobby.start_message(room, p))

    async def on_ping(self, msg):
        await self.send_json({"t": "pong", "c": msg.get("c") if _num(msg.get("c"), 0, 1e13) else 0})

    # ---------- プレイ中の中継 ----------
    async def _relay(self, data):
        partner = lobby.partner(self.player)
        if partner is not None:
            await partner.conn.send_json(data)

    async def on_note(self, msg):
        nid, grade, delta, chain = msg.get("id"), msg.get("grade"), msg.get("delta"), msg.get("chain", 0)
        valid = (
            isinstance(nid, int) and 0 <= nid < 10_000 and grade in GRADES
            and (delta is None or _num(delta, -1000, 1000))
            and isinstance(chain, int) and 0 <= chain <= 1000
        )
        if not valid:
            return await self._error("bad_note", "不正な判定です。")
        relay = {"t": "note", "id": nid, "grade": grade, "delta": None if delta is None else round(delta, 1)}
        if chain:
            relay["chain"] = chain
        await self._relay(relay)

    async def on_oops(self, msg):
        await self._relay({"t": "oops"})

    async def on_hand(self, msg):
        x, y, down = msg.get("x"), msg.get("y"), msg.get("down")
        if not (_num(x, -3, 3) and _num(y, -3, 3)):
            return
        await self._relay({"t": "hand", "x": round(x, 3), "y": round(y, 3), "down": bool(down)})

    async def on_done(self, msg):
        # 自分のプレイが終わった。部屋は相手の終了を待たずに閉じる(相手には通知しない)
        lobby.leave(self.player)
