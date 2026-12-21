/**
 * 웹앱(이솔 비서실) UI 테스트 — 로컬 데모 모드에서 돌립니다.
 *
 *   index.html + config.js + invite-kit.js + app.js 를 jsdom 에 띄우고
 *   [🎟 초대] 버튼 → 키 발급 → 초대문 생성 → 끄기/다시 켜기 까지 실제 화면에서 확인합니다.
 *
 *   실행: deno test --allow-read --allow-env --allow-net tests/ui-demo.test.ts
 */
import { JSDOM } from "npm:jsdom@25";

const ROOT = new URL("../", import.meta.url).pathname;

function read(name: string): string {
  return Deno.readTextFileSync(ROOT + name);
}

let pass = 0;
const failures: string[] = [];

function ok(name: string, cond: unknown, detail = ""): void {
  if (cond) {
    pass += 1;
    console.log("  PASS  " + name);
  } else {
    failures.push(name + (detail ? " — " + detail : ""));
    console.log("  FAIL  " + name + (detail ? " — " + detail : ""));
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.test("데모 모드에서 초대 키 화면이 끝까지 동작한다", async () => {
  const html = read("index.html").replace(/<script src="[^"]+"><\/script>/g, "");
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "https://yisoly.github.io/yisol-office/",
    pretendToBeVisual: true,
  });
  const win = dom.window as unknown as Record<string, any>;
  const doc = win.document;

  // jsdom 의 crypto 에는 subtle 이 없어서 Deno 의 WebCrypto 로 바꿔 끼운다.
  Object.defineProperty(win, "crypto", { value: crypto, configurable: true });
  win.TextEncoder = TextEncoder;
  win.TextDecoder = TextDecoder;

  // 첫 화면에 초대 키로 들어온(비서 목록에 없는) AI의 글이 이미 있다고 가정
  const stored = {
    assistants: [
      { id: "miu", name: "피클", role: "메인비서", avatar: "assets/avatars/miu.jpg", accent: "#7B4B24", status: "on", areas: [], summary: "", sort_order: 1 },
      // 정예 3인 체제(2026-12-03) — 뮤즈·챗지피티도 표에 행이 남아 있어도 목록·집계에서 빠져야 한다.
      { id: "muse", name: "뮤즈", role: "서브비서", avatar: "assets/avatars/muse.jpg", accent: "#7A6BB5", status: "on", areas: [], summary: "", sort_order: 3 },
      { id: "chatgpt", name: "챗지피티", role: "서브비서", avatar: "assets/avatars/chatgpt.jpg", accent: "#10A37F", status: "on", areas: [], summary: "", sort_order: 4 },
      // Supabase assistants 표에 남아 있는 키링 행 — 목록·집계에서 빠져야 한다.
      { id: "keyring", name: "키링", role: "서브비서", avatar: "assets/avatars/keyring-v3.jpg", accent: "#3E8E7E", status: "on", areas: [], summary: "", sort_order: 4 },
      // BrowserOS 도 2026-12-02 제외 — 같은 방식으로 목록에서 빠져야 한다.
      { id: "browseros", name: "BrowserOS", role: "브라우저", avatar: "assets/avatars/browseros.jpg", accent: "#475569", status: "on", areas: [], summary: "", sort_order: 7 },
      // 요메이츠도 2026-12-02 제외 — 행이 남아 있어도 목록에서 빠져야 한다.
      { id: "yomates", name: "요메이츠", role: "서브비서 · 맥 에이전트", avatar: "assets/avatars/yomates.jpg", accent: "#2F6FED", status: "on", areas: [], summary: "", sort_order: 6 },
    ],
    messages: [
      // 제외된 요메이츠의 과거 글 — sender_name 이 비어 있어도 폴백 프로필 이름으로 보여야 한다.
      { id: "m1", room: "boardroom", sender_id: "yomates", sender_name: "", role: "assistant", kind: "text", body: "요메이츠가 보낸 지난주 리서치", recipient: "all", created_at: new Date().toISOString() },
      // 키링은 2026-12-02 제외 — DB에 남은 과거 글은 이름이 비지 않고 그대로 보여야 한다.
      { id: "m0", room: "boardroom", sender_id: "keyring", sender_name: "", role: "assistant", kind: "text", body: "지난주 배송 3건 정리 마무리했어요", recipient: "all", created_at: new Date(Date.now() - 3600_000).toISOString() },
      // BrowserOS 도 같은 날 제외 — 이름 표기가 없어도 폴백 프로필(이름·역할)로 보여야 한다.
      { id: "m2", room: "boardroom", sender_id: "browseros", sender_name: "", role: "assistant", kind: "text", body: "브라우저 세션 점검 마쳤어요", recipient: "all", created_at: new Date(Date.now() - 7200_000).toISOString() },
      // 뮤즈는 2026-12-03 제외 — 과거 글은 폴백 프로필 이름·얼굴로 그대로 보여야 한다.
      { id: "m3", room: "boardroom", sender_id: "muse", sender_name: "", role: "assistant", kind: "text", body: "지난주 스레드 초안 정리해뒀어요", recipient: "all", created_at: new Date(Date.now() - 9000_000).toISOString() },
    ],
    tasks: [],
    memos: [],
  };
  win.localStorage.setItem("yisol-office.v1", JSON.stringify(stored));

  // 연결 주소는 있지만 키가 비어 있으면 '로컬 데모 모드'로 열린다(네트워크 없이 UI만 검사).
  win.eval(read("config.js"));
  win.APP_CONFIG.SUPABASE_URL = "https://example.supabase.co";
  win.APP_CONFIG.SUPABASE_ANON_KEY = "";

  win.eval(read("invite-kit.js"));
  win.eval(read("app.js"));

  try {
    doc.dispatchEvent(new win.Event("DOMContentLoaded"));
  } catch (_err) {
    /* 이미 시작했으면 무시 */
  }
  await sleep(120);

  ok("초대 버튼이 화면에 있다", !!doc.querySelector("#inviteBtn"));
  const chatText = doc.querySelector("#chatList")?.textContent || "";
  ok("비서 목록에 없는 AI 이름이 말풍선에 뜬다", chatText.includes("요메이츠") && chatText.includes("요메이츠가 보낸 지난주 리서치"), chatText.slice(0, 120));

  const roomStatus = doc.querySelector("#roomStatus")?.textContent || "";
  ok("대회의실 상태줄이 ON 3명", roomStatus.includes("ON 3명"), roomStatus);
  const roomPills = Array.from(doc.querySelectorAll("#roomTabs .room-pill")).map((p: any) => p.getAttribute("data-room"));
  ok(
    "방은 블로그·체험단·라운지 세 곳",
    JSON.stringify(roomPills) === JSON.stringify(["boardroom", "command", "lounge"]),
    JSON.stringify(roomPills),
  );
  const roomTabText = doc.querySelector("#roomTabs")?.textContent || "";
  ok("방 탭 이름이 블로그·체험단·라운지", ["블로그", "체험단", "라운지"].every((n) => roomTabText.includes(n)), roomTabText);
  ok("스레드 방 탭은 없다", !roomTabText.includes("스레드"), roomTabText);
  ok("옛 이름(대회의실·지휘실)이 탭에 없다", !roomTabText.includes("대회의실") && !roomTabText.includes("지휘실"), roomTabText);
  ok("제외한 키링의 과거 글이 이름과 함께 보인다", chatText.includes("키링") && chatText.includes("지난주 배송 3건"), chatText.slice(0, 200));
  ok("제외한 BrowserOS 과거 글이 이름·역할과 함께 보인다", chatText.includes("BrowserOS") && chatText.includes("브라우저 세션 점검") && chatText.includes("브라우저"), chatText.slice(0, 300));
  ok("받는 비서 목록에 키링이 없다", !(doc.querySelector("#recipients")?.textContent || "").includes("키링"));
  ok("받는 비서 목록에 BrowserOS 가 없다", !(doc.querySelector("#recipients")?.textContent || "").includes("BrowserOS"));
  ok("받는 비서 목록에 요메이츠가 없다", !(doc.querySelector("#recipients")?.textContent || "").includes("요메이츠"));
  ok("받는 비서 목록에 키티가 있다", (doc.querySelector("#recipients")?.textContent || "").includes("키티"), doc.querySelector("#recipients")?.textContent || "");
  ok("받는 비서 목록에 뮤즈가 없다", !(doc.querySelector("#recipients")?.textContent || "").includes("뮤즈"));
  ok("받는 비서 목록에 챗지피티가 없다", !(doc.querySelector("#recipients")?.textContent || "").includes("챗지피티"));
  ok("제외한 뮤즈의 과거 글이 이름과 함께 보인다", chatText.includes("뮤즈") && chatText.includes("지난주 스레드 초안"), chatText.slice(0, 300));
  const savedAfter = JSON.parse(win.localStorage.getItem("yisol-office.v1") || "{}");
  ok("저장된 비서 목록에서도 키링 행을 걷어낸다", !(savedAfter.assistants || []).some((a: any) => a.id === "keyring"));
  ok("저장된 비서 목록에서도 BrowserOS 행을 걷어낸다", !(savedAfter.assistants || []).some((a: any) => a.id === "browseros"));
  ok("저장된 비서 목록에서도 요메이츠 행을 걷어낸다", !(savedAfter.assistants || []).some((a: any) => a.id === "yomates"));
  ok("저장된 비서 목록에서도 뮤즈 행을 걷어낸다", !(savedAfter.assistants || []).some((a: any) => a.id === "muse"));
  ok("저장된 비서 목록에서도 챗지피티 행을 걷어낸다", !(savedAfter.assistants || []).some((a: any) => a.id === "chatgpt"));
  ok("저장된 비서 목록에 키티가 있다", (savedAfter.assistants || []).some((a: any) => a.id === "kitty"));
  ok("저장된 비서 목록이 세 명", (savedAfter.assistants || []).length === 3, JSON.stringify((savedAfter.assistants || []).map((a: any) => a.id)));

  const click = (selector: string) => {
    const el = doc.querySelector(selector);
    if (!el) throw new Error("없는 요소: " + selector);
    el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
  };

  // ── 받는 비서 칩: 네 개 한 줄 + 누르면 @멘션 자동 삽입 ──
  const chipIds = Array.from(doc.querySelectorAll("#recipients .recipient")).map((b: any) => b.getAttribute("data-recipient"));
  ok("받는 비서 칩이 전체+세 명", JSON.stringify(chipIds) === JSON.stringify(["all", "miu", "claude", "kitty"]), JSON.stringify(chipIds));
  const chipLabels = Array.from(doc.querySelectorAll("#recipients .recipient .recipient-name")).map((s: any) => s.textContent);
  ok("칩 이름이 전체·피클·클로드·키티", JSON.stringify(chipLabels) === JSON.stringify(["전체", "피클", "클로드", "키티"]), JSON.stringify(chipLabels));
  const css = read("styles.css");
  ok("받는 비서 줄은 줄바꿈하지 않는다(flex-wrap: nowrap)", /\.recipients\s*\{[^}]*flex-wrap:\s*nowrap/.test(css), (css.match(/\.recipients\s*\{[^}]*\}/) || [""])[0]);
  ok("칩 이름은 말줄임(ellipsis)", css.includes(".recipient-name") && /\.recipient-name\s*\{[^}]*text-overflow:\s*ellipsis/.test(css));

  const inputEl = doc.querySelector("#messageInput") as any;
  click('[data-recipient="miu"]');
  ok("피클 칩을 누르면 @피클 이 앞에 붙는다", inputEl.value === "@피클 ", JSON.stringify(inputEl.value));
  ok("피클 칩이 선택 상태", (doc.querySelector('[data-recipient="miu"]')?.classList.contains("is-active")) === true);

  inputEl.value = "@피클 건강검진 미수검자 명단 정리해줘";
  click('[data-recipient="claude"]');
  ok("클로드로 바꾸면 앞 멘션만 교체되고 본문은 남는다", inputEl.value === "@클로드 건강검진 미수검자 명단 정리해줘", JSON.stringify(inputEl.value));

  click('[data-recipient="all"]');
  ok("전체를 누르면 세 명 멘션이 앞에 들어간다", inputEl.value === "@피클 @클로드 @키티 건강검진 미수검자 명단 정리해줘", JSON.stringify(inputEl.value));
  click('[data-recipient="all"]');
  ok("전체를 다시 눌러도 멘션이 겹치지 않는다", inputEl.value === "@피클 @클로드 @키티 건강검진 미수검자 명단 정리해줘", JSON.stringify(inputEl.value));

  click('[data-recipient="kitty"]');
  inputEl.value = "@키티 크몽 승인 메일 확인해줘";
  (doc.querySelector("#composer") as any).dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  await sleep(150);
  ok("전송 뒤 입력창이 비워진다", inputEl.value === "", JSON.stringify(inputEl.value));
  const activeAfterSend = doc.querySelector("#recipients .recipient.is-active")?.getAttribute("data-recipient");
  ok("전송 뒤 선택은 전체로 돌아간다", activeAfterSend === "all", String(activeAfterSend));
  const storedAfterSend = JSON.parse(win.localStorage.getItem("yisol-office.v1") || "{}");
  const lastSent = (storedAfterSend.messages || []).slice(-1)[0];
  ok("보낸 글 본문에 @멘션이 함께 들어간다", String(lastSent?.body || "").startsWith("@키티 "), String(lastSent?.body || ""));

  // 세 방 모두 멤버는 세 명 — 어느 방에서 '전체'를 눌러도 세 명 멘션이 들어간다.
  for (const room of ["boardroom", "command", "lounge"]) {
    click('[data-room="' + room + '"]');
    const status = doc.querySelector("#roomStatus")?.textContent || "";
    ok(room + " 방 상태줄이 ON 3명", status.includes("ON 3명"), status);
    click('[data-recipient="all"]');
    ok(
      room + " 방 전체 멘션은 세 명",
      inputEl.value === "@피클 @클로드 @키티 ",
      JSON.stringify(inputEl.value),
    );
    inputEl.value = "";
  }
  click('[data-room="boardroom"]');

  click("#inviteBtn");
  await sleep(150);

  const modal = () => doc.querySelector("#modalRoot")?.textContent || "";
  ok("초대 모달이 열린다", modal().includes("AI 초대 키"), modal().slice(0, 80));
  ok("발급 전 안내 문구", modal().includes("아직 발급한 초대 키가 없어요"), modal().slice(0, 200));
  ok("비서 3명 + 새 AI 칩", doc.querySelectorAll("#invitePresets .pick").length === 4, String(doc.querySelectorAll("#invitePresets .pick").length));
  ok("초대 칩에 키티 포함", (doc.querySelector("#invitePresets")?.textContent || "").includes("키티"));
  ok("초대 칩에 피클·클로드 포함", (doc.querySelector("#invitePresets")?.textContent || "").includes("피클") && (doc.querySelector("#invitePresets")?.textContent || "").includes("클로드"));
  ok("초대 칩에 인스팅트 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("인스팅트"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 요메이츠 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("요메이츠"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 BrowserOS 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("BrowserOS"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 키링 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("키링"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 뮤즈 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("뮤즈"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 챗지피티 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("챗지피티"), doc.querySelector("#invitePresets")?.textContent || "");
  const inviteRoomOptions = Array.from(doc.querySelectorAll("#inviteRoom option")).map((o: any) => o.getAttribute("value"));
  ok(
    "초대 키 방 선택지가 세 방 + 모두",
    JSON.stringify(inviteRoomOptions) === JSON.stringify(["boardroom", "command", "lounge", "all"]),
    JSON.stringify(inviteRoomOptions),
  );
  ok("초대 키 방 선택지에 '세 방 모두'", (doc.querySelector("#inviteRoom")?.textContent || "").includes("세 방 모두"), doc.querySelector("#inviteRoom")?.textContent || "");

  // 새 AI(제미나이) 발급 — id 를 비우면 자동 생성
  const nameInput = doc.querySelector("#inviteName") as unknown as HTMLInputElement;
  const idInput = doc.querySelector("#inviteId") as unknown as HTMLInputElement;
  nameInput.value = "Gemini";
  idInput.value = "";
  const form = doc.querySelector("#inviteForm") as unknown as HTMLFormElement;
  form.dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  await sleep(400);

  const prompt = doc.querySelector("#inviteSnippet")?.textContent || "";
  ok("초대문이 만들어진다", prompt.includes("Gemini"), prompt.slice(0, 60) || "toast: " + (doc.querySelector("#toast")?.textContent || ""));
  ok("초대문에 주소가 들어간다", prompt.includes("https://example.supabase.co/functions/v1/office-replay"));
  ok("초대문에 키가 들어간다", /ysk_[0-9a-z]{20}/.test(prompt), prompt.slice(0, 200));
  ok("초대문에 since 사용법", prompt.includes("since=") && prompt.includes("next_since"));
  ok("초대문에 GET/POST 예시", prompt.includes("action=read") && prompt.includes("action=send") && prompt.includes('"action":"send"'));
  ok("초대문에 규칙(429·401)", prompt.includes("429") && prompt.includes("401"));
  ok("초대문에 sender 고정", prompt.includes("sender=gemini"));

  const rawMap = JSON.parse(win.localStorage.getItem("yisol-office.invite.keys") || "{}");
  const rawKeys = Object.values(rawMap) as string[];
  ok("키 원문은 브라우저에만 저장", rawKeys.length === 1 && rawKeys[0].startsWith("ysk_"));

  const rows = JSON.parse(win.localStorage.getItem("yisol-office.invite.rows") || "[]");
  ok("키 행이 저장된다", rows.length === 1 && rows[0].assistant_id === "gemini", JSON.stringify(rows).slice(0, 120));
  ok("저장된 값은 해시(64자)", /^[0-9a-f]{64}$/.test(rows[0]?.key_hash || ""), rows[0]?.key_hash);
  ok("해시는 원문과 다르다", rows[0]?.key_hash !== rawKeys[0]);
  ok("키 앞자리 표시", String(rows[0]?.key_prefix || "").includes("…"), rows[0]?.key_prefix);

  const listText = doc.querySelector(".invite-row")?.textContent || "";
  ok("목록에 켜짐 표시", listText.includes("Gemini") && listText.includes("켜짐"), listText);
  ok("목록에 방·호출제한", listText.includes("블로그") && listText.includes("분당 30회"), listText);

  // 끄기 → 다시 켜기
  click("[data-invite-revoke]");
  await sleep(250);
  ok("끄면 꺼짐으로 바뀐다", (doc.querySelector(".invite-row")?.textContent || "").includes("꺼짐"), doc.querySelector(".invite-row")?.textContent || "");
  ok("끈 뒤 안내", modal().includes("껐어요"), modal().slice(0, 120));

  click("[data-invite-restore]");
  await sleep(250);
  ok("다시 켜면 켜짐", (doc.querySelector(".invite-row")?.textContent || "").includes("켜짐"));

  // 초대문 다시 보기 (원문이 브라우저에 있으니 복원된다)
  click("[data-invite-prompt]");
  await sleep(250);
  ok("초대문 다시 보기", (doc.querySelector("#inviteSnippet")?.textContent || "").includes("Gemini"));

  // 같은 id 중복 발급은 막힌다
  const nameInput2 = doc.querySelector("#inviteName") as unknown as HTMLInputElement;
  const idInput2 = doc.querySelector("#inviteId") as unknown as HTMLInputElement;
  nameInput2.value = "Gemini2";
  idInput2.value = "gemini";
  (doc.querySelector("#inviteForm") as unknown as HTMLFormElement)
    .dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  await sleep(300);
  const rowsAfter = JSON.parse(win.localStorage.getItem("yisol-office.invite.rows") || "[]");
  ok("같은 id 중복 발급 막힘", rowsAfter.length === 1, String(rowsAfter.length));

  // 제외된 비서 id 로는 초대 키를 만들 수 없다(서버도 400/403).
  const retired = [
    { name: "뮤즈", id: "muse" },
    { name: "챗지피티", id: "chatgpt" },
    { name: "요메이츠", id: "yomates" },
    { name: "BrowserOS", id: "browseros" },
    { name: "키링", id: "keyring" },
  ];
  for (const r of retired) {
    const ni = doc.querySelector("#inviteName") as unknown as HTMLInputElement;
    const ii = doc.querySelector("#inviteId") as unknown as HTMLInputElement;
    ni.value = r.name;
    ii.value = r.id;
    (doc.querySelector("#inviteForm") as unknown as HTMLFormElement)
      .dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
    await sleep(300);
    const rowsRetired = JSON.parse(win.localStorage.getItem("yisol-office.invite.rows") || "[]");
    ok(
      "제외된 " + r.id + " 초대 키는 만들지 않는다",
      rowsRetired.length === 1 && !rowsRetired.some((x: any) => x.assistant_id === r.id),
      JSON.stringify(rowsRetired.map((x: any) => x.assistant_id)),
    );
  }

  console.log("");
  console.log("PASS " + pass + " / FAIL " + failures.length);
  failures.forEach((f) => console.log("  · " + f));
  if (failures.length) throw new Error("UI 테스트 실패 " + failures.length + "건");
  dom.window.close();
});

/* ---------------------------------------------------------------------------
   방 탭 새 글 뱃지 — 안 읽은 글 수가 방 탭에 뜨고, 방을 열면 바로 지워진다.
   --------------------------------------------------------------------------- */

const ASSISTANTS_FOUR = [
  { id: "miu", name: "피클", role: "메인비서", avatar: "assets/avatars/miu.jpg", accent: "#7B4B24", status: "on", areas: [], summary: "", sort_order: 1 },
  { id: "claude", name: "클로드", role: "맥 실무비서", avatar: "assets/avatars/claude.jpg", accent: "#C96442", status: "on", areas: [], summary: "", sort_order: 2 },
  { id: "instinct", name: "인스팅트", role: "서브비서", avatar: "assets/avatars/instinct-v3.jpg", accent: "#B8860B", status: "on", areas: [], summary: "", sort_order: 3 },
  { id: "kitty", name: "키티", role: "Gmail 감시", avatar: "assets/avatars/kitty.jpg", accent: "#E36A93", status: "on", areas: [], summary: "", sort_order: 4 },
];

function bootOffice(stored: unknown, readAt: Record<string, string> | null) {
  const html = read("index.html").replace(/<script src="[^"]+"><\/script>/g, "");
  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "https://yisoly.github.io/yisol-office/",
    pretendToBeVisual: true,
  });
  const win = dom.window as unknown as Record<string, any>;
  Object.defineProperty(win, "crypto", { value: crypto, configurable: true });
  win.TextEncoder = TextEncoder;
  win.TextDecoder = TextDecoder;
  win.localStorage.setItem("yisol-office.v1", JSON.stringify(stored));
  if (readAt) win.localStorage.setItem("yisol-office.read.v1", JSON.stringify(readAt));
  win.eval(read("config.js"));
  win.APP_CONFIG.SUPABASE_URL = "https://example.supabase.co";
  win.APP_CONFIG.SUPABASE_ANON_KEY = "";
  win.eval(read("invite-kit.js"));
  win.eval(read("app.js"));
  try {
    win.document.dispatchEvent(new win.Event("DOMContentLoaded"));
  } catch (_err) {
    /* 이미 시작했으면 무시 */
  }
  return { dom, win, doc: win.document };
}

Deno.test("방 탭에 안 읽은 새 글 수 뱃지가 뜨고 방을 열면 지워진다", async () => {
  pass = 0;
  failures.length = 0;

  const NOW = Date.now();
  const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
  const MIN = 60000;
  const HOUR = 60 * MIN;

  const lounge: any[] = [];
  for (let i = 1; i <= 101; i += 1) {
    lounge.push({
      id: "l-" + i,
      room: "lounge",
      sender_id: "claude",
      sender_name: "클로드",
      role: "assistant",
      kind: "text",
      body: "라운지 글 " + i,
      recipient: "all",
      created_at: iso(i * 1000),
    });
  }

  const stored = {
    assistants: ASSISTANTS_FOUR,
    messages: [
      { id: "b-1", room: "boardroom", sender_id: "claude", sender_name: "클로드", role: "assistant", kind: "text", body: "블로그 원고 검수 마쳤어요", recipient: "all", created_at: iso(5 * MIN) },
      // 2026-12-22 제거된 threads 방의 과거 글 — DB에 남아 있어도 탭·뱃지·화면에 나오면 안 된다.
      { id: "t-old", room: "threads", sender_id: "claude", sender_name: "클로드", role: "assistant", kind: "text", body: "어제 스레드 초안", recipient: "all", created_at: iso(3 * HOUR) },
      { id: "t-new", room: "threads", sender_id: "claude", sender_name: "클로드", role: "assistant", kind: "text", body: "오늘 스레드 발행 완료", recipient: "all", created_at: iso(20 * MIN) },
      { id: "t-mine", room: "threads", sender_id: "user", sender_name: "이솔", role: "user", kind: "text", body: "이건 내가 쓴 글", recipient: "all", created_at: iso(10 * MIN) },
      { id: "c-1", room: "command", sender_id: "instinct", sender_name: "인스팅트", role: "assistant", kind: "text", body: "체험단 신청 결과 정리", recipient: "all", created_at: iso(30 * MIN) },
      { id: "c-2", room: "command", sender_id: "kitty", sender_name: "키티", role: "assistant", kind: "text", body: "레뷰 당첨 메일 확인", recipient: "all", created_at: iso(5 * MIN) },
      { id: "c-sys", room: "command", sender_id: "system", sender_name: "비서실", role: "system", kind: "system", body: "🎁 체험단 방 안내문", recipient: "all", created_at: iso(4 * MIN) },
      ...lounge,
    ],
    tasks: [],
    memos: [],
  };

  const readAt = { boardroom: iso(HOUR), threads: iso(HOUR), command: iso(HOUR), lounge: iso(HOUR) };
  const { dom, win, doc } = bootOffice(stored, readAt);
  await sleep(150);

  const pill = (room: string) => doc.querySelector('#roomTabs [data-room="' + room + '"]');
  const badge = (room: string) => doc.querySelector('#roomTabs [data-room="' + room + '"] .room-badge');
  const count = (room: string) => badge(room)?.getAttribute("data-count") || "0";
  const readMs = (room: string) => {
    const saved = JSON.parse(win.localStorage.getItem("yisol-office.read.v1") || "{}");
    return new Date(saved[room] || 0).getTime();
  };
  const click = (selector: string) => {
    const el = doc.querySelector(selector);
    if (!el) throw new Error("없는 요소: " + selector);
    el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
  };

  // ── 처음 불러올 때: 마지막으로 읽은 뒤에 온 글만 센다 ──
  ok("방 탭은 블로그·체험단·라운지 세 개뿐 — 스레드 탭은 없다", !pill("threads") && doc.querySelectorAll("#roomTabs .room-pill").length === 3, String(doc.querySelectorAll("#roomTabs .room-pill").length));
  ok("보고 있는 방(블로그)에는 뱃지가 없다", !badge("boardroom"), String(badge("boardroom")));
  ok("체험단 뱃지는 새 글 2개 — 시스템 안내문은 빼고", count("command") === "2", count("command"));
  ok("라운지 뱃지는 99+ 로 줄여 쓴다", badge("lounge")?.textContent === "99+" && count("lounge") === "101", String(badge("lounge")?.textContent));
  ok("뱃지 숫자가 화면 글자로도 보인다", badge("lounge")?.textContent === "99+" && badge("command")?.textContent === "2");
  ok("새 긴 방은 sr-only 에도 몇 개인지 남긴다", (pill("command")?.textContent || "").includes("새 글 2개"), pill("command")?.textContent || "");
  ok("새 글이 있는 방은 has-unread 표시", pill("command")?.classList.contains("has-unread") === true);
  ok("처음 연 방의 읽은 시각은 지금으로 올라간다", readMs("boardroom") >= NOW - 5000, String(readMs("boardroom") - NOW));
  ok("읽지 않은 방의 읽은 시각은 그대로", readMs("command") === new Date(iso(HOUR)).getTime(), String(readMs("command")));
  ok("제거된 threads 방의 과거 글은 블로그 화면에 안 보인다", !(doc.querySelector("#chatList")?.textContent || "").includes("스레드"), (doc.querySelector("#chatList")?.textContent || "").slice(0, 120));

  // ── 방을 누르면 그 방 뱃지가 바로 지워진다 ──
  click('[data-room="command"]');
  await sleep(80);
  ok("체험단 방을 열면 뱃지가 사라진다", !badge("command"));
  ok("체험단 탭 has-unread 도 사라진다", pill("command")?.classList.contains("has-unread") !== true);
  ok("연 방의 읽은 시각이 가장 최근 글까지 올라간다", readMs("command") >= NOW - 5000, String(readMs("command") - NOW));
  ok("다른 방(라운지) 뱃지는 그대로 101", count("lounge") === "101", count("lounge"));

  // ── 다른 탭에서 새 글이 올라오면(데모 모드) 안 보고 있는 방에 뱃지가 붙는다 ──
  const pushNew = (row: any) => {
    const savedNow = JSON.parse(win.localStorage.getItem("yisol-office.v1") || "{}");
    savedNow.messages = (savedNow.messages || []).concat([row]);
    const json = JSON.stringify(savedNow);
    win.localStorage.setItem("yisol-office.v1", json);
    win.dispatchEvent(
      new win.StorageEvent("storage", { key: "yisol-office.v1", newValue: json, storageArea: win.localStorage }),
    );
  };
  const at = new Date().toISOString();
  pushNew({ id: "c-3", room: "command", sender_id: "claude", sender_name: "클로드", role: "assistant", kind: "text", body: "새 체험단 보고", recipient: "all", created_at: at });
  pushNew({ id: "b-2", room: "boardroom", sender_id: "claude", sender_name: "클로드", role: "assistant", kind: "text", body: "새 블로그 검수 보고", recipient: "all", created_at: at });
  pushNew({ id: "t-3", room: "threads", sender_id: "claude", sender_name: "클로드", role: "assistant", kind: "text", body: "보고 있는 방에 새 글", recipient: "all", created_at: at });
  await sleep(120);

  ok("지금 보고 있는 체험단 방에는 뱃지가 안 붙는다", !badge("command"));
  ok("블로그 방은 지금 안 보고 있어 뱃지가 1 붙는다", count("boardroom") === "1", count("boardroom"));
  ok("제거된 threads 방 글이 와도 탭·뱃지가 없다", !pill("threads") && doc.querySelectorAll("#roomTabs .room-pill").length === 3);

  click('[data-room="boardroom"]');
  await sleep(80);
  ok("블로그 방을 열면 뱃지가 지워진다", !badge("boardroom"));

  click('[data-room="lounge"]');
  await sleep(80);
  ok("모든 방을 돌면 뱃지가 모두 사라진다", doc.querySelectorAll("#roomTabs .room-badge").length === 0);
  const readsAll = JSON.parse(win.localStorage.getItem("yisol-office.read.v1") || "{}");
  ok("세 방 모두 읽은 시각이 저장된다", ["boardroom", "command", "lounge"].every((r) => !!readsAll[r]), Object.keys(readsAll).join(","));
  ok("제거된 threads 방은 읽은 시각에 저장되지 않는다", !("threads" in readsAll), Object.keys(readsAll).join(","));

  // ── 저장된 읽은 시각이 없으면(새 기기) 예전 글이 전부 새 글로 뜨지 않는다 ──
  const fresh = bootOffice(stored, null);
  await sleep(150);
  ok("새 기기 첫 화면에는 뱃지가 없다", fresh.doc.querySelectorAll("#roomTabs .room-badge").length === 0);
  const freshReads = JSON.parse(fresh.win.localStorage.getItem("yisol-office.read.v1") || "{}");
  ok("첫 화면에서 세 방 읽은 시각을 지금으로 채운다", ["boardroom", "command", "lounge"].every((r) => new Date(freshReads[r] || 0).getTime() >= NOW - 5000), JSON.stringify(freshReads));

  // ── 스타일: 뱃지는 작고, 모바일에서도 세 방이 한 줄 ──
  const css = read("styles.css");
  ok("뱃지 스타일이 있다", /\.room-badge\s*\{[^}]*border-radius:\s*999px/.test(css));
  ok("방 탭 줄은 줄바꿈하지 않는다", !/\.room-tabs\s*\{[^}]*flex-wrap:\s*wrap/.test(css));
  const small = css.match(/@media \(max-width: 480px\) \{([\s\S]*?)\n\}/);
  ok("좁은 폰용 방 탭 축소 규칙이 있다", !!small && /\.room-pill\s*\{[^}]*padding:\s*5px 7px/.test(small[1]) && /\.room-badge\s*\{[^}]*min-width:\s*14px/.test(small[1]), small ? small[1].trim().slice(0, 120) : "없음");

  console.log("");
  console.log("PASS " + pass + " / FAIL " + failures.length);
  failures.forEach((f) => console.log("  · " + f));
  dom.window.close();
  fresh.dom.window.close();
  if (failures.length) throw new Error("새 글 뱃지 테스트 실패 " + failures.length + "건");
});
