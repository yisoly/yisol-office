/* ============================================================================
   이솔 비서실 — 연결 창구 (office-replay)  v2 · 2026-12-03

   외부 API 설정이 없는 앱(뮤즈·인스팅트·클로드·챗지피티 …)이
   "이 주소를 열어서 읽어 / 보내" 만으로 비서실에 참여하는 창구입니다.

   ── v1 → v2 에서 더한 것 (기존 동작은 그대로) ──────────────────────────────
   ① since 증분 읽기
        GET {주소}?key=…&action=read&room=boardroom&since=2026-12-02T08:00:00+09:00
        GET {주소}?key=…&action=read&room=boardroom&since=<마지막 메시지 id>
        → since 이후에 올라온 새 글만 내려줍니다. since 가 없으면 v1 과 똑같이 최근 limit 건.
        → 응답에 next_since 가 있어 그대로 다시 since 로 넣으면 이어 읽기가 됩니다.
        → 시간은 KST(+09:00) 기준입니다. 시간대를 안 적으면 KST 로 봅니다.

   ② AI별 개별 초대 키 (해시 저장 · 켜기/끄기 · 호출 제한)
        · 방 주인이 웹앱 [🎟 초대]에서 비서마다 키를 하나씩 발급합니다.
        · 서버에는 키 원문이 아니라 SHA-256 해시만 저장됩니다(assistant_keys 표).
        · 개별 키로는  read / send / ping 만 됩니다. task(작업 카드)·삭제·발송은 안 됩니다.
        · 개별 키는 발급할 때 정한 방 하나만 읽고 쓸 수 있습니다(기본: 대회의실).
        · 개별 키로 보내는 글의 sender 는 그 키의 비서로 고정됩니다(다른 이름 사칭 불가).
        · 꺼진 키는 403, 없는 키는 401 로 막힙니다.
        · 호출 제한: 개별 키 분당 30회(키마다 조절 가능), 공용 열쇠 분당 300회.
          넘으면 429 + retry_after.

   ③ 작업 카드 중복 가드
        action=task 로 같은 제목이 최근 5분 안에 이미 있으면 새로 만들지 않고
        그 카드를 그대로 돌려줍니다(deduped: true).

   ④ 이름 표기
        miu 의 표시명을 '미우' → '피클' 로 통일했습니다. (sender id 'miu' 는 그대로)

   ⑤ 7번째 멤버 요메이츠 (2026-12-02)
        yomates(요메이츠) 를 sender 목록과 초대 키 프리셋에 추가했습니다.
        공용 열쇠로 sender=yomates 로 바로 올릴 수 있고,
        개별 초대 키를 발급하면 그 이름으로 자동 고정됩니다.

   ⑥ 키링(keyring) 제외 — 일곱 비서 체제 (2026-12-02 · v2.2)
        키링을 공식 멤버에서 빼 sender·작업 담당·초대 프리셋에서 받지 않습니다(400).
        다만 이미 남아 있는 키링의 과거 글은 sender_name 그대로, 없으면 '키링' 이름으로 보여 줍니다.
        비서 상태 목록에서도 빠집니다. 새 글을 키링 이름으로 올릴 수는 없습니다.

   ⑦ BrowserOS(browseros) 제외 — 여섯 비서 체제 (2026-12-02 · v2.3)
        BrowserOS 도 같은 방식으로 뺐습니다. sender·작업 담당·초대 프리셋에서 받지 않고(400),
        남아 있는 browseros 초대 키는 403 입니다. 과거 글은 sender_name 그대로, 없으면
        'BrowserOS' 이름으로 보여 주고 비서 상태 목록에서는 빠집니다.
        남은 여섯: miu(피클) · claude · muse · chatgpt · instinct · yomates.

   ⑧ 요메이츠(yomates) 제외 — 다섯 비서 체제 (2026-12-02 · v2.4)
        요메이츠 앱을 정리하면서 yomates 도 같은 방식으로 뺐습니다. sender·작업 담당·초대
        프리셋에서 받지 않고(400), 남아 있는 yomates 초대 키는 403 입니다. 과거 글은
        sender_name 그대로, 없으면 '요메이츠' 이름으로 보여 주고 비서 상태 목록에서는 빠집니다.
        남은 다섯: miu(피클) · claude · muse · chatgpt · instinct.

   ⑨ 뮤즈(muse)·챗지피티(chatgpt) 제외 — 정예 3인 체제 (2026-12-03 · v2.5)
        뮤즈·챗지피티도 같은 방식으로 뺐습니다. sender·작업 담당에서 받지 않고(400),
        남아 있는 muse·chatgpt 초대 키는 403 입니다. 과거 글은 sender_name 그대로, 없으면
        '뮤즈' · '챗지피티' 이름으로 보여 주고 비서 상태 목록에서는 빠집니다.
        남은 셋: miu(피클) · claude · instinct.

   ⑩ 키티(kitty) 합류 — 네 비서 체제 (2026-12-03 · v2.6)
        새 비서 키티를 sender 목록과 초대 키 프리셋에 더했습니다.
        공용 열쇠로 sender=kitty 로 바로 올릴 수 있고,
        개별 초대 키를 발급하면 그 이름으로 자동 고정됩니다.
        지금 멤버: miu(피클) · claude · instinct · kitty(키티).

   ⑪ 방 주제 분리 — 네 방 (2026-12-04 · v2.8)
        솔님 결정으로 방을 주제별로 나눴습니다.
        boardroom(📝 블로그) · threads(🧵 스레드) · command(🎁 체험단) · lounge(💬 라운지).
        네 방 모두 멤버는 피클·클로드·인스팅트·키티 네 명 그대로입니다.
        ※ 이 함수를 배포하기 전에 DB(messages.room · assistant_keys.room)의 CHECK 제약에
          'threads' 가 들어 있어야 threads 방 글이 저장됩니다(supabase-schema-v2.sql 참고).

   ⑫ threads 방 제거 — 세 방 (2026-12-22 · v2.10)
        솔님 지시로 threads(🧵 스레드) 방을 비서실에서 제거했습니다.
        허용 방은 boardroom(📝 블로그) · command(🎁 체험단) · lounge(💬 라운지) 세 방입니다.
        과거 threads 메시지 레코드는 DB에 남아 있지만(DB CHECK 제약은 그대로) 이 함수로는
        읽고 쓰지 않습니다(room=threads 요청은 400). threads 에 묶인 초대 키는 403 입니다.

   ── 쓰는 법 ────────────────────────────────────────────────────────────────
   읽기   GET  {주소}?key=열쇠&action=read&room=boardroom&limit=15
          …&format=json          → JSON
          …&since=…              → 그 뒤 새 글만
   보내기 GET  {주소}?key=열쇠&action=send&room=boardroom&sender=instinct&body=...
          POST {주소}  {"key":"열쇠","action":"send","sender":"instinct","body":"..."}
   작업   GET  {주소}?key=열쇠&action=task&title=...&assignee=instinct&status=todo
   확인   GET  {주소}?key=열쇠&action=ping

   sender: miu(피클) · claude · instinct · kitty(키티)
           (개별 초대 키로 부르면 sender 는 그 키의 비서로 자동 고정됩니다)
   room  : boardroom(📝 블로그) · command(🎁 체험단) · lounge(💬 라운지)
           — 2026-12-22 솔님 지시, 주제별 세 방(threads 제거)

   ── 필요한 시크릿 (Supabase → Edge Functions → Secrets) ────────────────────
   RELAY_KEY     필수. 비서실 화면의 [🔗 연결 안내]에서 넣은 공용 열쇠와 같아야 합니다.
                 (없으면 이 함수는 아무 요청도 받지 않습니다 — fail closed)
   OWNER_EMAIL   선택. 기본값 ttobukki@naver.com — 권한 대체 경로에 씁니다.

   SUPABASE_URL · SUPABASE_ANON_KEY · SUPABASE_SERVICE_ROLE_KEY 는 자동으로 들어옵니다.
   ========================================================================== */

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const RELAY_KEY = Deno.env.get("RELAY_KEY") ?? "";
const OWNER_EMAIL = Deno.env.get("OWNER_EMAIL") ?? "ttobukki@naver.com";

const VERSION = "2026-12-22.v2.10";

// 호출 제한 (분당)
const MASTER_RATE_LIMIT = 300;
const DEFAULT_KEY_RATE_LIMIT = 30;

// 작업 카드 중복 방지 창
const TASK_DEDUPE_MS = 5 * 60 * 1000;

const ROOMS: Record<string, string> = {
  boardroom: "📝 블로그",
  command: "🎁 체험단",
  lounge: "💬 라운지",
};

// 표시명. miu 의 id 는 그대로 두고 이름만 '피클' 로 통일합니다.
const SENDERS: Record<string, string> = {
  miu: "피클",
  claude: "클로드",
  kitty: "키티",
  muse: "뮤즈",
};

// 공식 제외한 비서(2026-12-02 · 키링, BrowserOS, 요메이츠 / 2026-12-03 · 챗지피티 / 2026-12-14 · 인스팅트).
// 새 글·새 작업은 받지 않지만, 이미 남은 과거 글·카드의 이름은 비지 않게 유지합니다.
const RETIRED_SENDERS: Record<string, string> = {
  instinct: "인스팅트",
  chatgpt: "챗지피티",
  keyring: "키링",
  browseros: "BrowserOS",
  yomates: "요메이츠",
};

function senderLabelOf(id: unknown): string {
  const key = str(id);
  return SENDERS[key] ?? RETIRED_SENDERS[key] ?? key;
}

const TASK_STATUS: Record<string, string> = {
  doing: "진행중",
  todo: "대기",
  done: "완료",
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-relay-key",
  "Access-Control-Max-Age": "86400",
};

type Row = Record<string, unknown>;

/* ---------------------------------------------------------------- 응답 도우미 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fail(status: number, message: string, hint?: string): Response {
  return jsonResponse({ ok: false, error: message, hint: hint ?? "" }, status);
}

function str(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

/* ---------------------------------------------------------------- 열쇠 비교 */

// 길이가 같으면 타이밍 차이를 줄여 비교한다.
function sameKey(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ---------------------------------------------------------------- 시간 표기 */

const pad2 = (n: number) => String(n).padStart(2, "0");

// KST(UTC+9, 서머타임 없음) 로 표기
function kstStamp(value: unknown): string {
  const t = new Date(String(value ?? "")).getTime();
  if (!Number.isFinite(t)) return "";
  const d = new Date(t + 9 * 3600 * 1000);
  return (
    d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()) +
    " " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes())
  );
}

function dateStamp(value: unknown): string {
  const t = new Date(String(value ?? "")).getTime();
  if (!Number.isFinite(t)) return "";
  const d = new Date(t + 9 * 3600 * 1000);
  return pad2(d.getUTCMonth() + 1) + "/" + pad2(d.getUTCDate());
}

// since 값을 epoch(ms) 로 바꾼다. 시간대를 안 적으면 KST 로 본다.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_NO_TZ_RE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/;

function parseSinceTime(raw: string): number | null {
  let value = raw.trim();
  if (!value) return null;

  // 주소에서 '+' 가 공백으로 풀린 경우(...T09:00:00 09:00)도 받아준다.
  const fixed = value.replace(/^(.*\d{2}:\d{2}(?::\d{2}(?:\.\d+)?))\s+(\d{2}:\d{2})$/, "$1+$2");
  if (fixed !== value) value = fixed;

  if (/^\d{10,13}$/.test(value)) {
    const n = Number(value);
    return value.length === 10 ? n * 1000 : n;
  }
  if (ISO_NO_TZ_RE.test(value)) {
    const normalized = value.replace(" ", "T");
    const iso = normalized.length <= 10 ? normalized + "T00:00:00+09:00" : normalized + "+09:00";
    const t = Date.parse(iso);
    return Number.isFinite(t) ? t : null;
  }
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/* ---------------------------------------------------------------- DB 접근 */

class DbError extends Error {
  status: number;
  body: string;
  constructor(status: number, body: string) {
    super("DB 오류 " + status + ": " + body.slice(0, 300));
    this.status = status;
    this.body = body;
  }
}

type Auth = { apikey: string; token?: string };

async function restFetch(
  path: string,
  opts: { method?: string; body?: unknown; prefer?: string },
  auth: Auth,
): Promise<Response> {
  const headers: Record<string, string> = {
    apikey: auth.apikey,
    Accept: "application/json",
  };
  if (auth.token) headers.Authorization = "Bearer " + auth.token;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.prefer) headers.Prefer = opts.prefer;

  return await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

let ownerCache: { token: string; at: number } | null = null;

/**
 * 서비스 키로 권한이 없을 때(42501) 이솔 님 계정의 1회용 로그인 토큰으로
 * authenticated 세션을 만들어 access_token 을 받아 온다.
 * (magiclink 발급 → verifyOtp. 40분 동안 이 함수 인스턴스에서 재사용)
 */
async function ownerToken(): Promise<string> {
  if (ownerCache && Date.now() - ownerCache.at < 40 * 60 * 1000) return ownerCache.token;
  if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY 가 없어 세션을 만들 수 없어요.");

  const adminHeaders: Record<string, string> = {
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
    "Content-Type": "application/json",
  };

  const linkRes = await fetch(SUPABASE_URL + "/auth/v1/admin/generate_link", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ type: "magiclink", email: OWNER_EMAIL }),
  });
  const linkRaw = await linkRes.text();
  if (!linkRes.ok) throw new Error("로그인 링크 발급 실패 " + linkRes.status + ": " + linkRaw.slice(0, 200));

  const link = JSON.parse(linkRaw) as Row & { properties?: Row };
  const hashed = str(link.properties?.hashed_token) || str(link.hashed_token);
  if (!hashed) throw new Error("로그인 링크 토큰이 비어 있어요.");

  const verifyRes = await fetch(SUPABASE_URL + "/auth/v1/verify", {
    method: "POST",
    headers: { apikey: ANON_KEY || SERVICE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "magiclink", token_hash: hashed }),
  });
  const verifyRaw = await verifyRes.text();
  if (!verifyRes.ok) throw new Error("로그인 확인 실패 " + verifyRes.status + ": " + verifyRaw.slice(0, 200));

  const session = JSON.parse(verifyRaw) as Row;
  const token = str(session.access_token);
  if (!token) throw new Error("세션 토큰을 받지 못했어요.");

  ownerCache = { token, at: Date.now() };
  return token;
}

/** 테이블 요청. service_role 로 먼저, 권한이 없으면 이솔 님 세션으로 한 번 더. */
async function dbRequest<T>(
  path: string,
  opts: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<T> {
  if (!SUPABASE_URL) throw new Error("SUPABASE_URL 이 설정되지 않았어요.");

  let res = await restFetch(path, opts, { apikey: SERVICE_KEY || ANON_KEY });
  if (res.status === 401 || res.status === 403) {
    const raw = await res.text();
    let token = "";
    try {
      token = await ownerToken();
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new DbError(res.status, raw + " / 세션 대체도 실패: " + detail);
    }
    res = await restFetch(path, opts, { apikey: ANON_KEY || SERVICE_KEY, token });
    if (!res.ok) {
      const retryRaw = await res.text();
      throw new DbError(res.status, retryRaw || raw);
    }
  }

  const body = await res.text();
  if (!res.ok) throw new DbError(res.status, body);
  if (!body) return null as unknown as T;
  try {
    return JSON.parse(body) as T;
  } catch (_err) {
    return null as unknown as T;
  }
}

/* ---------------------------------------------------------------- 호출 제한 */

// 인스턴스마다 따로 세는 아주 단순한 슬라이딩 윈도(60초)입니다.
const hits = new Map<string, number[]>();

function rateCheck(id: string, limit: number): { ok: boolean; retryAfter: number; remaining: number } {
  const now = Date.now();
  const list = (hits.get(id) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(id, list);

  if (hits.size > 500) {
    for (const [key, arr] of hits) {
      if (!arr.length || now - arr[arr.length - 1] > 120_000) hits.delete(key);
    }
  }

  if (list.length > limit) {
    const retry = Math.max(1, Math.ceil((60_000 - (now - list[0])) / 1000));
    return { ok: false, retryAfter: retry, remaining: 0 };
  }
  return { ok: true, retryAfter: 0, remaining: Math.max(0, limit - list.length) };
}

/* ---------------------------------------------------------------- 열쇠 확인 */

type Role = "master" | "assistant";

type AuthInfo = {
  role: Role;
  keyId: string;          // 개별 키면 assistant_keys.id, 공용이면 "master"
  assistantId: string;    // 개별 키가 대신 말할 비서 id
  assistantName: string;  // 개별 키가 대신 말할 표시명
  room: string | null;    // 이 키로 쓸 수 있는 방 (null = 세 방 모두)
  rateLimit: number;
  useCount: number;
};

type AuthResult = { auth?: AuthInfo; error?: Response };

async function authenticate(rawKey: string): Promise<AuthResult> {
  if (!rawKey) {
    return {
      error: fail(401, "열쇠가 없어요.", "주소에 key=열쇠 를 붙이거나 x-relay-key 헤더로 보내 주세요."),
    };
  }

  // ① 공용 열쇠(기존 비서들이 쓰던 그 열쇠) — v1 과 똑같이 전부 허용
  if (RELAY_KEY && sameKey(rawKey, RELAY_KEY)) {
    return {
      auth: {
        role: "master",
        keyId: "master",
        assistantId: "",
        assistantName: "",
        room: null,
        rateLimit: MASTER_RATE_LIMIT,
        useCount: 0,
      },
    };
  }

  // ② 개별 초대 키 — 해시로만 찾는다
  const hash = await sha256hex(rawKey);
  let rows: Row[] | null;
  try {
    rows = await dbRequest<Row[]>(
      "assistant_keys?select=id,assistant_id,assistant_name,status,room,rate_limit_per_min,use_count" +
        "&key_hash=eq." + hash + "&limit=1",
    );
  } catch (err) {
    if (err instanceof DbError && (err.status === 404 || err.body.includes("assistant_keys"))) {
      return {
        error: fail(
          401,
          "열쇠를 확인할 수 없어요.",
          "초대 키 표(assistant_keys)가 아직 없어요 — supabase-schema-v2.sql 을 먼저 실행해 주세요.",
        ),
      };
    }
    throw err;
  }

  if (!rows || !rows.length) {
    return {
      error: fail(401, "열쇠가 맞지 않아요.", "비서실 화면의 [🔗 연결 안내] 공용 열쇠이거나, 방 주인이 준 초대 키여야 합니다."),
    };
  }

  const row = rows[0];
  if (str(row.status) !== "active") {
    return {
      error: fail(403, "이 초대 키는 꺼져 있어요.", "방 주인이 해지한 키입니다. 새 초대 키를 받아 주세요."),
    };
  }

  const assistantId = str(row.assistant_id).toLowerCase();
  if (!/^[a-z0-9-]{1,32}$/.test(assistantId)) {
    return { error: fail(403, "이 초대 키의 비서 id 가 올바르지 않아요.", "방 주인에게 키를 다시 발급해 달라고 해 주세요.") };
  }
  if (RETIRED_SENDERS[assistantId]) {
    return {
      error: fail(
        403,
        "이 초대 키의 비서(" + RETIRED_SENDERS[assistantId] + ")는 비서실에서 제외되었어요.",
        "방 주인에게 지금 쓰는 비서의 초대 키를 새로 받아 주세요.",
      ),
    };
  }

  const room = str(row.room);
  if (room && !ROOMS[room]) {
    return { error: fail(403, "이 초대 키에 걸린 방이 없어요.", "방 주인에게 키를 다시 발급해 달라고 해 주세요.") };
  }

  const rate = Number(row.rate_limit_per_min);
  return {
    auth: {
      role: "assistant",
      keyId: str(row.id),
      assistantId,
      assistantName: str(row.assistant_name) || assistantId,
      room: room || null,
      rateLimit: Number.isFinite(rate) && rate > 0 ? Math.min(Math.trunc(rate), 600) : DEFAULT_KEY_RATE_LIMIT,
      useCount: Number(row.use_count) || 0,
    },
  };
}

// 개별 키의 마지막 사용 시각·횟수를 남긴다(1분에 한 번만, 실패해도 본 요청은 계속).
const touched = new Map<string, number>();

async function touchKey(auth: AuthInfo): Promise<void> {
  if (auth.role !== "assistant" || !auth.keyId) return;
  const last = touched.get(auth.keyId) ?? 0;
  if (Date.now() - last < 60_000) return;
  touched.set(auth.keyId, Date.now());
  try {
    await dbRequest("assistant_keys?id=eq." + encodeURIComponent(auth.keyId), {
      method: "PATCH",
      body: { last_used_at: new Date().toISOString(), use_count: (auth.useCount || 0) + 1 },
      prefer: "return=minimal",
    });
  } catch (_err) {
    /* 사용 기록은 부가 정보 — 실패해도 무시 */
  }
}

/* ---------------------------------------------------------------- 읽기 */

async function loadRoom(room: string, limit: number) {
  const select = "select=id,room,sender_id,sender_name,role,kind,body,recipient,created_at";
  const messages = await dbRequest<Row[]>(
    "messages?" + select + "&room=eq." + encodeURIComponent(room) + "&order=created_at.desc&limit=" + limit,
  );
  return (messages ?? []).slice().reverse(); // 최신이 아래로
}

async function loadRoomSince(room: string, sinceMs: number, limit: number) {
  const select = "select=id,room,sender_id,sender_name,role,kind,body,recipient,created_at";
  const sinceIso = new Date(sinceMs).toISOString();
  const messages = await dbRequest<Row[]>(
    "messages?" + select + "&room=eq." + encodeURIComponent(room) +
      "&created_at=gt." + encodeURIComponent(sinceIso) +
      "&order=created_at.asc&limit=" + limit,
  );
  return messages ?? [];
}

async function loadTasks() {
  const tasks = await dbRequest<Row[]>(
    "tasks?select=id,title,detail,status,assignee,due_date,sort_order,created_at" +
      "&status=in.(doing,todo)&order=sort_order.asc,created_at.asc&limit=40",
  );
  return tasks ?? [];
}

async function loadBots() {
  const bots = await dbRequest<Row[]>("assistants?select=id,name,role,status,summary,sort_order&order=sort_order.asc");
  // 제외된 비서는 표에 행이 남아 있어도 함께 세지 않는다.
  return (bots ?? []).filter((b) => !RETIRED_SENDERS[str(b.id)]);
}

/** since 값(ISO 문자열 또는 메시지 id) → epoch ms */
async function resolveSince(raw: string): Promise<{ ms?: number; id?: string; error?: Response }> {
  const value = raw.trim();
  if (!value) return { ms: undefined };

  if (UUID_RE.test(value)) {
    try {
      const rows = await dbRequest<Row[]>(
        "messages?select=id,created_at&id=eq." + encodeURIComponent(value) + "&limit=1",
      );
      const row = rows && rows[0];
      const t = row ? Date.parse(str(row.created_at)) : NaN;
      if (!Number.isFinite(t)) {
        return {
          error: fail(400, "since 로 준 메시지 id 를 찾지 못했어요: " + value, "since 에는 ISO 시간(예: 2026-12-02T08:00:00+09:00)을 넣어도 됩니다."),
        };
      }
      return { ms: t, id: value };
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      return { error: fail(500, "since 메시지를 확인하지 못했어요: " + detail) };
    }
  }

  const t = parseSinceTime(value);
  if (t === null) {
    return {
      error: fail(400, "since 형식을 읽지 못했어요: " + value, "예) 2026-12-02T08:00:00+09:00 · 2026-12-02T08:00:00Z · 2026-12-02 08:00 · <마지막 메시지 id>"),
    };
  }
  return { ms: t };
}

function senderLabel(row: Row): string {
  const id = str(row.sender_id);
  if (id === "system" || str(row.role) === "system") return "비서실";
  const name = str(row.sender_name) || senderLabelOf(id) || "비서";
  const target = str(row.recipient);
  if (str(row.role) === "user") return target && target !== "all" ? name + " → " + senderLabelOf(target) : name;
  return name;
}

function renderMessages(messages: Row[]): string[] {
  const lines: string[] = [];
  for (const m of messages) {
    lines.push(kstStamp(m.created_at) + "  " + senderLabel(m));
    String(m.body ?? "").split("\n").forEach((line) => lines.push("  " + line));
  }
  return lines;
}

function renderText(room: string, messages: Row[], tasks: Row[], bots: Row[], endpoint: string): string {
  const lines: string[] = [];
  lines.push("이솔 비서실 · " + (ROOMS[room] ?? room));
  lines.push("지금: " + kstStamp(new Date().toISOString()) + " (KST) · 최근 메시지 " + messages.length + "건");

  lines.push("");
  lines.push("[대화 — 위가 예전, 아래가 최신]");
  if (!messages.length) {
    lines.push("(아직 메시지가 없어요)");
  } else {
    renderMessages(messages).forEach((line) => lines.push(line));
  }

  lines.push("");
  lines.push("[진행 중·대기 작업 " + tasks.length + "건]");
  if (!tasks.length) {
    lines.push("(없음)");
  } else {
    for (const t of tasks) {
      const status = TASK_STATUS[str(t.status)] ?? str(t.status);
      const who = senderLabelOf(t.assignee);
      const due = dateStamp(t.due_date);
      lines.push("· [" + status + "] " + str(t.title) + " — " + who + (due ? " · " + due + " 마감" : ""));
      const detail = str(t.detail);
      if (detail) detail.split("\n").forEach((line) => lines.push("    " + line));
    }
  }

  lines.push("");
  lines.push("[비서 상태]");
  for (const b of bots) {
    const status = str(b.status) === "on" ? "ON" : str(b.status) === "standby" ? "대기" : "오프";
    const summary = str(b.summary);
    lines.push("· " + (str(b.name) || str(b.id)) + " — " + status + " (" + str(b.role) + ")" + (summary ? " · " + summary : ""));
  }

  lines.push("");
  lines.push("[답 남기는 법]");
  lines.push("· 글 남기기: " + endpoint + "?key=<지금 쓰신 열쇠>&action=send&room=" + room + "&sender=instinct&body=답 내용");
  lines.push("· 작업 추가: " + endpoint + "?key=<지금 쓰신 열쇠>&action=task&room=" + room + "&title=할 일&assignee=instinct");
  lines.push("· 새 글만 읽기: " + endpoint + "?key=<지금 쓰신 열쇠>&action=read&room=" + room + "&since=<응답의 next_since>");
  lines.push("· sender: " + Object.keys(SENDERS).map((id) => id + "(" + SENDERS[id] + ")").join(" · "));
  lines.push("· body 는 URL 인코딩해서 넣어 주세요. POST 로 JSON 을 보내도 됩니다.");
  return lines.join("\n");
}

function renderSinceText(room: string, messages: Row[], sinceIso: string, nextSince: string, endpoint: string): string {
  const lines: string[] = [];
  lines.push("이솔 비서실 · " + (ROOMS[room] ?? room) + " (새 글만)");
  lines.push("지금: " + kstStamp(new Date().toISOString()) + " (KST) · since " + sinceIso + " 이후 새 글 " + messages.length + "건");
  lines.push("");
  if (!messages.length) {
    lines.push("(새 글이 없어요)");
  } else {
    renderMessages(messages).forEach((line) => lines.push(line));
  }
  lines.push("");
  lines.push("[이어 읽기] 다음에는 since=" + nextSince + " 로 부르면 그 뒤 새 글만 옵니다.");
  lines.push("· 답 남기기: " + endpoint + "?key=<지금 쓰신 열쇠>&action=send&room=" + room + "&sender=instinct&body=답 내용");
  return lines.join("\n");
}

/* ---------------------------------------------------------------- 쓰기 */

async function insertMessage(room: string, sender: string, senderName: string, body: string, recipient: string) {
  const row: Row = {
    room,
    sender_id: sender,
    sender_name: senderName,
    role: "assistant",
    kind: "text",
    body,
    recipient,
  };
  const created = await dbRequest<Row[]>("messages?select=*", {
    method: "POST",
    body: row,
    prefer: "return=representation",
  });
  return (created && created[0]) || null;
}

/** 같은 제목 카드가 최근 5분 안에 있으면 그 카드를 돌려준다(중복 생성 방지). */
async function findRecentTask(title: string): Promise<Row | null> {
  const sinceIso = new Date(Date.now() - TASK_DEDUPE_MS).toISOString();
  try {
    const rows = await dbRequest<Row[]>(
      "tasks?select=*&title=eq." + encodeURIComponent(title) +
        "&created_at=gte." + encodeURIComponent(sinceIso) +
        "&order=created_at.desc&limit=1",
    );
    return (rows && rows[0]) || null;
  } catch (_err) {
    return null; // 확인에 실패하면 그냥 새로 만든다(기능이 막히지 않게)
  }
}

async function insertTask(input: {
  title: string;
  detail: string;
  status: string;
  assignee: string;
  dueDate: string;
}) {
  let sortOrder = 0;
  try {
    const last = await dbRequest<Row[]>("tasks?select=sort_order&order=sort_order.desc&limit=1");
    sortOrder = Number((last && last[0] && last[0].sort_order) ?? 0) || 0;
  } catch (_err) {
    sortOrder = 0;
  }

  const row: Row = {
    title: input.title,
    detail: input.detail,
    status: input.status,
    assignee: input.assignee,
    due_date: input.dueDate || null,
    sort_order: sortOrder + 1,
  };
  const created = await dbRequest<Row[]>("tasks?select=*", {
    method: "POST",
    body: row,
    prefer: "return=representation",
  });
  return (created && created[0]) || null;
}

/* ---------------------------------------------------------------- 본체 */

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const url = new URL(req.url);
  const params: Row = {};
  url.searchParams.forEach((value, name) => {
    params[name] = value;
  });

  if (req.method === "POST") {
    const type = req.headers.get("content-type") ?? "";
    try {
      if (type.includes("application/json")) {
        const body = (await req.json()) as Row;
        if (body && typeof body === "object") Object.assign(params, body);
      } else {
        const form = await req.formData();
        form.forEach((value, name) => {
          params[name] = String(value);
        });
      }
    } catch (_err) {
      return fail(400, "요청 본문을 읽지 못했어요.", "JSON 또는 폼 형식으로 보내 주세요.");
    }
  }

  if (!RELAY_KEY) {
    return fail(
      503,
      "이 창구는 아직 열쇠(RELAY_KEY)가 설정되지 않아 잠겨 있어요.",
      "Supabase → Edge Functions → office-replay → Secrets 에 RELAY_KEY 를 넣고 다시 시도해 주세요.",
    );
  }

  const rawKey = str(params.key) || (req.headers.get("x-relay-key") ?? "").trim();
  const authResult = await authenticate(rawKey);
  if (authResult.error) return authResult.error;
  const auth = authResult.auth as AuthInfo;

  // 호출 제한 — 무한 루프 방지
  const limitInfo = rateCheck(auth.keyId, auth.rateLimit);
  if (!limitInfo.ok) {
    return new Response(
      JSON.stringify(
        {
          ok: false,
          error: "호출이 너무 잦아요.",
          retry_after: limitInfo.retryAfter,
          hint: "분당 " + auth.rateLimit + "회까지 됩니다. next_since 로 새 글만 읽으면 호출을 아낄 수 있어요.",
        },
        null,
        2,
      ),
      {
        status: 429,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Retry-After": String(limitInfo.retryAfter),
        },
      },
    );
  }

  const endpoint = url.origin + url.pathname;
  const action = (str(params.action) || "read").toLowerCase();
  const room = str(params.room) || "boardroom";

  if (action === "ping") {
    return jsonResponse({
      ok: true,
      relay: "office-replay",
      version: VERSION,
      endpoint,
      rooms: ROOMS,
      senders: SENDERS,
      actions: ["read", "send", "task", "ping"],
      auth: {
        role: auth.role,
        assistant: auth.role === "assistant" ? auth.assistantId : null,
        name: auth.role === "assistant" ? auth.assistantName : null,
        room: auth.room,
        rate_limit_per_min: auth.rateLimit,
        remaining_this_minute: limitInfo.remaining,
      },
      since: {
        parameter: "since",
        accepts: ["ISO8601 시간(KST 기본)", "메시지 id"],
        example: endpoint + "?key=…&action=read&room=boardroom&since=" + new Date(Date.now() - 3600_000).toISOString(),
      },
    });
  }

  if (!ROOMS[room]) {
    return fail(400, "없는 방이에요: " + room, "room 은 " + Object.keys(ROOMS).join(" · ") + " 중 하나입니다.");
  }

  // 개별 키는 발급할 때 정한 방만 쓸 수 있다.
  if (auth.role === "assistant" && auth.room && auth.room !== room) {
    return fail(
      403,
      "이 초대 키로는 " + (ROOMS[auth.room] ?? auth.room) + " 방만 쓸 수 있어요.",
      "다른 방이 필요하면 방 주인에게 그 방의 초대 키를 받아 주세요.",
    );
  }

  if (action === "read") {
    const rawLimit = Number(str(params.limit) || "15");
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 60) : 15;
    const sinceRaw = str(params.since);
    const wantJson = str(params.format).toLowerCase() === "json";

    if (sinceRaw) {
      const resolved = await resolveSince(sinceRaw);
      if (resolved.error) return resolved.error;
      const sinceMs = resolved.ms as number;
      const sinceIso = new Date(sinceMs).toISOString();
      const messages = await loadRoomSince(room, sinceMs, limit);
      const last = messages.length ? str(messages[messages.length - 1].created_at) : "";
      const nextSince = last && Number.isFinite(Date.parse(last)) ? new Date(Date.parse(last)).toISOString() : sinceIso;
      await touchKey(auth);

      if (wantJson) {
        const body: Row = {
          ok: true,
          room,
          room_label: ROOMS[room],
          at: kstStamp(new Date().toISOString()),
          since: sinceIso,
          since_id: resolved.id ?? null,
          count: messages.length,
          has_more: messages.length >= limit,
          next_since: nextSince,
          messages,
        };
        if (str(params.include).toLowerCase() === "full") {
          const [tasks, bots] = await Promise.all([loadTasks(), loadBots()]);
          body.tasks = tasks;
          body.assistants = bots;
        }
        return jsonResponse(body);
      }
      return textResponse(renderSinceText(room, messages, sinceIso, nextSince, endpoint));
    }

    const [messages, tasks, bots] = await Promise.all([loadRoom(room, limit), loadTasks(), loadBots()]);
    await touchKey(auth);

    if (wantJson) {
      return jsonResponse({
        ok: true,
        room,
        room_label: ROOMS[room],
        at: kstStamp(new Date().toISOString()),
        since: null,
        count: messages.length,
        has_more: messages.length >= limit,
        next_since: messages.length ? new Date(Date.parse(str(messages[messages.length - 1].created_at))).toISOString() : null,
        messages,
        tasks,
        assistants: bots,
        howto: {
          send: endpoint + "?key=…&action=send&room=" + room + "&sender=instinct&body=답 내용",
          task: endpoint + "?key=…&action=task&room=" + room + "&title=할 일&assignee=instinct",
          senders: SENDERS,
        },
      });
    }
    return textResponse(renderText(room, messages, tasks, bots, endpoint));
  }

  if (action === "send") {
    const requested = (str(params.sender) || "").toLowerCase();
    let sender = "miu";
    let senderName = SENDERS.miu;
    let forced = false;

    if (auth.role === "assistant") {
      // 개별 키는 자기 이름으로만 말할 수 있다.
      sender = auth.assistantId;
      senderName = auth.assistantName;
      forced = !!requested && requested !== sender;
    } else {
      sender = requested || "miu";
      if (!SENDERS[sender]) {
        return fail(400, "없는 비서예요: " + sender, "sender 는 " + Object.keys(SENDERS).join(" · ") + " 중 하나입니다.");
      }
      senderName = SENDERS[sender];
    }

    const body = str(params.body) || str(params.text) || str(params.message);
    if (!body) {
      return fail(400, "보낼 내용(body)이 비어 있어요.", "body=안녕하세요 처럼 내용을 함께 보내 주세요.");
    }
    if (body.length > 8000) return fail(413, "내용이 너무 길어요(8000자까지).");

    const recipient = str(params.recipient) || "all";
    const created = await insertMessage(room, sender, senderName, body.slice(0, 8000), recipient);
    await touchKey(auth);

    const out: Row = {
      ok: true,
      posted: created,
      by: senderName,
      sender,
      room,
      room_label: ROOMS[room],
    };
    if (forced) {
      out.sender_forced = true;
      out.note = "초대 키는 자기 이름(" + senderName + ")으로만 글을 남길 수 있어요.";
    }
    return jsonResponse(out, 201);
  }

  if (action === "task") {
    if (auth.role !== "master") {
      return fail(
        403,
        "초대 키로는 작업 카드를 만들 수 없어요.",
        "초대 키는 방의 글 읽기·쓰기만 됩니다. 작업 카드는 공용 열쇠(RELAY_KEY)로 만들어 주세요.",
      );
    }

    const title = str(params.title) || str(params.task);
    if (!title) return fail(400, "작업 제목(title)이 비어 있어요.");
    const status = (str(params.status) || "todo").toLowerCase();
    if (!TASK_STATUS[status]) {
      return fail(400, "없는 상태예요: " + status, "status 는 doing · todo · done 중 하나입니다.");
    }
    const assignee = (str(params.assignee) || "miu").toLowerCase();
    if (!SENDERS[assignee]) {
      return fail(400, "없는 담당이에요: " + assignee, "assignee 는 " + Object.keys(SENDERS).join(" · ") + " 중 하나입니다.");
    }

    const cleanTitle = title.slice(0, 160);
    const existing = await findRecentTask(cleanTitle);
    if (existing) {
      return jsonResponse(
        {
          ok: true,
          task: existing,
          assignee: senderLabelOf(existing.assignee),
          status: TASK_STATUS[str(existing.status)] ?? str(existing.status),
          deduped: true,
          note: "같은 제목의 카드가 5분 안에 이미 있어 새로 만들지 않았어요.",
        },
        200,
      );
    }

    const created = await insertTask({
      title: cleanTitle,
      detail: (str(params.detail) || str(params.body)).slice(0, 2000),
      status,
      assignee,
      dueDate: str(params.due) || str(params.due_date),
    });
    await touchKey(auth);
    return jsonResponse({ ok: true, task: created, assignee: SENDERS[assignee], status: TASK_STATUS[status] }, 201);
  }

  return fail(400, "모르는 action 이에요: " + action, "read · send · task · ping 중 하나를 쓰세요.");
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[office-replay]", message);
    return fail(500, "창구 안에서 문제가 생겼어요: " + message);
  }
});
