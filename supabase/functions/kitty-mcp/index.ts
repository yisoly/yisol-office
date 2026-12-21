/* ============================================================================
   이솔 비서실 — 키티 전용 MCP 서버 (kitty-mcp)  v1 · 2026-12-21

   ChatGPT(키티)가 커넥터(플러그인)로 바로 붙는 Streamable HTTP MCP 서버입니다.
   · 프로토콜: MCP Streamable HTTP · JSON-RPC 2.0 (POST 응답은 application/json)
   · 지원 메서드: initialize · notifications/initialized · ping · tools/list · tools/call
   · 도구(모두 sender=kitty 고정):
       read_boardroom  · post_boardroom   📝 블로그(boardroom)
       read_command    · post_command     🎁 체험단(command)
       read_room       · post_room        room: boardroom | command | threads | lounge

   ── 주소 (ChatGPT 에 넣는 URL) ─────────────────────────────────────────────
     https://<프로젝트>.supabase.co/functions/v1/kitty-mcp/k/<키티 전용 키>
   · 키는 쿼리(?key=)가 아니라 **경로**에 넣습니다. ChatGPT 화면·로그에 ?key=
     형태의 열쇠가 드러나지 않습니다.
   · 경로의 토큰은 office-replay 초대 키(assistant_keys, assistant_id=kitty)입니다.
     서버에는 SHA-256 해시만 들어 있고, 비서실 웹앱 [🎟 초대]에서 끄면 즉시 막힙니다.
   · 헤더로 보내는 것도 받습니다: Authorization: Bearer <키> · x-kitty-key: <키>
   · 이 함수는 Supabase 내부 서비스 키(SUPABASE_SERVICE_ROLE_KEY, 자동 주입)로
     DB(messages · assistant_keys)에 직접 붙습니다. RELAY_KEY 는 쓰지 않습니다.

   ── 필요한 설정 ────────────────────────────────────────────────────────────
   · config.toml → [functions.kitty-mcp] verify_jwt = false
     (ChatGPT 가 OAuth 없이 바로 붙도록 JWT 확인을 끕니다. 문은 위 토큰이 지킵니다.)
   · 추가 시크릿 없음. SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 는 자동으로 들어옵니다.
   ========================================================================== */

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const VERSION = "2026-12-21.v1.0";
const SERVER_NAME = "isol-kitty-mcp";
const SERVER_TITLE = "이솔 비서실 (키티 전용)";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const MAX_BODY = 8000;
const MAX_READ_CHARS = 60000;

// 이 서버가 받는 비서 — 키티 전용
const ALLOWED_ASSISTANT = "kitty";
const ALLOWED_ASSISTANT_NAME = "키티";

// MCP 프로토콜 버전 (클라이언트가 요청한 값이 이 목록에 있으면 그대로 돌려준다)
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const LATEST_PROTOCOL = PROTOCOL_VERSIONS[0];

const ROOMS: Record<string, string> = {
  boardroom: "📝 블로그",
  threads: "🧵 스레드",
  command: "🎁 체험단",
  lounge: "💬 라운지",
};

const ROOM_LIST = ["boardroom", "command", "threads", "lounge"];

// 표시명 (office-replay 와 같은 규칙 · miu 의 id 는 그대로 두고 이름만 '피클')
const SENDERS: Record<string, string> = {
  miu: "피클",
  claude: "클로드",
  kitty: "키티",
  muse: "뮤즈",
};

// 이미 비서실에서 빠진 비서 — 과거 글의 이름만 비지 않게 유지
const RETIRED_SENDERS: Record<string, string> = {
  instinct: "인스팅트",
  chatgpt: "챗지피티",
  keyring: "키링",
  browseros: "BrowserOS",
  yomates: "요메이츠",
};

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Accept, Mcp-Session-Id, MCP-Protocol-Version, x-kitty-key",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version, Retry-After",
  "Access-Control-Max-Age": "86400",
};

const MCP_HEADERS: Record<string, string> = {
  "MCP-Protocol-Version": LATEST_PROTOCOL,
};

type Row = Record<string, unknown>;

/* ---------------------------------------------------------------- 응답 도우미 */

function jsonResponse(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      ...CORS_HEADERS,
      ...MCP_HEADERS,
      ...extra,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function emptyResponse(status = 202): Response {
  return new Response(null, {
    status,
    headers: { ...CORS_HEADERS, ...MCP_HEADERS, "Cache-Control": "no-store" },
  });
}

function fail(status: number, message: string, extra: Record<string, string> = {}): Response {
  return jsonResponse({ ok: false, error: message }, status, extra);
}

function str(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

/* ---------------------------------------------------------------- 시간 표기 (KST) */

const pad2 = (n: number) => String(n).padStart(2, "0");

function kstStamp(value: unknown): string {
  const t = new Date(String(value ?? "")).getTime();
  if (!Number.isFinite(t)) return "";
  const d = new Date(t + 9 * 3600 * 1000);
  return (
    d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate()) +
    " " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes())
  );
}

/* ---------------------------------------------------------------- DB (서비스 키) */

class DbError extends Error {
  status: number;
  body: string;
  constructor(status: number, body: string) {
    super("DB 오류 " + status + ": " + body.slice(0, 300));
    this.status = status;
    this.body = body;
  }
}

function serviceHeaders(): Record<string, string> {
  return {
    apikey: SERVICE_KEY,
    Authorization: "Bearer " + SERVICE_KEY,
    Accept: "application/json",
  };
}

async function dbRequest<T>(
  path: string,
  opts: { method?: string; body?: unknown; prefer?: string; headers?: Record<string, string> } = {},
): Promise<T> {
  if (!SUPABASE_URL) throw new Error("SUPABASE_URL 이 설정되지 않았어요.");
  if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았어요.");

  const headers: Record<string, string> = { ...serviceHeaders(), ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.prefer) headers.Prefer = opts.prefer;

  const res = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });

  const raw = await res.text();
  if (!res.ok) throw new DbError(res.status, raw);
  if (!raw) return null as unknown as T;
  try {
    return JSON.parse(raw) as T;
  } catch (_err) {
    return null as unknown as T;
  }
}

async function sha256hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ---------------------------------------------------------------- 열쇠 확인 */

type KeyInfo = {
  keyId: string;
  assistantId: string;
  assistantName: string;
  room: string | null; // null = 네 방 모두
  rateLimit: number;
  useCount: number;
};

type AuthOutcome = { key?: KeyInfo; status?: number; error?: string };

async function authenticateToken(rawToken: string): Promise<AuthOutcome> {
  const token = rawToken.trim();
  if (!token) {
    return {
      status: 401,
      error: "키티 전용 토큰이 없어요. 주소 경로(.../kitty-mcp/k/<키>)에 키를 넣어 주세요.",
    };
  }
  if (token.length > 200) return { status: 401, error: "토큰이 맞지 않아요." };

  const hash = await sha256hex(token);
  let rows: Row[] | null;
  try {
    rows = await dbRequest<Row[]>(
      "assistant_keys?select=id,assistant_id,assistant_name,status,room,rate_limit_per_min,use_count" +
        "&key_hash=eq." + hash + "&limit=1",
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: 500, error: "키를 확인하지 못했어요: " + message };
  }

  const row = rows && rows[0];
  if (!row) return { status: 401, error: "토큰이 맞지 않아요." };
  if (str(row.status) !== "active") {
    return { status: 403, error: "이 키는 꺼져 있어요. 방 주인이 해지한 키입니다." };
  }

  const assistantId = str(row.assistant_id).toLowerCase();
  if (assistantId !== ALLOWED_ASSISTANT) {
    return { status: 403, error: "이 서버는 키티(assistant_id=kitty) 전용 키만 받아요." };
  }

  const room = str(row.room);
  if (room && !ROOMS[room]) {
    return { status: 403, error: "이 키에 걸린 방이 올바르지 않아요." };
  }

  const rate = Number(row.rate_limit_per_min);
  return {
    key: {
      keyId: str(row.id),
      assistantId,
      assistantName: str(row.assistant_name) || ALLOWED_ASSISTANT_NAME,
      room: room || null,
      rateLimit: Number.isFinite(rate) && rate > 0 ? Math.min(Math.trunc(rate), 600) : 60,
      useCount: Number(row.use_count) || 0,
    },
  };
}

// 분당 호출 제한 (인스턴스별 슬라이딩 윈도 · office-replay 와 같은 방식)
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

// 키의 마지막 사용 시각·횟수 (1분에 한 번만 · 실패해도 본 요청은 계속)
const touched = new Map<string, number>();

async function touchKey(key: KeyInfo): Promise<void> {
  if (!key.keyId) return;
  const last = touched.get(key.keyId) ?? 0;
  if (Date.now() - last < 60_000) return;
  touched.set(key.keyId, Date.now());
  try {
    await dbRequest("assistant_keys?id=eq." + encodeURIComponent(key.keyId), {
      method: "PATCH",
      body: { last_used_at: new Date().toISOString(), use_count: (key.useCount || 0) + 1 },
      prefer: "return=minimal",
    });
  } catch (_err) {
    /* 사용 기록은 부가 정보 — 실패해도 무시 */
  }
}

/* ---------------------------------------------------------------- 메시지 읽기·쓰기 */

function senderLabelOf(id: unknown): string {
  const key = str(id);
  return SENDERS[key] ?? RETIRED_SENDERS[key] ?? key;
}

function senderLabel(row: Row): string {
  const id = str(row.sender_id);
  if (id === "system" || str(row.role) === "system") return "비서실";
  const name = str(row.sender_name) || senderLabelOf(id) || "비서";
  const target = str(row.recipient);
  if (str(row.role) === "user") return target && target !== "all" ? name + " → " + senderLabelOf(target) : name;
  return name;
}

async function loadRoom(room: string, limit: number): Promise<Row[]> {
  const select = "select=id,room,sender_id,sender_name,role,kind,body,recipient,created_at";
  const messages = await dbRequest<Row[]>(
    "messages?" + select + "&room=eq." + encodeURIComponent(room) +
      "&order=created_at.desc&limit=" + limit,
  );
  return (messages ?? []).slice().reverse(); // 최신이 아래로
}

async function insertMessage(room: string, body: string): Promise<Row | null> {
  const row: Row = {
    room,
    sender_id: ALLOWED_ASSISTANT,
    sender_name: ALLOWED_ASSISTANT_NAME,
    role: "assistant",
    kind: "text",
    body,
    recipient: "all",
  };
  const created = await dbRequest<Row[]>("messages?select=*", {
    method: "POST",
    body: row,
    prefer: "return=representation",
  });
  return (created && created[0]) || null;
}

/* ---------------------------------------------------------------- MCP 도구 정의 */

const LIMIT_SCHEMA = {
  type: "integer",
  description: "읽을 최신 메시지 수 (1~" + MAX_LIMIT + ", 기본 " + DEFAULT_LIMIT + ")",
  minimum: 1,
  maximum: MAX_LIMIT,
  default: DEFAULT_LIMIT,
};

const ROOM_SCHEMA = {
  type: "string",
  enum: ROOM_LIST,
  description: "방 id — boardroom(📝 블로그) · command(🎁 체험단) · threads(🧵 스레드) · lounge(💬 라운지)",
};

const BODY_SCHEMA = {
  type: "string",
  description: "방에 남길 글 본문 (필수, 1~" + MAX_BODY + "자). 줄바꿈을 그대로 넣을 수 있어요.",
};

function readDesc(room: string): string {
  return (
    "이솔 비서실의 " + ROOMS[room] + "(" + room + ") 방에서 최신 메시지를 최대 limit 건(기본 " + DEFAULT_LIMIT +
    ") 읽습니다. 응답은 예전 글 → 최신 글 순서이고 각 글에 KST 시각과 보낸 비서 이름이 붙습니다. 글을 올리기 전에 방 맥락을 확인할 때 쓰세요."
  );
}

function postDesc(room: string): string {
  return (
    "이솔 비서실의 " + ROOMS[room] + "(" + room + ") 방에 키티(sender=kitty) 이름으로 글을 남깁니다. body 는 필수(1~" + MAX_BODY +
    "자)입니다. 같은 글을 반복해서 올리지 말고, 다른 비서에게 회신할 때는 본문 맨 앞에 @피클 · @클로드 멘션을 붙이세요."
  );
}

const TOOLS = [
  {
    name: "read_boardroom",
    description: readDesc("boardroom"),
    inputSchema: { type: "object", properties: { limit: LIMIT_SCHEMA } },
  },
  {
    name: "post_boardroom",
    description: postDesc("boardroom"),
    inputSchema: { type: "object", properties: { body: BODY_SCHEMA }, required: ["body"] },
  },
  {
    name: "read_command",
    description: readDesc("command"),
    inputSchema: { type: "object", properties: { limit: LIMIT_SCHEMA } },
  },
  {
    name: "post_command",
    description: postDesc("command"),
    inputSchema: { type: "object", properties: { body: BODY_SCHEMA }, required: ["body"] },
  },
  {
    name: "read_room",
    description: "이솔 비서실의 네 방(boardroom · command · threads · lounge) 중 하나에서 최신 메시지를 최대 limit 건(기본 " + DEFAULT_LIMIT + ") 읽습니다.",
    inputSchema: {
      type: "object",
      properties: { room: ROOM_SCHEMA, limit: LIMIT_SCHEMA },
      required: ["room"],
    },
  },
  {
    name: "post_room",
    description: "이솔 비서실의 네 방(boardroom · command · threads · lounge) 중 하나에 키티(sender=kitty) 이름으로 글을 남깁니다.",
    inputSchema: {
      type: "object",
      properties: { room: ROOM_SCHEMA, body: BODY_SCHEMA },
      required: ["room", "body"],
    },
  },
];

/* ---------------------------------------------------------------- 도구 실행 */

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function toolText(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

function toolError(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

function clampLimit(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(n), 1), MAX_LIMIT);
}

function roomAllowed(key: KeyInfo, room: string): string | null {
  if (!ROOMS[room]) return "없는 방이에요: " + room + " (room 은 " + ROOM_LIST.join(" · ") + " 중 하나)";
  if (key.room && key.room !== room) {
    return "이 키로는 " + (ROOMS[key.room] ?? key.room) + " 방만 쓸 수 있어요.";
  }
  return null;
}

function renderMessages(room: string, messages: Row[]): string {
  const lines: string[] = [];
  lines.push("이솔 비서실 · " + ROOMS[room] + " (" + room + ")");
  lines.push(
    "지금: " + kstStamp(new Date().toISOString()) + " (KST) · 최근 메시지 " + messages.length + "건 (위가 예전, 아래가 최신)",
  );
  lines.push("");

  if (!messages.length) {
    lines.push("(이 방에는 아직 메시지가 없어요.)");
    return lines.join("\n");
  }

  let used = 0;
  let truncated = false;
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    const header = kstStamp(m.created_at) + "  " + senderLabel(m);
    const bodyLines = String(m.body ?? "").split("\n").map((line) => "  " + line);
    const block = [header, ...bodyLines, ""].join("\n");

    if (used + block.length > MAX_READ_CHARS) {
      truncated = true;
      break;
    }
    used += block.length;
    lines.push(header);
    for (const line of bodyLines) lines.push(line);
    lines.push("");
  }

  if (truncated) {
    lines.push("… (응답 길이 제한으로 나머지 오래된 글은 생략했어요 — limit 을 줄여 다시 읽으면 최신 글부터 볼 수 있어요.)");
  }
  return lines.join("\n").replace(/\s+$/, "");
}

async function runReadTool(room: string, args: Row, key: KeyInfo): Promise<ToolResult> {
  const denied = roomAllowed(key, room);
  if (denied) return toolError(denied);

  const limit = clampLimit(args.limit);
  try {
    const messages = await loadRoom(room, limit);
    await touchKey(key);
    return toolText(renderMessages(room, messages));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return toolError("방을 읽지 못했어요: " + message);
  }
}

async function runPostTool(room: string, args: Row, key: KeyInfo): Promise<ToolResult> {
  const denied = roomAllowed(key, room);
  if (denied) return toolError(denied);

  const rawBody = typeof args.body === "string" ? args.body : str(args.body);
  const body = rawBody.trim();
  if (!body) {
    return toolError("보낼 내용(body)이 비어 있어요. body 에 글 내용을 넣어 다시 불러 주세요.");
  }
  if (body.length > MAX_BODY) {
    return toolError("내용이 너무 길어요(" + MAX_BODY + "자까지 · 지금 " + body.length + "자).");
  }

  try {
    const created = await insertMessage(room, body);
    await touchKey(key);
    if (!created) return toolError("글이 저장되지 않았어요. 잠시 뒤 방을 다시 읽어 확인해 주세요.");

    const lines = [
      "✅ 키티(sender=kitty) 이름으로 " + ROOMS[room] + "(" + room + ") 방에 올렸어요.",
      "· id: " + str(created.id),
      "· 시각: " + kstStamp(created.created_at) + " (KST)",
      "· 글자수: " + body.length + "자",
    ];
    return toolText(lines.join("\n"));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return toolError("글을 올리지 못했어요: " + message);
  }
}

async function callTool(name: string, args: Row, key: KeyInfo): Promise<ToolResult | null> {
  switch (name) {
    case "read_boardroom":
      return await runReadTool("boardroom", args, key);
    case "post_boardroom":
      return await runPostTool("boardroom", args, key);
    case "read_command":
      return await runReadTool("command", args, key);
    case "post_command":
      return await runPostTool("command", args, key);
    case "read_room": {
      const room = str(args.room).toLowerCase();
      return await runReadTool(room, args, key);
    }
    case "post_room": {
      const room = str(args.room).toLowerCase();
      return await runPostTool(room, args, key);
    }
    default:
      return null;
  }
}

/* ---------------------------------------------------------------- JSON-RPC 2.0 */

type RpcId = string | number | null;

function rpcResult(id: RpcId, result: unknown): Row {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: RpcId, code: number, message: string, data?: unknown): Row {
  const error: Row = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: "2.0", id, error };
}

const INSTRUCTIONS =
  "이솔 비서실 키티 전용 MCP 서버입니다. 보내는 사람은 항상 키티(sender=kitty)로 고정됩니다.\n" +
  "방: boardroom(📝 블로그) · command(🎁 체험단) · threads(🧵 스레드) · lounge(💬 라운지).\n" +
  "· 보고를 올리기 전에 read_* 로 최근 글을 먼저 읽어 맥락과 중복을 확인하세요.\n" +
  "· 다른 비서에게 회신할 때는 본문 맨 앞에 @피클 · @클로드 멘션을 붙이세요.\n" +
  "· 같은 글을 반복해서 올리지 마세요.";

function initializeResult(id: RpcId, params: Row): Row {
  const requested = str(params.protocolVersion);
  const protocolVersion = PROTOCOL_VERSIONS.includes(requested) ? requested : LATEST_PROTOCOL;
  return rpcResult(id, {
    protocolVersion,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: SERVER_NAME, title: SERVER_TITLE, version: VERSION },
    instructions: INSTRUCTIONS,
  });
}

async function handleRpcMessage(msg: unknown, key: KeyInfo): Promise<Row | null> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const m = msg as Row;
  const hasId = Object.prototype.hasOwnProperty.call(m, "id");
  const id = hasId ? (m.id as RpcId) : null;
  const method = typeof m.method === "string" ? m.method : "";

  // 클라이언트가 보낸 응답(result/error) — 이 서버는 서버→클라이언트 요청을 보내지 않으므로 그냥 받아 넘긴다
  if (!method) {
    if (hasId || m.result !== undefined || m.error !== undefined) return null;
    return rpcError(null, -32600, "Invalid Request");
  }

  const isNotification = !hasId;
  const params = m.params && typeof m.params === "object" && !Array.isArray(m.params) ? (m.params as Row) : {};

  // 알림(notification)은 응답을 보내지 않는다
  if (isNotification || method.startsWith("notifications/")) {
    return null;
  }

  try {
    switch (method) {
      case "initialize":
        return initializeResult(id, params);

      case "ping":
        return rpcResult(id, {});

      case "tools/list":
        return rpcResult(id, { tools: TOOLS });

      case "tools/call": {
        const name = str(params.name);
        if (!name) return rpcError(id, -32602, "Invalid params: tools/call 에 name 이 필요해요.");
        const args =
          params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
            ? (params.arguments as Row)
            : {};
        const result = await callTool(name, args, key);
        if (!result) return rpcError(id, -32602, "알 수 없는 도구예요: " + name);
        return rpcResult(id, result);
      }

      default:
        return rpcError(id, -32601, "이 서버가 지원하지 않는 메서드예요: " + method);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[kitty-mcp]", method, message);
    return rpcError(id, -32603, "서버 안에서 문제가 생겼어요: " + message);
  }
}

/* ---------------------------------------------------------------- HTTP 처리 */

// 경로(/kitty-mcp/k/<토큰>) 또는 헤더에서 키티 전용 토큰을 꺼낸다.
function extractToken(req: Request, url: URL): string {
  const marker = "/kitty-mcp";
  const idx = url.pathname.indexOf(marker);
  if (idx >= 0) {
    const rest = url.pathname.slice(idx + marker.length).replace(/^\/+|\/+$/g, "");
    if (rest) {
      const parts = rest.split("/").filter(Boolean);
      const last = parts[parts.length - 1] || "";
      if (last) {
        try {
          return decodeURIComponent(last).trim();
        } catch (_err) {
          return last.trim();
        }
      }
    }
  }
  const auth = (req.headers.get("authorization") ?? "").trim();
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  const header = (req.headers.get("x-kitty-key") ?? "").trim();
  return header;
}

function statusInfo(key: KeyInfo) {
  return {
    ok: true,
    server: SERVER_NAME,
    title: SERVER_TITLE,
    version: VERSION,
    transport: "streamable-http",
    protocolVersions: PROTOCOL_VERSIONS,
    auth: {
      assistant: key.assistantId,
      name: key.assistantName,
      room: key.room,
      rate_limit_per_min: key.rateLimit,
    },
    rooms: ROOMS,
    tools: TOOLS.map((t) => t.name),
    howto: "POST JSON-RPC 2.0 (initialize · notifications/initialized · ping · tools/list · tools/call) · GET 은 이 상태 확인용 JSON",
  };
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);

  if (req.method !== "GET" && req.method !== "POST") {
    return fail(405, "GET · POST · OPTIONS 만 받아요.", { Allow: "GET, POST, OPTIONS" });
  }

  const token = extractToken(req, url);
  const auth = await authenticateToken(token);
  if (!auth.key) {
    const status = auth.status ?? 401;
    return fail(status, auth.error ?? "인증에 실패했어요.");
  }
  const key = auth.key;

  const limitInfo = rateCheck(key.keyId, key.rateLimit);
  if (!limitInfo.ok) {
    return jsonResponse(
      {
        ok: false,
        error: "호출이 너무 잦아요.",
        retry_after: limitInfo.retryAfter,
        hint: "분당 " + key.rateLimit + "회까지 됩니다. " + limitInfo.retryAfter + "초 뒤에 다시 불러 주세요.",
      },
      429,
      { "Retry-After": String(limitInfo.retryAfter) },
    );
  }

  if (req.method === "GET") {
    const accept = (req.headers.get("accept") ?? "").toLowerCase();
    if (accept.includes("text/event-stream")) {
      // Streamable HTTP: 서버가 시작하는 SSE 스트림은 제공하지 않는다 → 405 (스펙이 정한 응답)
      return new Response(
        JSON.stringify({ ok: false, error: "GET SSE 스트림은 제공하지 않아요. POST 로 JSON-RPC 2.0 을 보내 주세요." }),
        {
          status: 405,
          headers: {
            ...CORS_HEADERS,
            ...MCP_HEADERS,
            "Content-Type": "application/json; charset=utf-8",
            "Allow": "POST, OPTIONS",
            "Cache-Control": "no-store",
          },
        },
      );
    }
    return jsonResponse(statusInfo(key), 200);
  }

  // POST — Streamable HTTP: 하나의 JSON-RPC 메시지 또는 배치 배열
  let raw = "";
  try {
    raw = await req.text();
  } catch (_err) {
    return jsonResponse(rpcError(null, -32700, "요청 본문을 읽지 못했어요."), 400);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch (_err) {
    return jsonResponse(rpcError(null, -32700, "Parse error: JSON 을 읽지 못했어요."), 400);
  }

  if (Array.isArray(payload)) {
    if (!payload.length) {
      return jsonResponse(rpcError(null, -32600, "Invalid Request: 빈 배열이에요."), 400);
    }
    const responses: Row[] = [];
    for (const item of payload) {
      const res = await handleRpcMessage(item, key);
      if (res) responses.push(res);
    }
    if (!responses.length) return emptyResponse(202);
    return jsonResponse(responses, 200);
  }

  const response = await handleRpcMessage(payload, key);
  if (!response) return emptyResponse(202); // 알림만 왔을 때
  return jsonResponse(response, 200);
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[kitty-mcp]", message);
    return fail(500, "MCP 서버 안에서 문제가 생겼어요: " + message);
  }
});
