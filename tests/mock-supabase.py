#!/usr/bin/env python3
"""
테스트용 가짜 Supabase REST 서버.
office-replay v2 를 실제 Supabase에 붙이기 전에, 같은 요청을 이 서버에 보내
동작(증분 읽기·초대 키·중복 가드·호출 제한)을 확인합니다.

지원: select / eq, neq, gt, gte, lt, lte, in / order=col.asc,dir / limit
      GET(조회) · POST(insert, Prefer: return=representation) · PATCH(update)
"""
import json
import os
import re
import sys
import hashlib
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$")


def vkey(v):
    """비교용 키: ISO 시간 문자열은 datetime 으로."""
    if isinstance(v, str) and ISO_RE.match(v):
        try:
            return datetime.fromisoformat(v.replace("Z", "+00:00"))
        except Exception:
            return v
    return v


def now_iso(offset_sec=0):
    from datetime import timedelta
    return (datetime.now(timezone.utc) + timedelta(seconds=offset_sec)).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def sha256(text):
    return hashlib.sha256(text.encode()).hexdigest()


# ---------------------------------------------------------------- 시드 데이터
ROOM_A = "boardroom"

STORE = {
    "assistants": [
        {"id": "miu", "name": "피클", "role": "메인비서", "status": "on", "summary": "문 열었어요", "sort_order": 1,
         "avatar": "assets/avatars/miu.jpg", "accent": "#7B4B24", "areas": ["일정"]},
        # 2026-12-03 뮤즈 제외 — 표에 행은 남아 있지만 비서 상태 목록에는 안 나와야 한다.
        {"id": "muse", "name": "뮤즈", "role": "서브비서", "status": "off", "summary": "초안 중", "sort_order": 3,
         "avatar": "assets/avatars/muse.jpg", "accent": "#7A6BB5", "areas": ["콘텐츠"]},
        {"id": "instinct", "name": "인스팅트", "role": "서브비서 · 교본 보관", "status": "on", "summary": "교본 정리 중", "sort_order": 2,
         "avatar": "assets/avatars/instinct-v3.jpg", "accent": "#B8860B", "areas": ["교본"]},
        # 2026-12-03 키티(kitty) 합류 — 네 비서 체제
        {"id": "kitty", "name": "키티", "role": "Gmail 감시 · 팩트체크 · 발표/공고 확인", "status": "on", "summary": "메일 감시 중", "sort_order": 5,
         "avatar": "assets/avatars/kitty.jpg", "accent": "#E36A93", "areas": ["Gmail 감시", "팩트체크"]},
        # 2026-12-02 키링 제외 — 표에 행은 남아 있지만 비서 상태 목록에는 안 나와야 한다.
        {"id": "keyring", "name": "키링", "role": "서브비서", "status": "off", "summary": "배송·리마인드 정리", "sort_order": 4,
         "avatar": "assets/avatars/keyring-v3.jpg", "accent": "#3E8E7E", "areas": ["배송·구매"]},
        # 2026-12-02 BrowserOS 제외 — 같은 방식(행은 남고 목록에서만 빠짐)
        {"id": "browseros", "name": "BrowserOS", "role": "브라우저", "status": "off", "summary": "브라우저 세션 확인", "sort_order": 7,
         "avatar": "assets/avatars/browseros.jpg", "accent": "#475569", "areas": ["브라우저 실행"]},
        # 2026-12-02 요메이츠 제외 — 행은 off 로 남아 있고 목록에는 안 나온다.
        {"id": "yomates", "name": "요메이츠", "role": "서브비서 · 맥 에이전트", "status": "off", "summary": "스레드 홈 추천 피드 훑는 중", "sort_order": 6,
         "avatar": "assets/avatars/yomates.jpg", "accent": "#2F6FED", "areas": ["스레드 리서치"]},
    ],
    "messages": [
        # 제외된 요메이츠의 과거 글 — 이름이 비지 않고 그대로 보여야 한다.
        {"id": "33333333-3333-3333-3333-333333333333", "room": ROOM_A, "sender_id": "yomates", "sender_name": "요메이츠",
         "role": "assistant", "kind": "text", "body": "요메이츠가 남긴 지난주 리서치", "recipient": "all",
         "created_at": now_iso(-9000)},
        {"id": "11111111-1111-1111-1111-111111111111", "room": ROOM_A, "sender_id": "miu", "sender_name": "피클",
         "role": "assistant", "kind": "text", "body": "어제 저녁 보고", "recipient": "all",
         "created_at": now_iso(-7200)},
        {"id": "22222222-2222-2222-2222-222222222222", "room": ROOM_A, "sender_id": "muse", "sender_name": "뮤즈",
         "role": "assistant", "kind": "text", "body": "스레드 초안 올렸어요", "recipient": "all",
         "created_at": now_iso(-1800)},
    ],
    "tasks": [],
    "assistant_keys": [
        {"id": "0a0a0a0a-0000-0000-0000-000000000001", "assistant_id": "chatgpt", "assistant_name": "챗지피티",
         "note": "2026-12-03 제외된 비서의 옛 키", "key_hash": sha256("ysk_test_chatgpt_key"), "key_prefix": "ysk_test…gpt",
         "status": "active", "room": "boardroom", "rate_limit_per_min": 30, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-600), "revoked_at": None},
        {"id": "0a0a0a0a-0000-0000-0000-000000000002", "assistant_id": "muse", "assistant_name": "뮤즈",
         "note": "꺼둔 키", "key_hash": sha256("ysk_revoked_muse_key"), "key_prefix": "ysk_revo…_key",
         "status": "revoked", "room": "boardroom", "rate_limit_per_min": 30, "use_count": 3,
         "last_used_at": now_iso(-900), "created_at": now_iso(-9000), "revoked_at": now_iso(-300)},
        {"id": "0a0a0a0a-0000-0000-0000-000000000003", "assistant_id": "keyring", "assistant_name": "키링",
         "note": "제외된 비서의 옛 키", "key_hash": sha256("ysk_room_keyring_key"), "key_prefix": "ysk_room…_key",
         "status": "active", "room": "command", "rate_limit_per_min": 5, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-400), "revoked_at": None},
        {"id": "0a0a0a0a-0000-0000-0000-000000000004", "assistant_id": "instinct", "assistant_name": "인스팅트",
         "note": "지휘실 전용 · 분당 5회", "key_hash": sha256("ysk_room_instinct_key"), "key_prefix": "ysk_room…inct",
         "status": "active", "room": "command", "rate_limit_per_min": 5, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-400), "revoked_at": None},
        {"id": "0a0a0a0a-0000-0000-0000-000000000005", "assistant_id": "browseros", "assistant_name": "BrowserOS",
         "note": "제외된 비서의 옛 키", "key_hash": sha256("ysk_room_browseros_key"), "key_prefix": "ysk_room…eros",
         "status": "active", "room": "boardroom", "rate_limit_per_min": 30, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-400), "revoked_at": None},
        {"id": "0a0a0a0a-0000-0000-0000-000000000006", "assistant_id": "yomates", "assistant_name": "요메이츠",
         "note": "제외된 비서의 옛 키", "key_hash": sha256("ysk_room_yomates_key"), "key_prefix": "ysk_room…ates",
         "status": "active", "room": "boardroom", "rate_limit_per_min": 30, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-400), "revoked_at": None},
        # 정예 3인(피클·클로드·인스팅트) 중 대회의실 전용 키 — section D·G·I 에서 사용
        {"id": "0a0a0a0a-0000-0000-0000-000000000007", "assistant_id": "instinct", "assistant_name": "인스팅트",
         "note": "대회의실 전용 키", "key_hash": sha256("ysk_instinct_board_key"), "key_prefix": "ysk_inst…oard",
         "status": "active", "room": "boardroom", "rate_limit_per_min": 30, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-400), "revoked_at": None},
        # 2026-12-03 키티 합류 — 대회의실 전용 키 (section D-2)
        {"id": "0a0a0a0a-0000-0000-0000-000000000008", "assistant_id": "kitty", "assistant_name": "키티",
         "note": "키티 대회의실 전용 키", "key_hash": sha256("ysk_kitty_board_key"), "key_prefix": "ysk_kitty…oard",
         "status": "active", "room": "boardroom", "rate_limit_per_min": 30, "use_count": 0,
         "last_used_at": None, "created_at": now_iso(-400), "revoked_at": None},
    ],
}

MISSING_TABLES = set(filter(None, os.environ.get("MOCK_MISSING_TABLES", "").split(",")))


def sort_rows(rows, order):
    if not order:
        return rows
    out = list(rows)
    for part in reversed(order.split(",")):
        part = part.strip()
        if not part:
            continue
        bits = part.split(".")
        col = bits[0]
        desc = len(bits) > 1 and bits[1].lower() == "desc"
        out.sort(key=lambda r: (vkey(r.get(col)) is None, vkey(r.get(col))), reverse=desc)
    return out


def apply_filters(rows, params):
    out = rows
    for name, values in params.items():
        if name in ("select", "order", "limit", "offset", "apikey"):
            continue
        raw = values[0]
        m = re.match(r"^([a-z]{2,4})\.(.*)$", raw, re.S)
        if not m:
            continue
        op, val = m.group(1), m.group(2)
        if op == "eq":
            out = [r for r in out if str(r.get(name)) == val]
        elif op == "neq":
            out = [r for r in out if str(r.get(name)) != val]
        elif op in ("gt", "gte", "lt", "lte"):
            target = vkey(val)
            def cmp(r):
                cur = vkey(r.get(name))
                if isinstance(cur, datetime) and isinstance(target, datetime):
                    return {"gt": cur > target, "gte": cur >= target,
                            "lt": cur < target, "lte": cur <= target}[op]
                return {"gt": str(cur) > str(target), "gte": str(cur) >= str(target),
                        "lt": str(cur) < str(target), "lte": str(cur) <= str(target)}[op]
            out = [r for r in out if cmp(r)]
        elif op == "in":
            vals = [v.strip().strip('"') for v in val.strip("()").split(",")]
            out = [r for r in out if str(r.get(name)) in vals]
    return out


def pick_columns(rows, select):
    if not select or select == "*":
        return rows
    cols = [c.strip() for c in select.split(",") if c.strip()]
    out = []
    for r in rows:
        out.append({c: r.get(c) for c in cols})
    return out


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def _send(self, status, payload, extra=None):
        body = b"" if payload is None else json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if body:
            self.wfile.write(body)

    def _control(self, url):
        params = parse_qs(url.query, keep_blank_values=True)
        if url.path == "/__dump":
            return self._send(200, STORE)
        if url.path == "/__control":
            if "missing" in params:
                MISSING_TABLES.clear()
                for name in params["missing"][0].split(","):
                    if name.strip():
                        MISSING_TABLES.add(name.strip())
            return self._send(200, {"missing": sorted(MISSING_TABLES)})
        return None

    def do_GET(self):
        url = urlparse(self.path)
        if url.path.startswith("/__"):
            return self._control(url)
        m = re.match(r"^/rest/v1/([a-z_]+)$", unquote(url.path))
        if not m:
            return self._send(404, {"message": "not found"})
        table = m.group(1)
        if table in MISSING_TABLES or table not in STORE:
            return self._send(404, {"code": "PGRST205",
                                    "message": "Could not find the table 'public.%s' in the schema cache" % table})
        params = parse_qs(url.query, keep_blank_values=True)
        rows = apply_filters(STORE[table], params)
        rows = sort_rows(rows, params.get("order", [""])[0])
        if "limit" in params:
            rows = rows[: int(params["limit"][0])]
        rows = pick_columns(rows, params.get("select", ["*"])[0])
        return self._send(200, rows)

    def _body(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            return json.loads(raw or b"{}")
        except Exception:
            return {}

    def do_POST(self):
        url = urlparse(self.path)
        m = re.match(r"^/rest/v1/([a-z_]+)$", unquote(url.path))
        if not m:
            return self._send(404, {"message": "not found"})
        table = m.group(1)
        if table in MISSING_TABLES or table not in STORE:
            return self._send(404, {"code": "PGRST205", "message": "missing table %s" % table})
        body = self._body()
        rows = body if isinstance(body, list) else [body]
        created = []
        for row in rows:
            new = dict(row)
            if table == "messages":
                new.setdefault("id", "msg-%d" % (len(STORE[table]) + 1))
                new.setdefault("created_at", now_iso())
            if table == "tasks":
                new.setdefault("id", "task-%d" % (len(STORE[table]) + 1))
                new.setdefault("created_at", now_iso())
            if table == "assistant_keys":
                new.setdefault("id", "key-%d" % (len(STORE[table]) + 1))
                new.setdefault("created_at", now_iso())
                new.setdefault("use_count", 0)
                new.setdefault("last_used_at", None)
                new.setdefault("status", "active")
            STORE[table].append(new)
            created.append(new)
        return self._send(201, created)

    def do_PATCH(self):
        url = urlparse(self.path)
        m = re.match(r"^/rest/v1/([a-z_]+)$", unquote(url.path))
        if not m:
            return self._send(404, {"message": "not found"})
        table = m.group(1)
        if table in MISSING_TABLES or table not in STORE:
            return self._send(404, {"code": "PGRST205", "message": "missing table %s" % table})
        params = parse_qs(url.query, keep_blank_values=True)
        patch = self._body()
        targets = apply_filters(STORE[table], params)
        for row in targets:
            row.update(patch)
        prefer = self.headers.get("Prefer") or ""
        if "return=representation" in prefer:
            return self._send(200, targets)
        return self._send(204, None)

    def do_DELETE(self):
        return self._send(204, None)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 18080
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
