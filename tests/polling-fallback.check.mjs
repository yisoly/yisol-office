#!/usr/bin/env node
/**
 * realtime 폴백 폴링 회귀 테스트 (2026-12-22)
 *
 *   app.js 의 실시간(Realtime) 연결이 CHANNEL_ERROR · TIMED_OUT · CLOSED 로 끊기면
 *   폴백 폴링이 돈다. 이 폴백이
 *     · SUBSCRIBED 로 복구되면 확실히 멈추고(clearInterval),
 *     · 끊길 때마다 setInterval 이 겹쳐 쌓이지 않으며,
 *     · 10초마다 최근 2,000건 전체(약 2.1MB)를 다시 받지 않고 새 글만 증분으로 받는지
 *   확인한다.
 *
 *   실행: deno run -A tests/polling-fallback.check.mjs
 *         (node tests/polling-fallback.check.mjs 도 됨)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const src = readFileSync(join(ROOT, "app.js"), "utf8");

// app.js 안에서 폴백 폴링 부분(상수 + 타이머 + syncLatestChanges + subscribeRealtime)만 떼어낸다.
const start = src.indexOf("const POLL_FALLBACK_INTERVAL_MS");
const fnStart = src.indexOf("async function subscribeRealtime()", start);
if (start < 0 || fnStart < 0) {
  console.error("FAIL  app.js 에서 폴백 폴링 코드를 찾지 못함");
  process.exit(1);
}
const bodyStart = src.indexOf("{", fnStart);
let depth = 0;
let end = -1;
for (let i = bodyStart; i < src.length; i++) {
  if (src[i] === "{") depth++;
  else if (src[i] === "}") {
    depth--;
    if (depth === 0) {
      end = i + 1;
      break;
    }
  }
}
if (end < 0) {
  console.error("FAIL  subscribeRealtime() 본문을 잘라내지 못함");
  process.exit(1);
}

const code = src.slice(start, end);
const exportTail = `
  return { subscribeRealtime, startPollingFallback, stopPollingFallback, syncLatestChanges,
           getChannel: () => channel, getPollTimer: () => pollTimer };
`;

const passes = [];
const fails = [];
function check(name, cond, detail) {
  if (cond) {
    passes.push(name);
    console.log("  PASS  " + name);
  } else {
    fails.push(name + (detail === undefined ? "" : " — " + String(detail)));
    console.log("  FAIL  " + name + (detail === undefined ? "" : " — " + String(detail)));
  }
}

function makeTimers() {
  let nextId = 1;
  const intervals = new Map();
  const timeouts = new Map();
  return {
    intervals,
    timeouts,
    setInterval(fn, ms) {
      const id = nextId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout(fn, ms) {
      const id = nextId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
    async tickIntervals() {
      for (const entry of Array.from(intervals.values())) await entry.fn();
    },
    fireTimeouts() {
      for (const [id, entry] of Array.from(timeouts.entries())) {
        if (!timeouts.has(id)) continue;
        timeouts.delete(id);
        entry.fn();
      }
    }
  };
}

function makeChannelClient() {
  const channels = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
    realtime: { setAuth() {} },
    channel(topic) {
      const ch = {
        topic,
        removed: false,
        cb: null,
        on() {
          return ch;
        },
        subscribe(cb) {
          ch.cb = cb;
          return ch;
        }
      };
      channels.push(ch);
      return ch;
    },
    removeChannel(ch) {
      ch.removed = true;
      return Promise.resolve("ok");
    }
  };
  return { client, channels };
}

function makeHarness() {
  const state = { auth: "in", conn: "connecting" };
  const document = { hidden: false };
  const db = { messages: [], tasks: [], assistants: [], memos: [] };
  const timers = makeTimers();
  const { client, channels } = makeChannelClient();
  const calls = { sync: 0, renderAll: 0, renderBadge: 0, realtime: 0 };

  // syncLatestChanges 검사용 — from(table) 체인을 기록하고 Promise 처럼 동작한다.
  const rowsByTable = { messages: [], tasks: [], assistants: [], memos: [] };
  const queries = [];
  client.from = (table) => {
    const call = { table, steps: [] };
    queries.push(call);
    const builder = {
      select(cols) {
        call.steps.push(["select", cols]);
        return builder;
      },
      gte(col, val) {
        call.steps.push(["gte", col, val]);
        return builder;
      },
      order(col, opts) {
        call.steps.push(["order", col, opts]);
        return builder;
      },
      limit(n) {
        call.steps.push(["limit", n]);
        return builder;
      },
      then(resolve, reject) {
        return Promise.resolve({ data: rowsByTable[table] || [], error: null }).then(resolve, reject);
      }
    };
    return builder;
  };

  const api = {
    state,
    document,
    db,
    timers,
    client,
    channels,
    calls,
    rowsByTable,
    queries,
    applyRow(table, row) {
      const list = db[table];
      const i = list.findIndex((x) => x.id === row.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], row);
      else list.push(row);
    },
    dropRetiredAssistants() {},
    renderAll() {
      calls.renderAll++;
    },
    renderBadge() {
      calls.renderBadge++;
    },
    onRealtime() {
      calls.realtime++;
    }
  };

  // syncLatestChanges 가 부르는 실제 동기화 대신 호출만 센다(증분 조회 자체는 따로 검증).
  const realSyncCode = code.replace(
    "async function syncLatestChanges() {",
    "async function syncLatestChanges() {\n    calls.sync++;\n    if (calls.skipRealSync) return;\n    return __realSync();\n  }\n  async function __realSync() {"
  );

  const factory = new Function(
    "state",
    "document",
    "db",
    "client",
    "applyRow",
    "dropRetiredAssistants",
    "renderAll",
    "renderBadge",
    "onRealtime",
    "setInterval",
    "clearInterval",
    "setTimeout",
    "clearTimeout",
    "calls",
    "let channel = null;\n" + realSyncCode + exportTail
  );
  api.h = factory(
    state,
    document,
    db,
    client,
    api.applyRow,
    api.dropRetiredAssistants,
    api.renderAll,
    api.renderBadge,
    api.onRealtime,
    timers.setInterval,
    timers.clearInterval,
    timers.setTimeout,
    timers.clearTimeout,
    calls
  );
  return api;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// ── 1. SUBSCRIBED 복구 시 폴백 폴링이 확실히 멈춘다 ────────────────────────
{
  const h = makeHarness();
  h.calls.skipRealSync = true;
  await h.h.subscribeRealtime();
  check("구독 채널 생성", h.channels.length === 1, h.channels.length);

  h.channels[0].cb("SUBSCRIBED");
  check("SUBSCRIBED → 실시간 상태", h.state.conn === "live");
  check("SUBSCRIBED → 폴링 없음", h.timers.intervals.size === 0);

  h.channels[0].cb("CHANNEL_ERROR");
  check("CHANNEL_ERROR → 폴백 폴링 시작", h.timers.intervals.size === 1, h.timers.intervals.size);
  const interval = Array.from(h.timers.intervals.values())[0];
  check("폴백 간격 60초(10초 아님)", interval && interval.ms === 60000, interval && interval.ms);

  h.channels[0].cb("TIMED_OUT");
  h.channels[0].cb("CLOSED");
  check("끊김 반복해도 setInterval 1개만", h.timers.intervals.size === 1, h.timers.intervals.size);

  await h.timers.tickIntervals();
  check("폴링 1회 = 증분 sync + renderAll", h.calls.sync === 1 && h.calls.renderAll === 1, JSON.stringify(h.calls));

  h.channels[0].cb("SUBSCRIBED");
  check("SUBSCRIBED 복구 → clearInterval 로 폴링 중지(버그 수정)", h.timers.intervals.size === 0 && h.h.getPollTimer() === null);
  check("SUBSCRIBED 복구 → 예약된 재연결 타이머도 취소", h.timers.timeouts.size === 0, h.timers.timeouts.size);
  await flush();
  check("복구 시 놓친 글 1회 따라잡기", h.calls.sync === 2, h.calls.sync);

  h.channels[0].cb("CHANNEL_ERROR");
  check("복구 뒤 다시 끊기면 폴링 재개", h.timers.intervals.size === 1);
  h.h.stopPollingFallback();
  check("stopPollingFallback → 타이머 없음", h.timers.intervals.size === 0 && h.h.getPollTimer() === null);
}

// ── 2. 재연결(재구독) 중 옛 채널의 상태 이벤트는 무시한다 ─────────────────
{
  const h = makeHarness();
  h.calls.skipRealSync = true;
  await h.h.subscribeRealtime();
  const ch0 = h.channels[0];
  ch0.cb("CHANNEL_ERROR");
  check("끊김 → 폴링 1개 + 재연결 예약", h.timers.intervals.size === 1 && h.timers.timeouts.size === 1);
  h.timers.fireTimeouts();
  await flush();
  check("5초 뒤 재구독 → 채널 새로 만듦", h.channels.length === 2 && ch0.removed === true, h.channels.length);
  check("재구독 직후 channel 은 새 채널", h.h.getChannel() === h.channels[1]);

  ch0.cb("CLOSED"); // 옛 채널에서 늦게 오는 상태
  check("옛 채널의 CLOSED 는 무시", h.timers.intervals.size === 1, h.timers.intervals.size);

  h.channels[1].cb("SUBSCRIBED");
  check("새 채널 SUBSCRIBED → 폴링 중지", h.timers.intervals.size === 0 && h.h.getPollTimer() === null);

  h.channels[1].cb("CHANNEL_ERROR");
  check("새 채널 끊김 → 폴링 시작", h.timers.intervals.size === 1);
  h.timers.fireTimeouts();
  await flush();
  check("재구독 → 새 채널", h.channels.length === 3);

  // 로그아웃(인증 아님) 상태면 상태 콜백이 아무것도 하지 않는다.
  h.h.stopPollingFallback();
  h.state.auth = "out";
  h.channels[2].cb("CHANNEL_ERROR");
  check("로그아웃 상태에서는 폴링 시작 안 함", h.timers.intervals.size === 0);
}

// ── 3. 폴링 중 탭이 숨겨져 있으면 요청하지 않는다 ────────────────────────
{
  const h = makeHarness();
  h.calls.skipRealSync = true;
  await h.h.subscribeRealtime();
  h.channels[0].cb("CHANNEL_ERROR");
  h.document.hidden = true;
  await h.timers.tickIntervals();
  check("숨김 탭에서는 폴링 요청 생략", h.calls.sync === 0, h.calls.sync);
  h.document.hidden = false;
  await h.timers.tickIntervals();
  check("보이면 폴링 재개", h.calls.sync === 1, h.calls.sync);
}

// ── 4. syncLatestChanges 는 최근 2,000건이 아니라 새 글만 증분 조회 ────────
{
  const h = makeHarness();
  h.calls.skipRealSync = true;
  // syncLatestChanges 를 실제 본문(__realSync)으로 직접 검사하기 위해 새 하네스를 만든다.
  await h.h.subscribeRealtime();
  h.channels[0].cb("CHANNEL_ERROR");
  // 폴백 타이머 콜백 안에서 syncLatestChanges 를 부르므로, skipRealSync 를 끄고
  // db.messages + 가짜 응답으로 증분 조회를 확인한다.
  h.calls.skipRealSync = false;
  h.db.messages = [
    { id: "m1", room: "command", body: "old", created_at: "2026-12-22T06:32:03.742903+00:00" },
    { id: "m2", room: "lounge", body: "older", created_at: "2026-12-22T03:36:59.327863+00:00" }
  ];
  h.queries.length = 0;
  h.rowsByTable.messages = [
    { id: "m1", room: "command", body: "old", created_at: "2026-12-22T06:32:03.742903+00:00" },
    { id: "m3", room: "command", body: "new", created_at: "2026-12-22T07:20:25.270916+00:00" }
  ];
  h.rowsByTable.tasks = [{ id: "t1", title: "task" }];
  h.rowsByTable.assistants = [{ id: "miu", name: "피클" }];
  h.rowsByTable.memos = [{ id: "n1", body: "memo" }];

  await h.timers.tickIntervals();
  const msgQuery = h.queries.find((q) => q.table === "messages");
  const gteStep = msgQuery && msgQuery.steps.find((s) => s[0] === "gte");
  check("messages 는 gte(created_at, 최신 시각) 증분 조회", !!gteStep && gteStep[1] === "created_at" && gteStep[2] === "2026-12-22T06:32:03.742Z", JSON.stringify(gteStep));
  check("messages 에 limit(2000) 류 전체 조회 없음", !!msgQuery && !msgQuery.steps.some((s) => s[0] === "limit" || s[0] === "range"), JSON.stringify(msgQuery && msgQuery.steps));
  check("새 글 m3 합쳐짐(중복 없음)", h.db.messages.filter((m) => m.id === "m3").length === 1 && h.db.messages.filter((m) => m.id === "m1").length === 1, JSON.stringify(h.db.messages.map((m) => m.id)));
  check("tasks · assistants · memos 갱신", h.db.tasks.length === 1 && h.db.assistants.length === 1 && h.db.memos.length === 1);
  check("가짜 응답 처리 뒤 renderAll 1회", h.calls.renderAll === 1, h.calls.renderAll);

  // db.messages 가 비어 있으면 최신 1건만 받아 기준을 잡는다(전체 2,000건 조회 아님).
  h.db.messages = [];
  h.queries.length = 0;
  await h.h.syncLatestChanges();
  const firstQuery = h.queries.find((q) => q.table === "messages");
  check("빈 목록일 때는 최신 1건만 조회", !!firstQuery && firstQuery.steps.some((s) => s[0] === "limit" && s[1] === 1) && !firstQuery.steps.some((s) => s[0] === "gte"), JSON.stringify(firstQuery && firstQuery.steps));
}

console.log("\n" + passes.length + " passed, " + fails.length + " failed");
process.exit(fails.length ? 1 : 0);
