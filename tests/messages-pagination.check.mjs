#!/usr/bin/env node
/**
 * 메시지 불러오기 페이지네이션 회귀 테스트 (2026-12-06)
 *
 *   Supabase PostgREST 는 한 번에 1,000행까지만 돌려준다.
 *   app.js 의 fetchRecentMessages() 가 1,000건을 넘는 표에서도
 *   '가장 최신 글'을 빠뜨리지 않고 시간 오름차순으로 돌려주는지 확인한다.
 *
 *   실행: deno run -A tests/messages-pagination.check.mjs
 *         (node tests/messages-pagination.check.mjs 도 됨)
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const src = readFileSync(join(ROOT, "app.js"), "utf8");

// app.js 안에서 페이지네이션 부분(상수 + fetchRecentMessages)만 떼어낸다.
const start = src.indexOf("const MESSAGE_PAGE_SIZE");
const fnStart = src.indexOf("async function fetchRecentMessages()", start);
if (start < 0 || fnStart < 0) {
  console.error("FAIL  app.js 에서 fetchRecentMessages() 를 찾지 못함");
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
  console.error("FAIL  fetchRecentMessages() 본문을 잘라내지 못함");
  process.exit(1);
}

const code = src.slice(start, end);
const exportTail = "\n  return fetchRecentMessages;";

// app.js 의 sortByTime 과 같은 구현.
function sortByTime(list, key) {
  return list.slice().sort((a, b) => new Date(a[key] || 0) - new Date(b[key] || 0));
}

function makeClient(rows) {
  const calls = [];
  const client = {
    from() {
      return {
        select() {
          const q = { filter: [] };
          const api = {
            order(col, opts) {
              q.order = { col, ascending: !!(opts && opts.ascending) };
              return api;
            },
            range(lo, hi) {
              calls.push([lo, hi]);
              // 서버는 한 번에 최대 1,000행만 준다.
              const cappedHi = Math.min(hi, lo + 999);
              let sorted = rows.slice();
              if (q.order) {
                const dir = q.order.ascending ? 1 : -1;
                sorted.sort((a, b) => dir * (Date.parse(a[q.order.col]) - Date.parse(b[q.order.col])));
              }
              return Promise.resolve({ data: sorted.slice(lo, cappedHi + 1), error: null });
            },
            eq() { return api; },
            then(resolve) { return resolve({ data: rows.slice(), error: null }); }
          };
          return api;
        }
      };
    }
  };
  return { client, calls };
}

function rowsOf(n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const t = new Date(Date.UTC(2026, 10, 1, 0, 0, 0) + i * 60000).toISOString();
    rows.push({ id: "m" + String(i).padStart(5, "0"), room: i % 7 === 0 ? "lounge" : "boardroom", created_at: t, body: "msg " + i });
  }
  return rows;
}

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

for (const total of [0, 1, 999, 1000, 1001, 2000, 2300]) {
  const rows = rowsOf(total);
  const { client, calls } = makeClient(rows);
  // eval: 위에서 떼어낸 코드에 client · sortByTime · Promise 를 넘긴다.
  const factory = new Function("client", "sortByTime", code + exportTail);
  const fetchRecentMessages = factory(client, sortByTime);
  const out = await fetchRecentMessages();

  const expectedCount = Math.min(total, 2000);
  check("total=" + total + " 개수 " + expectedCount, out.length === expectedCount, out.length);

  const ascending = out.every((r, i) => i === 0 || Date.parse(out[i - 1].created_at) <= Date.parse(r.created_at));
  check("total=" + total + " 시간 오름차순", ascending);

  const dups = out.length !== new Set(out.map((r) => r.id)).size;
  check("total=" + total + " 중복 없음", !dups);

  if (total > 0) {
    check("total=" + total + " 가장 최신 글 포함", out[out.length - 1].id === rows[rows.length - 1].id, out[out.length - 1].id);
    check(
      "total=" + total + " 가장 오래된 글 포함",
      total <= 2000 ? out[0].id === rows[0].id : out[0].id === rows[total - 2000].id,
      out[0].id
    );
  }

  check("total=" + total + " 요청 1,000행 이하", calls.every(([lo, hi]) => hi - lo + 1 <= 1000), JSON.stringify(calls));
}

console.log("\n" + passes.length + " passed, " + fails.length + " failed");
process.exit(fails.length ? 1 : 0);
