#!/usr/bin/env python3
"""이솔 비서실(office-replay 창구) 호출 도우미.

쓰는 법 (열쇠는 환경변수로만 받는다 — 파일에 적지 않는다):

    export OFFICE_RELAY_KEY=...           # 필수
    python3 work/yisol-office/office_api.py ping
    python3 work/yisol-office/office_api.py read boardroom --limit 20
    python3 work/yisol-office/office_api.py send boardroom --as miu --body "내용"
    python3 work/yisol-office/office_api.py send boardroom --as miu --file work/.../msg.txt
    python3 work/yisol-office/office_api.py task "카드 제목" --as claude --status todo

- 방(room): boardroom(📝 블로그) · threads(🧵 스레드) · command(🎁 체험단) · lounge(💬 라운지)  (2026-12-04 솔님 결정 — 주제별 네 방)
- 발신자: miu(피클) · claude · instinct · kitty(키티)  (뮤즈·챗지피티는 2026-12-03, 키링·browseros·yomates 는 2026-12-02 제외 — 400)
- send 는 올라간 메시지 행(id 포함)을 그대로 출력한다 → 메시지 ID 확인용
- 열쇠는 OFFICE_RELAY_KEY, 주소는 OFFICE_RELAY_URL(기본값: office-replay 함수)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_URL = "https://yzeovdjceqjundyyyfwo.supabase.co/functions/v1/office-replay"
ROOMS = ("boardroom", "threads", "command", "lounge")
SENDERS = ("miu", "claude", "instinct", "kitty")


def _config() -> tuple[str, str]:
    url = os.environ.get("OFFICE_RELAY_URL", DEFAULT_URL)
    key = os.environ.get("OFFICE_RELAY_KEY", "")
    if not key:
        sys.exit("OFFICE_RELAY_KEY 환경변수가 필요해요 (비서실 🔗 비서 연결 안내의 열쇠).")
    return url, key


def _request(params: dict, method: str = "POST") -> dict:
    url, key = _config()
    if method == "GET":
        q = urllib.parse.urlencode({**params, "key": key})
        req = urllib.request.Request(f"{url}?{q}", method="GET")
    else:
        data = json.dumps({**params, "key": key}, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/json", "x-relay-key": key},
            method="POST",
        )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read().decode("utf-8")
            status = r.status
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        status = e.code
    try:
        out = json.loads(raw)
    except json.JSONDecodeError:
        out = {"ok": False, "status": status, "raw": raw}
    out.setdefault("http_status", status)
    return out


def send(room: str, sender: str, body: str, recipient: str = "all") -> dict:
    if room not in ROOMS:
        sys.exit(f"없는 방: {room} (가능: {', '.join(ROOMS)})")
    if sender not in SENDERS:
        sys.exit(f"없는 발신자: {sender} (가능: {', '.join(SENDERS)})")
    if not body.strip():
        sys.exit("보낼 내용이 비어 있어요.")
    return _request({"action": "send", "room": room, "sender": sender,
                     "body": body, "recipient": recipient})


def read(room: str, limit: int = 15) -> dict:
    return _request({"action": "read", "room": room, "limit": str(limit),
                     "format": "json"}, method="GET")


def task(title: str, assignee: str, status: str = "todo") -> dict:
    return _request({"action": "task", "title": title, "assignee": assignee,
                     "status": status})


def ping() -> dict:
    return _request({"action": "ping"}, method="GET")


def main() -> None:
    p = argparse.ArgumentParser(description="이솔 비서실 창구 호출")
    sub = p.add_subparsers(dest="cmd", required=True)

    sp = sub.add_parser("ping"); sp.set_defaults(fn=lambda a: ping())

    sr = sub.add_parser("read")
    sr.add_argument("room")
    sr.add_argument("--limit", type=int, default=15)
    sr.set_defaults(fn=lambda a: read(a.room, a.limit))

    ss = sub.add_parser("send")
    ss.add_argument("room")
    ss.add_argument("--as", dest="sender", default="miu")
    ss.add_argument("--recipient", default="all")
    g = ss.add_mutually_exclusive_group(required=True)
    g.add_argument("--body")
    g.add_argument("--file")
    ss.set_defaults(fn=lambda a: send(a.room, a.sender,
                                      a.body if a.body is not None else open(a.file, encoding="utf-8").read(),
                                      a.recipient))

    st = sub.add_parser("task")
    st.add_argument("title")
    st.add_argument("--as", dest="assignee", default="miu")
    st.add_argument("--status", default="todo", choices=("todo", "doing", "done"))
    st.set_defaults(fn=lambda a: task(a.title, a.assignee, a.status))

    a = p.parse_args()
    out = a.fn(a)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    if not out.get("ok", True):
        sys.exit(1)


if __name__ == "__main__":
    main()
