"""オンライン協力の部屋と待ち行列(プロセス内メモリ)。

DB も Redis も使わない。daphne を 1 プロセスで動かす前提で、すべて 1 つのイベントループ上から呼ばれる。
各メソッドは await を含まないので、途中で別の接続に割り込まれることはない。
"""

from __future__ import annotations

import random
import re
import secrets
import time
from dataclasses import dataclass, field

ROLES = ("pound", "flip")
DIFFICULTIES = ("easy", "normal", "hard")
MAX_ROOMS = 500
ROOM_TTL_SEC = 30 * 60
NAME_MAX = 10
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")


def clean_name(value) -> str:
    """ニックネームを安全な短い文字列にする(表示側でも textContent で出す)"""
    if not isinstance(value, str):
        return "あいて"
    name = _CONTROL.sub("", value).strip()[:NAME_MAX]
    return name or "あいて"


@dataclass(eq=False)
class Player:
    conn: object  # 送信に使う相手(consumer)。テストでは任意のオブジェクト
    name: str = "あいて"
    role_pref: str = "auto"
    difficulty: str = "normal"


@dataclass(eq=False)
class Room:
    code: str
    host: Player
    guest: Player | None = None
    state: str = "waiting"  # waiting | playing | closed
    touched: float = field(default_factory=time.monotonic)
    seed: int = 0
    roles: dict = field(default_factory=dict)  # Player -> role

    def partner_of(self, player: Player) -> Player | None:
        if player is self.host:
            return self.guest
        if player is self.guest:
            return self.host
        return None

    def players(self):
        return [p for p in (self.host, self.guest) if p is not None]


class LobbyError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class Lobby:
    def __init__(self, rng: random.Random | None = None):
        self.rng = rng or random.Random(secrets.randbits(64))
        self.rooms: dict[str, Room] = {}
        self.queue: list[Player] = []
        self.room_of: dict[Player, Room] = {}

    # ---------- 部屋コード ----------
    def _new_code(self) -> str:
        for _ in range(50):
            code = f"{self.rng.randrange(10_000):04d}"
            if code not in self.rooms:
                return code
        raise LobbyError("full", "部屋がいっぱいです。しばらくしてから試してください。")

    def _sweep(self):
        now = time.monotonic()
        for code, room in list(self.rooms.items()):
            if now - room.touched > ROOM_TTL_SEC:
                self._close(room)

    # ---------- 操作 ----------
    def create(self, player: Player) -> Room:
        self.leave(player)
        self._sweep()
        if len(self.rooms) >= MAX_ROOMS:
            raise LobbyError("full", "部屋がいっぱいです。しばらくしてから試してください。")
        room = Room(code=self._new_code(), host=player)
        self.rooms[room.code] = room
        self.room_of[player] = room
        return room

    def join(self, code, player: Player) -> Room:
        if not isinstance(code, str) or not re.fullmatch(r"\d{4}", code):
            raise LobbyError("bad_code", "部屋コードは 4 けたの数字です。")
        room = self.rooms.get(code)
        if room is None or room.state != "waiting":
            raise LobbyError("not_found", "その部屋は見つからないか、もう始まっています。")
        if room.host is player:
            raise LobbyError("self", "自分の部屋には入れません。")
        self.leave(player)
        room.guest = player
        self.room_of[player] = room
        self._start(room)
        return room

    def quick(self, player: Player) -> Room | None:
        """だれかとマッチ。相手がいれば部屋を作って開始、いなければ待ち行列へ"""
        self.leave(player)
        while self.queue:
            other = self.queue.pop(0)
            if other is player:
                continue
            room = Room(code=self._new_code(), host=other, guest=player)
            self.rooms[room.code] = room
            self.room_of[other] = room
            self.room_of[player] = room
            self._start(room)
            return room
        self.queue.append(player)
        return None

    def leave(self, player: Player) -> Player | None:
        """抜ける。残された相手がいれば返す"""
        if player in self.queue:
            self.queue.remove(player)
        room = self.room_of.pop(player, None)
        if room is None:
            return None
        partner = room.partner_of(player)
        if partner is not None:
            self.room_of.pop(partner, None)
        self._close(room)
        return partner

    def partner(self, player: Player) -> Player | None:
        room = self.room_of.get(player)
        if room is None or room.state != "playing":
            return None
        room.touched = time.monotonic()
        return room.partner_of(player)

    def _close(self, room: Room):
        room.state = "closed"
        self.rooms.pop(room.code, None)
        for p in room.players():
            if self.room_of.get(p) is room:
                self.room_of.pop(p, None)

    def _start(self, room: Room):
        host, guest = room.host, room.guest
        # 役割: 部屋を作った人(先に待っていた人)の希望を優先。おまかせ同士ならランダム
        if host.role_pref in ROLES:
            host_role = host.role_pref
        elif guest.role_pref in ROLES:
            host_role = "pound" if guest.role_pref == "flip" else "flip"
        else:
            host_role = self.rng.choice(ROLES)
        guest_role = "pound" if host_role == "flip" else "flip"
        room.roles = {host: host_role, guest: guest_role}
        room.seed = self.rng.randrange(1, 2**31)
        room.state = "playing"
        room.touched = time.monotonic()

    def start_message(self, room: Room, player: Player) -> dict:
        partner = room.partner_of(player)
        return {
            "t": "start",
            "seed": room.seed,
            "difficulty": room.host.difficulty,
            "role": room.roles[player],
            "partner": {"name": partner.name if partner else "あいて"},
            "code": room.code,
        }


# プロセスに 1 つ
lobby = Lobby()
