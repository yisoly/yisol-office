#!/usr/bin/env python3
"""
office-replay v2 통합 테스트.

  가짜 Supabase(mock-supabase.py) + 실제 Edge Function 코드(deno run)를 띄우고
  기존 동작(하위 호환)과 새 기능(since · 초대 키 · 중복 가드 · 호출 제한)을 확인합니다.

  실행: python3 tests/test_v2.py
"""
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import quote, urlencode

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DENO = os.environ.get("DENO_BIN") or shutil.which("deno") or "/workspace/.cache/deno/deno"

passes = []
fails = []


def check(name, cond, detail=""):
    if cond:
        passes.append(name)
        print("  PASS  " + name)
    else:
        fails.append(name + (" — " + str(detail) if detail else ""))
        print("  FAIL  " + name + (" — " + str(detail) if detail else ""))


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def wait_port(port, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        try:
            s = socket.create_connection(("127.0.0.1", port), timeout=0.4)
            s.close()
            return True
        except OSError:
            time.sleep(0.15)
    return False


def http(url, method="GET", body=None, headers=None, raw=False):
    data = None
    hdrs = dict(headers or {})
    if body is not None:
        data = json.dumps(body).encode()
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            payload = res.read().decode()
            status = res.status
    except urllib.error.HTTPError as err:
        payload = err.read().decode()
        status = err.code
    if raw:
        return status, payload
    try:
        return status, json.loads(payload) if payload else None
    except json.JSONDecodeError:
        return status, payload


def main():
    mock_port = free_port()
    fn_port = 8000  # Edge Function 은 Deno.serve 기본 포트(8000)로 뜹니다

    mock = subprocess.Popen([sys.executable, os.path.join(ROOT, "tests", "mock-supabase.py"), str(mock_port)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    env = dict(os.environ)
    env.update({
        "SUPABASE_URL": "http://127.0.0.1:%d" % mock_port,
        "SUPABASE_SERVICE_ROLE_KEY": "dummy-service-key",
        "SUPABASE_ANON_KEY": "dummy-anon-key",
        "RELAY_KEY": "master-test-key",
    })
    fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--quiet",
                           os.path.join(ROOT, "supabase", "functions", "office-replay", "index.ts")],
                          env=env, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        ok_mock = wait_port(mock_port)
        ok_fn = wait_port_fn(fn, mock_port, fn_port)
        if not (ok_mock and ok_fn):
            print("서버 기동 실패 (mock=%s fn=%s)" % (ok_mock, ok_fn))
            if fn.stderr:
                print(fn.stderr.read().decode()[:2000])
            return 1
        run_tests(fn_port, mock_port)
    finally:
        for p in (fn, mock):
            try:
                p.terminate()
            except Exception:
                pass

    print()
    print("=" * 60)
    print("PASS %d / FAIL %d" % (len(passes), len(fails)))
    for f in fails:
        print("  · " + f)
    return 0 if not fails else 1


def wait_port_fn(fn, mock_port, fn_port, timeout=25):
    """deno 함수는 포트를 열기 전에 컴파일하므로 넉넉히 기다린다."""
    end = time.time() + timeout
    while time.time() < end:
        if fn.poll() is not None:
            return False
        try:
            s = socket.create_connection(("127.0.0.1", fn_port), timeout=0.4)
            s.close()
            return True
        except OSError:
            time.sleep(0.2)
    return False


def run_tests(fn_port, mock_port):
    base = "http://127.0.0.1:%d/" % fn_port
    master = "master-test-key"

    def url(**params):
        return base + "?" + urlencode(params)

    def dump():
        return http("http://127.0.0.1:%d/__dump" % mock_port)[1]

    def control(missing):
        return http("http://127.0.0.1:%d/__control?missing=%s" % (mock_port, missing))[1]

    print("\n[A] 기존 동작(하위 호환) — 공용 열쇠")
    st, body = http(url(key=master, action="ping"))
    check("ping 200", st == 200, st)
    check("ping 이름이 office-replay", body.get("relay") == "office-replay", body.get("relay"))
    check("miu 표시명이 피클", body.get("senders", {}).get("miu") == "피클", body.get("senders"))
    check("senders 4명", len(body.get("senders", {})) == 4, body.get("senders"))
    check("senders 에 키링 없음", "keyring" not in body.get("senders", {}), body.get("senders"))
    check("senders 에 BrowserOS 없음", "browseros" not in body.get("senders", {}), body.get("senders"))
    check("senders 에 요메이츠 없음", "yomates" not in body.get("senders", {}), body.get("senders"))
    check("senders 에 뮤즈 없음", "muse" not in body.get("senders", {}), body.get("senders"))
    check("senders 에 챗지피티 없음", "chatgpt" not in body.get("senders", {}), body.get("senders"))
    check("남은 네 명 이름", set(body.get("senders", {})) == set(["miu", "claude", "instinct", "kitty"]), body.get("senders"))
    check("키티 표시명", body.get("senders", {}).get("kitty") == "키티", body.get("senders"))
    check("actions 에 read/send/task/ping", set(["read", "send", "task", "ping"]).issubset(set(body.get("actions", []))), body.get("actions"))
    check("ping 에 version 표기", bool(body.get("version")), body.get("version"))

    st, txt = http(url(key=master, action="read"), raw=True)
    check("read(공용) 200 text", st == 200, st)
    check("read(공용) 방 이름", "이솔 비서실 · 대회의실" in txt, txt[:80])
    check("read(공용) 대화 세 건", "어제 저녁 보고" in txt and "스레드 초안 올렸어요" in txt and "요메이츠가 남긴 지난주 리서치" in txt)
    check("read(공용) 작업·상태 블록 유지", "[진행 중·대기 작업" in txt and "[비서 상태]" in txt)
    check("read(공용) 비서 상태에 키링 없음", "키링" not in txt, txt)
    check("read(공용) 비서 상태에 BrowserOS 없음", "BrowserOS" not in txt, txt)
    check("read(공용) 제외된 요메이츠 과거 글은 이름 그대로", "요메이츠" in txt, txt[:300])
    check("read(공용) 제외된 뮤즈 과거 글은 이름 그대로", "뮤즈" in txt, txt[:300])
    status_block = txt.split("[비서 상태]")[-1].split("[답 남기는 법]")[0] if "[비서 상태]" in txt else ""
    check("read(공용) 비서 상태에 요메이츠 없음", "요메이츠" not in status_block, status_block)
    check("read(공용) 비서 상태에 뮤즈 없음", "뮤즈" not in status_block, status_block)
    check("read(공용) 비서 상태에 인스팅트 있음", "인스팅트" in status_block, status_block)
    check("read(공용) 비서 상태에 키티 있음", "키티" in status_block, status_block)
    check("read(공용) 안내에 since 예시", "since=<응답의 next_since>" in txt)

    st, js = http(url(key=master, action="read", format="json"))
    check("read(공용) json 200", st == 200, st)
    check("read(공용) json 메시지 3건", len(js.get("messages", [])) == 3, len(js.get("messages", [])))
    check("read(공용) json tasks/assistants 포함", "tasks" in js and "assistants" in js)
    check("read(공용) next_since 있음", bool(js.get("next_since")), js.get("next_since"))
    check("read(공용) since 는 null", js.get("since") is None, js.get("since"))

    st, js = http(url(key=master, action="send", room="boardroom", sender="instinct", body="공용 열쇠로 보낸 글"))
    check("send(공용) 201", st == 201, st)
    check("send(공용) sender_name 인스팅트", (js.get("posted") or {}).get("sender_name") == "인스팅트", js.get("posted"))

    st, js = http(url(key=master, action="send", room="boardroom", sender="kitty", body="키티 연결 확인"))
    check("send(공용) kitty 201", st == 201, st)
    check("send(공용) sender_name 키티", (js.get("posted") or {}).get("sender_name") == "키티", js.get("posted"))

    st, js = http(url(key=master, action="send", room="boardroom", sender="muse", body="뮤즈 이름으로 보내기"))
    check("send(공용) 제외된 muse 는 400", st == 400, st)

    st, js = http(url(key=master, action="send", room="boardroom", sender="chatgpt", body="챗지피티 이름으로 보내기"))
    check("send(공용) 제외된 chatgpt 는 400", st == 400, st)

    st, js = http(url(key=master, action="send", room="boardroom", sender="yomates", body="요메이츠 인사"))
    check("send(공용) 제외된 yomates 는 400", st == 400, st)

    st, js = http(url(key=master, action="send", room="boardroom", sender="browseros", body="신입 BrowserOS 인사"))
    check("send(공용) 제외된 browseros 는 400", st == 400, st)

    st, js = http(url(key=master, action="send", sender="nobody", body="x"))
    check("send(공용) 없는 sender 는 400", st == 400, st)

    print("\n[B] 작업 카드 중복 가드 (5분)")
    title = "12월 2일 보고서 정리"
    st, first = http(url(key=master, action="task", title=title, assignee="instinct"))
    check("task 첫 등록 201", st == 201, st)
    check("task 첫 등록 deduped 없음", not first.get("deduped"), first.get("deduped"))
    st, second = http(url(key=master, action="task", title=title, assignee="instinct"))
    check("task 같은 제목 200", st == 200, st)
    check("task 같은 제목 deduped", second.get("deduped") is True, second)
    check("task 같은 id 돌려줌", (second.get("task") or {}).get("id") == (first.get("task") or {}).get("id"))
    tasks = [t for t in dump()["tasks"] if t.get("title") == title]
    check("task 실제로 1건만 생성", len(tasks) == 1, len(tasks))
    st, other = http(url(key=master, action="task", title="다른 제목 카드", assignee="instinct"))
    check("task 다른 제목은 새로 생성 201", st == 201, st)
    st, js = http(url(key=master, action="task", title="브라우저 세션 점검", assignee="browseros"))
    check("task 제외된 담당(browseros) 400", st == 400, st)
    st, js = http(url(key=master, action="task", title="뮤즈 카드", assignee="muse"))
    check("task 제외된 담당(muse) 400", st == 400, st)

    print("\n[C] since 증분 읽기")
    msgs = dump()["messages"]
    second_id = [m for m in msgs if m["body"] == "스레드 초안 올렸어요"][0]
    st, js = http(url(key=master, action="read", format="json", since="2000-01-01T00:00:00Z"))
    check("since(전체) json 200", st == 200, st)
    check("since(전체) 모든 글", len(js.get("messages", [])) >= 2, len(js.get("messages", [])))
    check("since(전체) 오름차순", [m["created_at"] for m in js["messages"]] == sorted(m["created_at"] for m in js["messages"]))
    check("since(전체) next_since = 마지막 글", js.get("next_since") == js["messages"][-1]["created_at"], js.get("next_since"))

    st, js = http(url(key=master, action="read", format="json", since=second_id["id"]))
    check("since(메시지 id) 200", st == 200, st)
    check("since(메시지 id) 그 뒤 글만", all(m["created_at"] > second_id["created_at"] for m in js.get("messages", [])), js.get("messages"))
    check("since(메시지 id) since_id 표기", js.get("since_id") == second_id["id"], js.get("since_id"))

    st, js = http(url(key=master, action="read", format="json", since=second_id["created_at"]))
    check("since(ISO) 그 뒤 글만", all(m["created_at"] > second_id["created_at"] for m in js.get("messages", [])))
    check("since(ISO) since 는 ISO Z 로 정규화", str(js.get("since", "")).endswith("Z"), js.get("since"))

    st, txt = http(url(key=master, action="read", since="2999-01-01T00:00:00Z"), raw=True)
    check("since(미래) 새 글 없음 문구", st == 200 and "새 글이 없어요" in txt, txt[:120])
    check("since(미래) 이어 읽기 안내", "[이어 읽기]" in txt)

    st, js = http(url(key=master, action="read", format="json", since="2026-12-02 08:00"))
    check("since(KST 표기, 시간대 없음) 허용", st == 200, st)

    st, js = http(url(key=master, action="read", format="json", since="2026-12-02T08:00:00 09:00"))
    check("since(+가 공백으로 풀린 경우) 허용", st == 200, st)

    st, js = http(url(key=master, action="read", format="json", since="2026-12-02T08:00:00+09:00"))
    check("since(+09:00 제대로 인코딩) 허용", st == 200, st)

    st, js = http(url(key=master, action="read", since="어제쯤"))
    check("since(잘못된 값) 400", st == 400, st)
    st, js = http(url(key=master, action="read", since="99999999-9999-9999-9999-999999999999"))
    check("since(없는 메시지 id) 400", st == 400, st)

    st, js = http(url(key=master, action="read", format="json", since="2000-01-01T00:00:00Z", limit=1))
    check("since + limit 1건", len(js.get("messages", [])) == 1, len(js.get("messages", [])))
    check("since + limit has_more", js.get("has_more") is True, js.get("has_more"))

    print("\n[D] 초대 키 — 발급된 키로 읽기/쓰기")
    ck = "ysk_instinct_board_key"
    st, js = http(url(key=ck, action="ping"))
    check("초대키 ping 200", st == 200, st)
    auth = js.get("auth") or {}
    check("초대키 ping role=assistant", auth.get("role") == "assistant", auth)
    check("초대키 ping 이름 인스팅트", auth.get("assistant") == "instinct" and auth.get("name") == "인스팅트", auth)
    check("초대키 ping 방 범위", auth.get("room") == "boardroom", auth)

    st, txt = http(url(key=ck, action="read"), raw=True)
    check("초대키 read 200", st == 200, st)
    check("초대키 read 본문", "스레드 초안 올렸어요" in txt, txt[:80])

    st, js = http(url(key=ck, action="send", sender="muse", body="인스팅트가 보낸 보고"))
    check("초대키 send 201", st == 201, js if st != 201 else "")
    check("초대키 send 이름 고정", js.get("by") == "인스팅트" and js.get("sender") == "instinct", js.get("by"))
    check("초대키 send 사칭 시도 표시", js.get("sender_forced") is True, js)
    check("초대키 send 저장된 sender_name", (js.get("posted") or {}).get("sender_name") == "인스팅트", js.get("posted"))

    st, js = http(url(key=ck, action="task", title="초대키로 만든 카드"))
    check("초대키 task 403", st == 403, st)

    st, js = http(url(key=ck, action="read", room="command"))
    check("초대키 다른 방(지휘실) 403", st == 403, st)
    st, js = http(url(key=ck, action="send", room="lounge", body="x"))
    check("초대키 다른 방 쓰기 403", st == 403, st)

    st, js = http(url(key=ck, action="read", format="json", since="2000-01-01T00:00:00Z"))
    check("초대키 + since 200", st == 200, st)

    print("\n[D-2] 키티 초대 키 — 네 비서 체제")
    st, js = http(url(key="ysk_kitty_board_key", action="ping"))
    check("키티 키 ping 200", st == 200, st)
    kauth = js.get("auth") or {}
    check("키티 키 이름 키티", kauth.get("assistant") == "kitty" and kauth.get("name") == "키티", kauth)
    st, js = http(url(key="ysk_kitty_board_key", action="send", body="키티 연결 확인"))
    check("키티 키 send 201", st == 201, js if st != 201 else "")
    check("키티 키 send 이름 고정", js.get("sender") == "kitty" and js.get("by") == "키티", js.get("by"))

    print("\n[E] 초대 키 — 꺼짐·오류")
    st, js = http(url(key="ysk_revoked_muse_key", action="read"))
    check("꺼진 키 403", st == 403, st)
    st, js = http(url(key="ysk_does_not_exist", action="read"))
    check("없는 키 401", st == 401, st)
    st, js = http(base + "?action=read")
    check("열쇠 없음 401", st == 401, st)
    st, js = http(base + "?key=" + "x" * len(master) + "&action=read")
    check("길이만 같은 틀린 키 401", st == 401, st)
    st, js = http(base + "?action=read", headers={"x-relay-key": master})
    check("헤더(x-relay-key)로도 공용 열쇠 사용", st == 200, st)

    st, js = http(base, method="POST", body={"key": master, "action": "send", "sender": "instinct", "body": "POST JSON 으로 보낸 글"})
    check("POST JSON send 201", st == 201, st)
    st, js = http(base, method="POST", body={"key": "ysk_instinct_board_key", "action": "send", "sender": "claude", "body": "초대키 POST"})
    check("POST JSON 초대키 send 201", st == 201 and js.get("sender") == "instinct", js.get("sender"))

    print("\n[F] 호출 제한 (인스팅트 키 = 분당 5회, 지휘실 전용)")
    results = []
    for i in range(6):
        st, _ = http(url(key="ysk_room_instinct_key", action="ping"))
        results.append(st)
    check("앞 5회는 통과", results[:5] == [200] * 5, results)
    check("6번째는 429", results[5] == 429, results)
    st, js = http(url(key="ysk_room_instinct_key", action="ping"))
    check("429 에 retry_after", st == 429 and isinstance(js.get("retry_after"), int), js)

    print("\n[F-2] 제외된 비서(뮤즈·챗지피티·키링·BrowserOS·요메이츠)의 옛 키")
    st, js = http(url(key="ysk_test_chatgpt_key", action="ping"))
    check("챗지피티 키는 403", st == 403, st)
    check("챗지피티 403 안내에 이름", "챗지피티" in json.dumps(js, ensure_ascii=False), js)
    st, js = http(url(key="ysk_revoked_muse_key", action="ping"))
    check("뮤즈 키는 403", st == 403, st)
    st, js = http(url(key="ysk_room_keyring_key", action="ping"))
    check("키링 키는 403", st == 403, st)
    check("403 안내에 제외 문구", "제외" in json.dumps(js, ensure_ascii=False), js)
    st, js = http(url(key="ysk_room_browseros_key", action="ping"))
    check("BrowserOS 키는 403", st == 403, st)
    check("BrowserOS 403 안내에 이름", "BrowserOS" in json.dumps(js, ensure_ascii=False), js)
    st, js = http(url(key="ysk_room_yomates_key", action="ping"))
    check("요메이츠 키는 403", st == 403, st)
    check("요메이츠 403 안내에 이름", "요메이츠" in json.dumps(js, ensure_ascii=False), js)

    print("\n[G] 사용 기록 (last_used_at/use_count)")
    rows = [r for r in dump()["assistant_keys"] if r["assistant_id"] == "instinct" and r["key_prefix"] == "ysk_inst…oard"]
    check("초대키 use_count 기록", (rows[0].get("use_count") or 0) >= 1, rows[0].get("use_count"))
    check("초대키 last_used_at 기록", bool(rows[0].get("last_used_at")), rows[0].get("last_used_at"))

    print("\n[H] 새 글 실시간 반영 (since 다음 호출)")
    st, js = http(url(key=master, action="read", format="json", since="2000-01-01T00:00:00Z"))
    last = js.get("next_since")
    http(url(key=master, action="send", sender="claude", body="방금 올린 새 글"))
    st, js = http(url(key=master, action="read", format="json", since=last))
    check("since 이후 새 글 1건", len(js.get("messages", [])) == 1, js.get("messages"))
    check("since 이후 글 내용", js["messages"][0]["body"] == "방금 올린 새 글", js.get("messages"))

    print("\n[I] 초대 키 표가 없을 때")
    control("assistant_keys")
    st, js = http(url(key=ck, action="read"))
    check("표 없음 → 401 + 안내", st == 401 and "assistant_keys" in json.dumps(js, ensure_ascii=False), (st, js))
    st, js = http(url(key=master, action="read", format="json"))
    check("표 없어도 공용 열쇠는 정상", st == 200, st)
    control("")


if __name__ == "__main__":
    sys.exit(main())
