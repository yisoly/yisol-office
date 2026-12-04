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
  ok("대회의실 상태줄이 ON 4명", roomStatus.includes("ON 4명"), roomStatus);
  const roomPills = Array.from(doc.querySelectorAll("#roomTabs .room-pill")).map((p) => p.getAttribute("data-room"));
  ok(
    "방은 블로그·스레드·체험단·라운지 네 곳",
    JSON.stringify(roomPills) === JSON.stringify(["boardroom", "threads", "command", "lounge"]),
    JSON.stringify(roomPills),
  );
  const roomTabText = doc.querySelector("#roomTabs")?.textContent || "";
  ok("방 탭 이름이 블로그·스레드·체험단·라운지", ["블로그", "스레드", "체험단", "라운지"].every((n) => roomTabText.includes(n)), roomTabText);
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
  ok("저장된 비서 목록이 네 명", (savedAfter.assistants || []).length === 4, JSON.stringify((savedAfter.assistants || []).map((a: any) => a.id)));

  const click = (selector: string) => {
    const el = doc.querySelector(selector);
    if (!el) throw new Error("없는 요소: " + selector);
    el.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true }));
  };

  // ── 받는 비서 칩: 다섯 개 한 줄 + 누르면 @멘션 자동 삽입 ──
  const chipIds = Array.from(doc.querySelectorAll("#recipients .recipient")).map((b) => b.getAttribute("data-recipient"));
  ok("받는 비서 칩이 전체+네 명", JSON.stringify(chipIds) === JSON.stringify(["all", "miu", "claude", "instinct", "kitty"]), JSON.stringify(chipIds));
  const chipLabels = Array.from(doc.querySelectorAll("#recipients .recipient .recipient-name")).map((s) => s.textContent);
  ok("칩 이름이 전체·피클·클로드·인스팅트·키티", JSON.stringify(chipLabels) === JSON.stringify(["전체", "피클", "클로드", "인스팅트", "키티"]), JSON.stringify(chipLabels));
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
  ok("전체를 누르면 네 명 멘션이 앞에 들어간다", inputEl.value === "@피클 @클로드 @인스팅트 @키티 건강검진 미수검자 명단 정리해줘", JSON.stringify(inputEl.value));
  click('[data-recipient="all"]');
  ok("전체를 다시 눌러도 멘션이 겹치지 않는다", inputEl.value === "@피클 @클로드 @인스팅트 @키티 건강검진 미수검자 명단 정리해줘", JSON.stringify(inputEl.value));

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

  // 네 방 모두 멤버는 네 명 — 어느 방에서 '전체'를 눌러도 네 명 멘션이 들어간다.
  for (const room of ["boardroom", "threads", "command", "lounge"]) {
    click('[data-room="' + room + '"]');
    const status = doc.querySelector("#roomStatus")?.textContent || "";
    ok(room + " 방 상태줄이 ON 4명", status.includes("ON 4명"), status);
    click('[data-recipient="all"]');
    ok(
      room + " 방 전체 멘션은 네 명",
      inputEl.value === "@피클 @클로드 @인스팅트 @키티 ",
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
  ok("비서 4명 + 새 AI 칩", doc.querySelectorAll("#invitePresets .pick").length === 5, String(doc.querySelectorAll("#invitePresets .pick").length));
  ok("초대 칩에 키티 포함", (doc.querySelector("#invitePresets")?.textContent || "").includes("키티"));
  ok("초대 칩에 피클·인스팅트 포함", (doc.querySelector("#invitePresets")?.textContent || "").includes("피클") && (doc.querySelector("#invitePresets")?.textContent || "").includes("인스팅트"));
  ok("초대 칩에 요메이츠 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("요메이츠"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 BrowserOS 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("BrowserOS"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 키링 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("키링"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 뮤즈 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("뮤즈"), doc.querySelector("#invitePresets")?.textContent || "");
  ok("초대 칩에 챗지피티 없음", !(doc.querySelector("#invitePresets")?.textContent || "").includes("챗지피티"), doc.querySelector("#invitePresets")?.textContent || "");
  const inviteRoomOptions = Array.from(doc.querySelectorAll("#inviteRoom option")).map((o) => o.getAttribute("value"));
  ok(
    "초대 키 방 선택지가 네 방 + 모두",
    JSON.stringify(inviteRoomOptions) === JSON.stringify(["boardroom", "threads", "command", "lounge", "all"]),
    JSON.stringify(inviteRoomOptions),
  );
  ok("초대 키 방 선택지에 '네 방 모두'", (doc.querySelector("#inviteRoom")?.textContent || "").includes("네 방 모두"), doc.querySelector("#inviteRoom")?.textContent || "");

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
