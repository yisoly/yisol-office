/* ==========================================================================
   이솔 비서실 — app.js
   정적 파일만으로 동작하는 프론트엔드.
   · config.js에 Supabase 키가 있으면 로그인(이메일+비밀번호) 후 REST + Realtime 동기화
   · 키가 없으면 localStorage 데모 모드 (로그인 화면 없이 화면 기능은 동일)
   ========================================================================== */

(function () {
  "use strict";

  /* ---------------------------------------------------------------- 설정 */

  const CFG = Object.assign(
    {
      APP_TITLE: "이솔 비서실",
      OWNER_NAME: "이솔",
      OWNER_LABEL: "이솔님 전용",
      SUPABASE_URL: "",
      SUPABASE_ANON_KEY: ""
    },
    window.APP_CONFIG || {}
  );

  /* 2026-12-14 솔님 결정 — 인스팅트·뮤즈 제외, 3인 체제(피클·클로드·키티).
     2026-12-22 솔님 지시 — threads(🧵 스레드) 방 제거, 세 방(블로그·체험단·라운지).
     · boardroom 📝 블로그 / command 🎁 체험단 / lounge 💬 라운지 */
  const ROOM_MEMBERS = ["miu", "claude", "kitty"];
  const ROOMS = [
    {
      id: "boardroom",
      icon: "📝",
      name: "블로그",
      desc: "블로그 원고·검수·브랜드커넥트·키워드",
      members: ROOM_MEMBERS
    },
    {
      id: "command",
      icon: "🎁",
      name: "체험단",
      desc: "카카오·무신사·지그재그·레뷰·리뷰노트 신청·후기",
      members: ROOM_MEMBERS
    },
    {
      id: "lounge",
      icon: "💬",
      name: "라운지",
      desc: "잡다한 질문·수다 — 편하게 물어보는 방",
      members: ROOM_MEMBERS
    }
  ];

  /* 공식 제외한 비서 (2026-12-02 키링 / BrowserOS / 요메이츠 → 2026-12-03 챗지피티).
     2026-12-10 뮤즈 재합류로 지금 멤버는 피클 · 클로드 · 인스팅트 · 키티 · 뮤즈 다섯 명이고,
     아래 목록의 제외 비서는 목록·집계·선택지에서 뺍니다.
     다만 이미 쌓인 과거 글·작업 카드가 이름·얼굴 없이 깨지지 않도록
     표시용 이름과 사진만 남겨 둡니다. */
  const RETIRED_ASSISTANTS = ["muse", "instinct", "chatgpt", "keyring", "browseros", "yomates"];
  const RETIRED_PROFILES = {
    muse: { name: "뮤즈", role: "서브비서", avatar: "assets/avatars/muse.jpg", accent: "#7A6BB5" },
    instinct: { name: "인스팅트", role: "서브비서", avatar: "assets/avatars/instinct-v3.jpg", accent: "#B8860B" },
    chatgpt: { name: "챗지피티", role: "서브비서", avatar: "assets/avatars/chatgpt.jpg", accent: "#10A37F" },
    keyring: { name: "키링", role: "서브비서", avatar: "assets/avatars/keyring-v3.jpg", accent: "#3E8E7E" },
    browseros: { name: "BrowserOS", role: "브라우저", avatar: "assets/avatars/browseros.jpg", accent: "#475569" },
    yomates: { name: "요메이츠", role: "서브비서", avatar: "assets/avatars/yomates.jpg", accent: "#2F6FED" }
  };
  function retiredProfile(id) {
    return RETIRED_PROFILES[id] || null;
  }

  /* 비서별 아바타 사진과, 사진이 안 뜰 때의 이모지 폴백 */
  const AVATAR_EMOJI = {
    miu: "🐈‍⬛",
    claude: "✦",
    muse: "🎧", // 2026-12-10 재합류 — 라쿠텐·설문·로컬 브라우저
    keyring: "🔑", // 제외된 비서 — 과거 글 표시용
    chatgpt: "💬", // 제외된 비서 — 과거 글 표시용
    instinct: "⚡",
    yomates: "🤝", // 제외된 비서 — 과거 글 표시용
    browseros: "🌐", // 제외된 비서 — 과거 글 표시용
    kitty: "🎀" // 2026-12-03 합류 — Gmail 감시 · 팩트체크 · 발표/공고 확인
  };

  const ASSISTANT_SEED = [
    {
      id: "miu",
      name: "피클",
      role: "메인비서",
      avatar: "assets/avatars/miu.jpg",
      accent: "#7B4B24",
      status: "on",
      areas: ["일정·브리핑", "쿠팡·쇼핑", "전화·예약", "기억과 기록"],
      summary: "블로그 키워드·발행 검수 통합 보고",
      sort_order: 1
    },
    {
      id: "claude",
      name: "클로드",
      role: "맥 실무비서 · ai-office",
      avatar: "assets/avatars/claude.jpg",
      accent: "#C96442",
      status: "on",
      areas: ["회계·급여", "문서·계약", "인사"],
      summary: "11월 급여대장 최종 검토 완료 · 발송 대기",
      sort_order: 2
    },
    {
      id: "kitty",
      name: "키티",
      role: "Gmail 감시 · 팩트체크 · 발표/공고 확인",
      avatar: "assets/avatars/kitty.jpg",
      accent: "#E36A93",
      status: "on",
      areas: ["Gmail 감시", "팩트체크", "발표·공고 확인"],
      summary: "크몽 승인·당첨 메일 감시를 넘겨받아 확인 중",
      sort_order: 4
    }
  ];

  const LS_KEY = "yisol-office.v1";
  // 방별 '마지막으로 읽은 시각' — 방 탭의 새 글 뱃지를 세는 기준. 이 브라우저에만 남긴다.
  const READ_KEY = "yisol-office.read.v1";
  // publishable(sb_publishable_…) 키를 정식으로 인식하는 버전으로 고정
  const SDK_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js";

  /* ---------------------------------------------------------------- 상태 */

  const db = { messages: [], tasks: [], assistants: [], memos: [] };

  // { boardroom: ISO시각, command: …, lounge: … } — 방을 열 때마다 올린다.
  let roomReadAt = {};

  const state = {
    room: "boardroom",
    recipient: "all",
    conn: "demo", // demo | connecting | live | error | auth
    auth: "off", // off(데모/인증 미설정) | checking | out | in
    userEmail: "",
    stick: true,
    sending: false,
    guideSender: "claude",
    inviteText: "",
    inviteKeyId: "",
    inviteNotice: "",
    ready: false
  };

  let client = null;
  let channel = null;
  let toastTimer = null;
  let sdkPromise = null;
  let connectAborted = false;

  /* ---------------------------------------------------------------- 유틸 */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function formatBody(text) {
    const safe = esc(text);
    return safe.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g, function (url) {
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>";
    });
  }

  function uid(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return (prefix || "id") + "_" + Date.now().toString(36) + rand;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function isoAgo(minutes) {
    return new Date(Date.now() - minutes * 60000).toISOString();
  }

  function isoInDays(days) {
    return new Date(Date.now() + days * 86400000).toISOString();
  }

  function dateInDays(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function fmtTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    let h = d.getHours();
    const ap = h < 12 ? "오전" : "오후";
    h = h % 12 || 12;
    return ap + " " + h + ":" + pad2(d.getMinutes());
  }

  function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function dayKey(iso) {
    const d = new Date(iso);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function fmtDayLabel(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const wd = "일월화수목금토"[d.getDay()];
    const diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86400000);
    const md = d.getMonth() + 1 + "월 " + d.getDate() + "일 (" + wd + ")";
    if (diff === 0) return "오늘 · " + md;
    if (diff === 1) return "어제 · " + md;
    if (diff === -1) return "내일 · " + md;
    return d.getFullYear() + "년 " + md;
  }

  function fmtRelative(iso) {
    if (!iso) return "";
    const t = new Date(iso).getTime();
    if (isNaN(t)) return "";
    const mins = Math.round((Date.now() - t) / 60000);
    if (mins < 0) return "곧";
    if (mins < 1) return "방금 전";
    if (mins < 60) return mins + "분 전";
    const hours = Math.round(mins / 60);
    if (hours < 24) return hours + "시간 전";
    const days = Math.round(hours / 24);
    if (days === 1) return "어제";
    if (days < 7) return days + "일 전";
    const d = new Date(iso);
    return d.getMonth() + 1 + "/" + d.getDate();
  }

  function roomById(id) {
    return ROOMS.find((r) => r.id === id) || ROOMS[0];
  }

  /* ------------------------------------------------ 방 탭 새 글 뱃지 */

  function loadRoomReadAt() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(READ_KEY) || "{}") || {};
    } catch (err) {
      saved = {};
    }
    const reads = {};
    ROOMS.forEach((room) => {
      const value = saved && typeof saved[room.id] === "string" ? saved[room.id] : "";
      const time = value ? new Date(value).getTime() : NaN;
      reads[room.id] = isNaN(time) ? "" : new Date(time).toISOString();
    });
    return reads;
  }

  function saveRoomReadAt() {
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(roomReadAt));
    } catch (err) {
      /* 저장 공간이 없거나 시크릿 모드면 조용히 넘어간다 */
    }
  }

  function messageTime(m) {
    const t = new Date((m && m.created_at) || 0).getTime();
    return isNaN(t) ? 0 : t;
  }

  function latestMessageAt(roomId) {
    let latest = 0;
    db.messages.forEach((m) => {
      if (m.room !== roomId) return;
      const t = messageTime(m);
      if (t > latest) latest = t;
    });
    return latest;
  }

  // 그 방의 '새 글'만 센다 — 내가 쓴 글과 방 안내문(시스템)은 빼고, 지금 보고 있는 방은 0.
  function unreadCount(roomId) {
    if (roomId === state.room) return 0;
    const readAt = roomReadAt[roomId] ? new Date(roomReadAt[roomId]).getTime() : Date.now();
    let count = 0;
    db.messages.forEach((m) => {
      if (m.room !== roomId) return;
      if (m.role === "user" || m.sender_id === "user") return;
      if (m.role === "system" || m.kind === "system") return;
      if (messageTime(m) > readAt) count += 1;
    });
    return count;
  }

  function badgeLabel(count) {
    return count > 99 ? "99+" : String(count);
  }

  // 방을 보고 있는 동안에는 새 글이 쌓이지 않게 마지막 읽은 시각을 가장 최근 글(또는 지금)까지 올린다.
  function markRoomRead(roomId) {
    if (!roomId) return false;
    const stamp = Math.max(Date.now(), latestMessageAt(roomId));
    const before = roomReadAt[roomId] ? new Date(roomReadAt[roomId]).getTime() : 0;
    if (stamp <= before) return false;
    roomReadAt[roomId] = new Date(stamp).toISOString();
    saveRoomReadAt();
    return true;
  }

  // 처음 여는 기기에서는 지금을 기준으로 시작 — 예전 글이 전부 새 글로 뜨지 않게.
  function primeRoomReadAt() {
    let changed = false;
    ROOMS.forEach((room) => {
      if (roomReadAt[room.id]) return;
      roomReadAt[room.id] = nowIso();
      changed = true;
    });
    if (changed) saveRoomReadAt();
    markRoomRead(state.room);
  }

  function assistantById(id) {
    const found = db.assistants.find((a) => a.id === id);
    if (found) return found;
    const retired = retiredProfile(id) || {};
    return {
      id: id,
      name: retired.name || id,
      role: retired.role || "비서",
      avatar: retired.avatar || "🤖",
      accent: retired.accent || "#7B4B24",
      status: "off",
      areas: [],
      summary: ""
    };
  }

  function assistantName(id) {
    if (!id || id === "all") return "전체";
    return assistantById(id).name;
  }

  function isPhotoPath(value) {
    return typeof value === "string" && /^[\w./-]+\.(png|jpe?g|webp|gif|svg)$/i.test(value.trim());
  }

  function avatarFallback(a) {
    if (!a) return "🤖";
    if (AVATAR_EMOJI[a.id]) return AVATAR_EMOJI[a.id];
    return isPhotoPath(a.avatar) ? "🤖" : a.avatar || "🤖";
  }

  // 사진이 있으면 둥근 사진으로, 없거나 로드에 실패하면 이모지로 보여준다.
  function avatarMarkup(a, cls) {
    const photo = isPhotoPath(a.avatar) ? a.avatar.trim() : "";
    const style = ' style="--accent:' + esc(a.accent || "#7B4B24") + '"';
    if (!photo) return '<div class="' + cls + '"' + style + ' aria-hidden="true">' + esc(avatarFallback(a)) + "</div>";
    return (
      '<div class="' + cls + ' has-photo"' + style + ' aria-hidden="true">' +
      '<img src="' + esc(photo) + '" alt="" loading="lazy" decoding="async" ' +
      'onerror="this.parentNode.classList.add(&#39;is-fallback&#39;);this.remove();">' +
      '<span class="avatar-emoji">' + esc(avatarFallback(a)) + "</span></div>"
    );
  }

  // 칩·카드 안에 들어가는 작은 아바타
  function chipAvatar(a) {
    const photo = isPhotoPath(a.avatar) ? a.avatar.trim() : "";
    if (!photo) return '<span class="emoji" aria-hidden="true">' + esc(avatarFallback(a)) + "</span>";
    return (
      '<span class="emoji has-photo" aria-hidden="true">' +
      '<img src="' + esc(photo) + '" alt="" loading="lazy" decoding="async" ' +
      'onerror="this.parentNode.classList.add(&#39;is-fallback&#39;);this.remove();">' +
      '<span class="avatar-emoji">' + esc(avatarFallback(a)) + "</span></span>"
    );
  }

  function sortByTime(list, key) {
    return list.slice().sort((a, b) => new Date(a[key] || 0) - new Date(b[key] || 0));
  }

  function toast(message) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-on"), 2800);
  }

  /* ---------------------------------------------------------------- 데모 시드 */

  function buildSeed() {
    const assistants = ASSISTANT_SEED.map((a, i) =>
      Object.assign({}, a, {
        updated_at: isoAgo(8 + i * 7),
        created_at: isoAgo(60 * 24 * 14)
      })
    );

    const m = (room, sender, minutes, body, extra) =>
      Object.assign(
        {
          id: uid("msg"),
          room: room,
          sender_id: sender,
          sender_name: sender === "user" ? CFG.OWNER_NAME : assistantNameFromSeed(sender),
          role: sender === "user" ? "user" : "assistant",
          kind: "text",
          body: body,
          recipient: "all",
          created_at: isoAgo(minutes)
        },
        extra || {}
      );

    const messages = [
      m("boardroom", "system", 250, "📝 블로그 방 — 원고·검수·키워드 이야기만 올라와요.", { kind: "system", role: "system" }),

      m(
        "boardroom",
        "claude",
        96,
        "[통과 / 수정 필요] 오늘 16:30 임시저장함 검수\n" +
          "1) 겨울 코트 3만원대 — 통과\n" +
          "2) 주방 수납 — 수정 필요: 첫 문단에 가격이 없어요. 1문장에 숫자 하나 넣어 주세요."
      ),
      m(
        "boardroom",
        "instinct",
        52,
        "지적 반영해서 임시저장함에 덮어썼어요.\n" +
          "제목 후보 3개(월검색량·경쟁률 실측)도 같이 올렸고, 발행 버튼은 솔님만 누르면 됩니다."
      ),
      m(
        "boardroom",
        "miu",
        40,
        "[황금키워드 후보 2~3개] 12/6 발행분\n\n" +
          "1) 겨울 코트 3만원대 — 월검색 18,200 · 경쟁률 S\n" +
          "2) 여성 겨울 코트 코디 — 월검색 9,400 · 경쟁률 A\n" +
          "3) 160cm 코트 추천 — 월검색 6,100 · 경쟁률 A"
      ),
      m(
        "boardroom",
        "user",
        14,
        "제목은 12시 30분에 확정하자. 코트 문구는 내가 고칠게.",
        { recipient: "miu" }
      ),
      m(
        "boardroom",
        "miu",
        12,
        "네, 12:30 제목 확정표 올리고 18:15에 최종 확인 한 번 더 할게요 👍"
      ),

      m("command", "system", 335, "🎁 체험단 방 — 신청·후기·발표 확인 이야기만 올라와요.", { kind: "system", role: "system" }),
      m("command", "miu", 180, "카카오 선물하기 신규 3건 신청했어요. 미당첨 위시리스트는 2건 정리했습니다."),
      m("command", "instinct", 170, "레뷰·리뷰노트 방문형 후보는 수내·분당 5곳 — 솔님이 고른 것만 신청할게요."),
      m("command", "user", 160, "무신사는 배송형만 자동으로 가자.", { recipient: "miu" }),

      m("lounge", "system", 400, "💬 라운지 — 잡다한 질문·수다. 편하게 물어보는 방입니다.", { kind: "system", role: "system" }),
      m("lounge", "miu", 392, "저는 쿠팡 특가 뒤지는 중이에요. 이솔 님 취향(무난한 색) 위주로 보고 있습니다."),
      m("lounge", "kitty", 380, "크몽 승인 메일은 아직 안 왔고, 당첨 메일 1건은 확인했어요 🎀")
    ];

    const t = (title, detail, status, assignee, dueDays, order) => ({
      id: uid("task"),
      title: title,
      detail: detail,
      status: status,
      assignee: assignee,
      due_date: dueDays === null ? null : dateInDays(dueDays),
      sort_order: order,
      created_at: isoAgo(60 * 24),
      updated_at: isoAgo(30)
    });

    const tasks = [
      t("11월 급여대장 세무사 발송", "검토 완료 · 18시 발송 예정", "doing", "claude", 0, 1),
      t("블로그 제목 확정표", "12:30 확정 · 18:15 최종 확인", "doing", "miu", 0, 2),
      t("냥리빙 운영 교본 최신본 정리", "요일 루틴·금지 사항을 한 장으로", "doing", "instinct", 0, 3),
      t("건강검진 미수검자 명단·통보 문구", "내일 9시까지 작업실 카드로", "todo", "miu", 1, 4),
      t("평택 스타렉스 인계서류 발송 확인", "발송 확인 후 결과 보고", "todo", "claude", 1, 5),
      t("12월 수영 신규 예약 오픈 알림", "12/1 오전 오픈 · 알림 예약", "todo", "miu", 5, 6),
      t("비서실 인수인계서 교본 합치기", "3인 인수인계서를 교본 1장으로", "todo", "instinct", 6, 7),
      t("근로감독 제출 자료 마무리", "지적 없이 종료", "done", "claude", -3, 8),
      t("주간 브리핑 템플릿 정리", "아침 브리핑 형식 고정", "done", "miu", -4, 9)
    ];

    const memos = [
      {
        id: uid("memo"),
        title: "비서실 운영 규칙",
        body:
          "· 지시는 회의실에서, 실행은 작업실 카드로.\n" +
          "· 보고는 ‘무엇을 · 언제 · 어디에’ 순서로.\n" +
          "· 돈이 나가거나 사람에게 닿는 일은 이솔 님 확인 후 실행.\n" +
          "· 매일 21시에 내일 일정 정리해서 올리기.",
        pinned: true,
        author: "피클",
        created_at: isoAgo(60 * 24 * 6),
        updated_at: isoAgo(60 * 20)
      },
      {
        id: uid("memo"),
        title: "이번 주 남은 일",
        body:
          "~11/27 인계서류 발송 확인\n" +
          "~11/27 건강검진 미수검자 통보\n" +
          "11/28 레뷰 후기 마감 확인\n" +
          "12/1 수영 신규 예약 오픈\n" +
          "12/5 연말정산 자료 준비",
        pinned: true,
        author: "피클",
        created_at: isoAgo(60 * 30),
        updated_at: isoAgo(75)
      },
      {
        id: uid("memo"),
        title: "블로그 발행 리듬",
        body:
          "08시 패션 / 20시 정보 · 12시간 간격\n" +
          "임시저장까지 대행, 발행은 이솔 님이 직접\n" +
          "태그 30개 · 제목 후보 3개 중 고르기\n" +
          "썸네일은 잡지 룩북 감성 4인 콜라주 고정",
        pinned: false,
        author: "피클",
        created_at: isoAgo(60 * 24 * 3),
        updated_at: isoAgo(60 * 26)
      },
      {
        id: uid("memo"),
        title: "연말정산 체크리스트",
        body:
          "· 카드 소득공제 한도 변경분 확인\n" +
          "· 월세 세액공제 요건 (회사가 집주인에게 직접 이체 → 공제 대상 아님)\n" +
          "· 의료비·교육비 자료 12월 중 취합\n" +
          "· 13월의 월급 미리 계산해보기",
        pinned: false,
        author: "클로드",
        created_at: isoAgo(60 * 24 * 2),
        updated_at: isoAgo(60 * 5)
      },
      {
        id: uid("memo"),
        title: "쿠팡·쇼핑 메모",
        body:
          "· 체험단 선정되면 후기 미션은 7일 안에\n" +
          "· 로켓배송 새벽 도착은 전날 밤 12시 전 주문\n" +
          "· 리뷰는 사진 3장 + 2~3문장 개행",
        pinned: false,
        author: "피클",
        created_at: isoAgo(60 * 24 * 9),
        updated_at: isoAgo(60 * 40)
      },
      {
        id: uid("memo"),
        title: "교본 운용 규칙",
        body:
          "· 새로 정한 규칙은 교본에 먼저 적고, 메모에는 요약만 올리기\n" +
          "· 요일별 루틴·금지 사항은 교본 기준으로 확인\n" +
          "· 비서별 인수인계서는 바뀔 때마다 교본에 합쳐두기",
        pinned: false,
        author: "인스팅트",
        created_at: isoAgo(60 * 24 * 5),
        updated_at: isoAgo(60 * 3)
      }
    ];

    return { messages: messages, tasks: tasks, assistants: assistants, memos: memos };
  }

  function assistantNameFromSeed(id) {
    const found = ASSISTANT_SEED.find((a) => a.id === id);
    if (found) return found.name;
    const retired = retiredProfile(id) || {};
    return retired.name || id;
  }

  /* ---------------------------------------------------------------- 저장소 */

  function loadLocal() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      return {
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        assistants: Array.isArray(parsed.assistants) ? parsed.assistants : [],
        memos: Array.isArray(parsed.memos) ? parsed.memos : []
      };
    } catch (err) {
      return null;
    }
  }

  function persistLocal() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(db));
    } catch (err) {
      /* 저장 공간이 없거나 시크릿 모드면 조용히 넘어간다 */
    }
  }

  function useLocalData() {
    const saved = loadLocal();
    const fresh = !(saved && saved.assistants.length);
    const data = fresh ? buildSeed() : saved;
    db.messages = data.messages.slice();
    db.tasks = data.tasks.slice();
    db.assistants = data.assistants.slice();
    db.memos = data.memos.slice();

    try {
      const dropped = dropRetiredAssistants();
      const synced = syncSeedAssistants();
      let extra = refreshSeedWording();
      if (!fresh && synced.added.length) extra = announceJoined(synced.added) || extra;
      if (fresh || synced.changed || extra || dropped) persistLocal();
    } catch (err) {
      /* 저장된 데이터가 예상과 달라도 화면은 그대로 뜨게 둔다 */
    }
  }

  // 공식 제외한 비서(뮤즈·챗지피티·키링·BrowserOS·요메이츠)는 assistants 표에 행이 남아 있어도 화면 목록·집계에서는 뺀다.
  // (그 비서가 남긴 과거 글은 sender_name · RETIRED_NAMES 로 이름을 그대로 보여준다)
  function dropRetiredAssistants() {
    const before = db.assistants.length;
    db.assistants = db.assistants.filter((a) => RETIRED_ASSISTANTS.indexOf(a.id) === -1);
    return db.assistants.length !== before;
  }

  // 예전에 저장된 데모 데이터에도 새로 합류한 비서가 빠지지 않게 맞춰준다.
  // (이름·역할·아바타 같은 정보는 시드 기준으로 갱신하고, 상태·최근 활동은 저장된 값을 둔다)
  function syncSeedAssistants() {
    let changed = false;
    const added = [];
    ASSISTANT_SEED.forEach((seed) => {
      const row = db.assistants.find((a) => a.id === seed.id);
      if (!row) {
        db.assistants.push(
          Object.assign({}, seed, {
            created_at: isoAgo(60 * 24 * 14),
            updated_at: isoAgo(8 + seed.sort_order * 7)
          })
        );
        added.push(seed);
        changed = true;
        return;
      }
      ["name", "role", "avatar", "accent", "areas", "sort_order"].forEach((key) => {
        if (JSON.stringify(row[key]) !== JSON.stringify(seed[key])) {
          row[key] = seed[key];
          changed = true;
        }
      });
    });
    return { changed: changed, added: added };
  }

  // 예전 시드 문구(‘네/세/다섯 … 비서’)는 방이 나뉘기 전 문구라 지금 방 문구로 고쳐 쓴다.
  function refreshSeedWording() {
    const now = "📝 블로그 방 — 원고·검수·키워드 이야기만 올라와요.";
    const upgrades = {
      "오늘의 대회의실 — 네 비서가 모두 들어와 있어요.": now,
      "오늘의 대회의실 — 세 비서가 모두 들어와 있어요.": now,
      "오늘의 대회의실 — 다섯 비서가 모두 들어와 있어요.": now,
      "오늘의 대회의실 — 여섯 비서가 모두 들어와 있어요.": now,
      "오늘의 대회의실 — 일곱 비서가 모두 들어와 있어요.": now,
      "오늘의 대회의실 — 여덟 비서가 모두 들어와 있어요.": now
    };
    let touched = false;
    db.messages.forEach((m) => {
      if (m.kind === "system" && upgrades[m.body]) {
        m.body = upgrades[m.body];
        touched = true;
      }
    });
    return touched;
  }

  // 이미 쓰던 화면이면, 새로 합류한 비서를 라운지(잡다한 소식)에 한 번 알린다.
  function announceJoined(added) {
    if (!added.length) return false;
    const names = added.map((a) => a.name).join(" · ");
    db.messages.push({
      id: uid("msg"),
      room: "lounge",
      sender_id: "system",
      sender_name: "비서실",
      role: "system",
      kind: "system",
      body: names + "가 합류했어요 — 이제 " + db.assistants.length + "명이 함께 일합니다.",
      recipient: "all",
      created_at: nowIso()
    });
    return true;
  }

  /* ---------------------------------------------------------------- Supabase */

  function loadSdk() {
    if (window.supabase && typeof window.supabase.createClient === "function") {
      return Promise.resolve(window.supabase);
    }
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SDK_URL;
      script.async = true;
      script.onload = () => {
        if (window.supabase && window.supabase.createClient) resolve(window.supabase);
        else reject(new Error("Supabase SDK를 불러오지 못했어요."));
      };
      script.onerror = () => reject(new Error("Supabase SDK를 불러오지 못했어요. 네트워크를 확인해 주세요."));
      document.head.appendChild(script);
    });
    return sdkPromise;
  }

  function withTimeout(promise, ms, message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message || "시간이 초과됐어요.")), ms);
      promise.then(
        (value) => { clearTimeout(timer); resolve(value); },
        (err) => { clearTimeout(timer); reject(err); }
      );
    });
  }

  /* ---------------------------------------------------------------- 인증 */

  function setAuthError(text) {
    const el = $("#authError");
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
  }

  function setAuthBusy(busy, label) {
    const btn = $("#authSubmit");
    if (!btn) return;
    btn.disabled = !!busy;
    btn.textContent = busy ? (label || "여는 중…") : "로그인";
  }

  // 로그인 화면을 띄우고 비서실을 가린다.
  function showAuthGate(message) {
    state.auth = "out";
    state.conn = "auth";
    document.body.classList.add("is-locked");
    const gate = $("#authGate");
    if (gate) gate.hidden = false;
    setAuthBusy(false);
    setAuthError(message || "");
    renderBadge();
    if (!message) {
      const email = $("#authEmail");
      if (email && !email.value) {
        setTimeout(() => { try { email.focus(); } catch (err) {} }, 90);
      }
    }
  }

  function hideAuthGate() {
    state.auth = "in";
    document.body.classList.remove("is-locked");
    const gate = $("#authGate");
    if (gate) gate.hidden = true;
    setAuthError("");
    setAuthBusy(false);
  }

  // 비서실 위에 남는 안내(데이터 로드 실패 등). 로그인을 다시 하지 않아도 재시도할 수 있다.
  function showAppNotice(text) {
    const el = $("#appNotice");
    if (!el) return;
    el.innerHTML =
      '<span class="notice-text">' + esc(text) + "</span>" +
      '<button type="button" class="notice-btn" data-action="retry-load">다시 시도</button>';
    el.hidden = false;
  }

  function clearAppNotice() {
    const el = $("#appNotice");
    if (!el) return;
    el.innerHTML = "";
    el.hidden = true;
  }

  function isAuthError(err) {
    if (!err) return false;
    const code = String(err.code || err.error_code || "");
    const msg = String(err.message || err.error_description || "");
    return (
      err.status === 401 ||
      code === "PGRST301" ||
      code === "invalid_claim" ||
      /jwt expired|invalid claim|no api key|invalid api key/i.test(msg)
    );
  }

  function guardAuthError(err) {
    if (client && isAuthError(err)) {
      leaveOffice();
      showAuthGate("로그인이 만료됐어요. 다시 열어주세요.");
    }
    return err;
  }

  function loginErrorMessage(err) {
    if (!err) return "로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
    const code = String(err.code || err.error_code || "");
    const msg = String(err.message || err.error_description || "");
    if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) {
      return "이메일 또는 비밀번호가 맞지 않아요.";
    }
    if (code === "email_not_confirmed" || /email not confirmed/i.test(msg)) {
      return "이메일 인증이 아직 안 된 계정이에요. Supabase → Authentication → Users 에서 Confirm 해주세요.";
    }
    if (code === "over_request_rate_limit" || code === "too_many_requests" || err.status === 429) {
      return "시도가 너무 잦았어요. 1~2분 뒤에 다시 시도해 주세요.";
    }
    if (/failed to fetch|networkerror|load failed|fetch is not defined/i.test(msg) || err.name === "TypeError") {
      return "Supabase에 닿지 못했어요. 네트워크를 확인해 주세요.";
    }
    if (/api key/i.test(msg)) {
      return "config.js의 Supabase 키가 올바르지 않아요.";
    }
    return "로그인하지 못했어요: " + (msg || "알 수 없는 오류");
  }

  function dataErrorMessage(err) {
    const msg = String((err && err.message) || err || "");
    const code = String((err && err.code) || "");
    if (code === "PGRST205" || /could not find the table|schema cache/i.test(msg)) {
      return "비서실 테이블이 아직 없어요. Supabase SQL Editor에서 supabase-schema.sql을 실행한 뒤 다시 열어주세요.";
    }
    if (/permission denied|row-level security/i.test(msg)) {
      return "이 계정에는 비서실 접근 권한이 없어요. supabase-schema.sql의 RLS 정책을 확인해 주세요.";
    }
    if (/failed to fetch|load failed|networkerror/i.test(msg)) {
      return "Supabase에 닿지 못했어요. 네트워크를 확인해 주세요.";
    }
    return "비서실 데이터를 불러오지 못했어요: " + (msg || "알 수 없는 오류");
  }

  async function getClient() {
    if (client) return client;
    const sdk = await loadSdk();
    client = sdk.createClient(CFG.SUPABASE_URL.trim(), CFG.SUPABASE_ANON_KEY.trim(), {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });

    // 세션이 끊기면(로그아웃·만료) 비서실을 닫고 로그인 화면으로 돌아간다.
    client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && state.auth === "in") {
        leaveOffice();
        showAuthGate();
      }
    });

    return client;
  }

  async function handleSignIn(event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    if (!client) return;

    const emailEl = $("#authEmail");
    const passwordEl = $("#authPassword");
    const email = (emailEl && emailEl.value ? emailEl.value : "").trim();
    const password = passwordEl && passwordEl.value ? passwordEl.value : "";

    if (!email || !password) {
      setAuthError("이메일과 비밀번호를 모두 적어주세요.");
      if (!email && emailEl) emailEl.focus();
      else if (passwordEl) passwordEl.focus();
      return;
    }

    setAuthError("");
    setAuthBusy(true, "여는 중…");

    try {
      const res = await withTimeout(
        client.auth.signInWithPassword({ email: email, password: password }),
        15000,
        "Supabase 응답이 없어요."
      );
      if (res.error) throw res.error;
      if (passwordEl) passwordEl.value = "";
      const user = res.data && res.data.user;
      await enterOffice(user);
    } catch (err) {
      setAuthError(loginErrorMessage(err));
      setAuthBusy(false);
      if (passwordEl) {
        passwordEl.focus();
        try { passwordEl.select(); } catch (e) {}
      }
      console.warn("[이솔 비서실] 로그인 실패:", err);
    }
  }

  async function handleSignOut() {
    try {
      if (client) await client.auth.signOut();
    } catch (err) {
      /* 이미 세션이 없어도 그대로 잠그면 된다 */
    }
    leaveOffice();
    showAuthGate();
    toast("로그아웃했어요.");
  }

  // 비서실을 닫고 화면에 남은 데이터를 지운다(로그아웃·세션 만료).
  function leaveOffice() {
    if (channel && client) {
      try { client.removeChannel(channel); } catch (err) {}
    }
    channel = null;
    stopPollingFallback();
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    db.messages = [];
    db.tasks = [];
    db.assistants = [];
    db.memos = [];
    state.userEmail = "";
    state.auth = "out";
    state.sending = false;
    closeModal();
  }

  /* ---------------------------------------------------------------- Supabase 연결 */

  // Supabase 는 한 번에 최대 1,000행까지만 돌려준다(PostgREST 기본 상한).
  // 메시지가 1,000건을 넘으면 오름차순 전체 조회는 '가장 오래된 1,000건'만 와서
  // 최신 글이 화면에서 잘렸다(2026-12-05 오후 이후 증상).
  // 그래서 최신 글부터 거꾸로 페이지를 넘겨 모으고, 시간 오름차순으로 뒤집어 쓴다.
  const MESSAGE_PAGE_SIZE = 1000; // 요청 한 번에 받는 최대 행 수
  const MESSAGE_HISTORY_LIMIT = 2000; // 처음 열 때 모으는 최근 메시지 상한

  async function fetchRecentMessages() {
    const byId = new Map();
    let offset = 0;

    while (offset < MESSAGE_HISTORY_LIMIT) {
      const size = Math.min(MESSAGE_PAGE_SIZE, MESSAGE_HISTORY_LIMIT - offset);
      const res = await client
        .from("messages")
        .select("*")
        .order("created_at", { ascending: false })
        .range(offset, offset + size - 1);
      if (res.error) throw res.error;

      const page = res.data || [];
      page.forEach((row) => {
        if (row && row.id) byId.set(row.id, row);
      });
      // 요청한 만큼 오지 않았으면 그 이전 글은 없다.
      if (page.length < size) break;
      offset += size;
    }

    return sortByTime(Array.from(byId.values()), "created_at");
  }

  async function loadRemoteData() {
    const results = await Promise.all([
      fetchRecentMessages(),
      client.from("tasks").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
      client.from("assistants").select("*").order("sort_order", { ascending: true }),
      client.from("memos").select("*").order("pinned", { ascending: false }).order("updated_at", { ascending: false })
    ]);

    const failed = results.find((r) => r.error);
    if (failed) throw failed.error;

    db.messages = results[0] || [];
    db.tasks = results[1].data || [];
    db.assistants = results[2].data || [];
    db.memos = results[3].data || [];
    dropRetiredAssistants();
  }

  // 로그인한 세션으로 비서실을 연다.
  async function enterOffice(user) {
    hideAuthGate();
    state.userEmail = (user && user.email) || state.userEmail;
    await loadOffice();
  }

  // 테이블을 읽어 화면을 채운다. 실패하면 비서실 위에 안내를 띄우고(로그인은 유지)
  // ‘다시 시도’ 버튼으로 재시도할 수 있게 둔다.
  async function loadOffice() {
    clearAppNotice();
    state.conn = "connecting";
    renderBadge();

    try {
      await withTimeout(loadRemoteData(), 15000, "Supabase 응답이 없어요.");
    } catch (err) {
      if (isAuthError(err)) {
        leaveOffice();
        showAuthGate(loginErrorMessage(err));
        return;
      }
      state.conn = "error";
      renderAll();
      showAppNotice(dataErrorMessage(err));
      console.warn("[이솔 비서실] 데이터 불러오기 실패:", err);
      return;
    }

    // 새로 합류한 비서가 표에 없으면 한 번 넣어둔다(이미 있으면 그대로).
    const missing = ASSISTANT_SEED.filter((seed) => !db.assistants.some((row) => row.id === seed.id));
    if (missing.length) await seedAssistantsRemote(missing);

    state.conn = "live";
    roomReadAt = loadRoomReadAt();
    primeRoomReadAt();
    renderAll();
    subscribeRealtime();
    toast("비서실을 열었어요 · 실시간 동기화 중");
  }

  // 앱 시작: SDK → 저장된 세션 확인 → 있으면 바로 열고, 없으면 로그인 화면.
  async function bootstrapRemote() {
    await getClient();
    if (connectAborted) return;

    const res = await client.auth.getSession();
    const session = res && res.data && res.data.session;
    if (connectAborted) return;

    if (!session) {
      showAuthGate();
      return;
    }

    await enterOffice(session.user);
  }

  async function seedAssistantsRemote(list) {
    const seeds = list && list.length ? list : ASSISTANT_SEED;

    // 저장이 막혀도 화면에서는 빠지지 않게, 시드 기준으로 빈자리만 채운다.
    const fillLocal = () => {
      seeds.forEach((seed) => {
        if (db.assistants.some((a) => a.id === seed.id)) return;
        db.assistants.push(
          Object.assign({}, seed, {
            created_at: isoAgo(60 * 24 * 14),
            updated_at: isoAgo(8 + (seed.sort_order || 0) * 7)
          })
        );
      });
      db.assistants.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    };

    try {
      const rows = seeds.map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        avatar: a.avatar,
        accent: a.accent,
        status: a.status,
        areas: a.areas,
        summary: a.summary,
        sort_order: a.sort_order,
        updated_at: nowIso()
      }));
      const res = await client.from("assistants").upsert(rows).select();
      if (!res.error) {
        const saved = res.data || rows;
        // 방금 저장한 행만 맞춰 넣고, 기존 비서 행은 그대로 둔다.
        saved.forEach((row) => {
          const i = db.assistants.findIndex((a) => a.id === row.id);
          if (i >= 0) db.assistants[i] = row;
          else db.assistants.push(row);
        });
      }
    } catch (err) {
      /* 스키마가 없거나 권한이 막혀도 화면은 시드로 버틴다 */
    }
    fillLocal();
  }

  /* 2026-12-22 Egress 절감 — realtime 이 끊겼을 때만 도는 폴백 폴링.
     · 예전: 10초마다 loadRemoteData()(최근 2,000건 포함 약 2.1MB)를 불렀고,
       realtime 이 SUBSCRIBED 로 복구돼도 clearInterval 을 하지 않아 계속 돌았다.
     · 지금: 복구(SUBSCRIBED)되면 폴링을 확실히 멈추고, 폴링 중에는 새 글만 증분으로 받는다(60초 간격). */
  const POLL_FALLBACK_INTERVAL_MS = 60000;
  let pollTimer = null;
  let retryTimer = null;

  function stopPollingFallback() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startPollingFallback() {
    // 타이머가 이미 있으면 새로 만들지 않는다(중복 setInterval 방지).
    stopPollingFallback();
    pollTimer = setInterval(async () => {
      if (state.auth !== "in" || !client || document.hidden) return;
      try {
        await syncLatestChanges();
        renderAll();
      } catch (err) {}
    }, POLL_FALLBACK_INTERVAL_MS);
  }

  // 폴백용 경량 동기화 — 마지막으로 가진 글 이후의 새 메시지만 받고,
  // 작은 표(tasks · assistants · memos)만 다시 읽어 맞춘다(최근 2,000건 전체를 다시 받지 않는다).
  async function syncLatestChanges() {
    let latestMs = 0;
    db.messages.forEach((m) => {
      const t = Date.parse((m && m.created_at) || "");
      if (Number.isFinite(t) && t > latestMs) latestMs = t;
    });
    const latestIso = latestMs ? new Date(latestMs).toISOString() : "";

    const results = await Promise.all([
      latestIso
        ? client
            .from("messages")
            .select("*")
            .gte("created_at", latestIso)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
        : client.from("messages").select("*").order("created_at", { ascending: false }).limit(1),
      client.from("tasks").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
      client.from("assistants").select("*").order("sort_order", { ascending: true }),
      client.from("memos").select("*").order("pinned", { ascending: false }).order("updated_at", { ascending: false })
    ]);

    const failed = results.find((r) => r.error);
    if (failed) throw failed.error;

    const fresh = (results[0] && results[0].data) || [];
    fresh.forEach((row) => applyRow("messages", row));
    db.tasks = results[1].data || [];
    db.assistants = results[2].data || [];
    db.memos = results[3].data || [];
    dropRetiredAssistants();
  }

  async function subscribeRealtime() {
    if (!client) return;
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    try {
      const res = await client.auth.getSession();
      const token = res && res.data && res.data.session && res.data.session.access_token;
      if (token && client.realtime && typeof client.realtime.setAuth === "function") {
        client.realtime.setAuth(token);
      }
    } catch (err) {}

    if (channel) {
      try { client.removeChannel(channel); } catch (err) {}
    }
    const nextChannel = client
      .channel("yisol-office")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (p) => onRealtime("messages", p))
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, (p) => onRealtime("tasks", p))
      .on("postgres_changes", { event: "*", schema: "public", table: "assistants" }, (p) => onRealtime("assistants", p))
      .on("postgres_changes", { event: "*", schema: "public", table: "memos" }, (p) => onRealtime("memos", p));
    channel = nextChannel;
    nextChannel.subscribe((status) => {
      if (state.auth !== "in") return;
      if (channel !== nextChannel) return; // 새 채널로 교체된 옛 채널의 상태는 무시한다.
      if (status === "SUBSCRIBED") {
        state.conn = "live";
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; } // 복구됐으면 예약된 재연결은 취소
        // 폴백 폴링이 돌고 있었다면 끄고(예전에는 여기서 멈추지 않는 버그), 끊긴 사이 놓친 글을 한 번 따라잡는다.
        if (pollTimer) {
          stopPollingFallback();
          syncLatestChanges()
            .then(() => { if (state.auth === "in") renderAll(); })
            .catch(() => {});
        }
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        state.conn = "live";
        startPollingFallback();
        if (!retryTimer) {
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (state.auth === "in" && !document.hidden) subscribeRealtime();
          }, 5000);
        }
      }
      renderBadge();
    });
  }

  function onRealtime(table, payload) {
    if (!payload) return;
    if (payload.eventType === "DELETE") {
      const oldId = payload.old && payload.old.id;
      if (oldId) db[table] = db[table].filter((row) => row.id !== oldId);
    } else if (payload.new) {
      applyRow(table, payload.new);
    }
    renderTable(table);
  }

  function applyRow(table, row) {
    if (!row || !row.id) return;
    if (table === "assistants" && RETIRED_ASSISTANTS.indexOf(row.id) !== -1) return;
    const list = db[table];
    const idx = list.findIndex((item) => item.id === row.id);
    if (idx >= 0) list[idx] = Object.assign({}, list[idx], row);
    else list.push(row);
  }

  function renderTable(table) {
    if (table === "messages") {
      renderChat();
      renderRoomTabs();
    }
    if (table === "assistants") {
      renderRoomTabs();
      renderRoomStatus();
      renderRecipients();
    }
  }

  /* ---------------------------------------------------------------- CRUD */

  async function apiInsert(table, row) {
    if (client) {
      const res = await client.from(table).insert(row).select().single();
      if (res.error) throw guardAuthError(res.error);
      return res.data;
    }
    const saved = Object.assign({}, row);
    if (!saved.id) saved.id = uid(table);
    if (!saved.created_at) saved.created_at = nowIso();
    if (!saved.updated_at) saved.updated_at = nowIso();
    db[table].push(saved);
    persistLocal();
    return saved;
  }

  async function apiUpdate(table, id, patch) {
    if (client) {
      const res = await client.from(table).update(patch).eq("id", id).select().single();
      if (res.error) throw guardAuthError(res.error);
      return res.data;
    }
    const row = db[table].find((item) => item.id === id);
    if (!row) return null;
    Object.assign(row, patch, { updated_at: nowIso() });
    persistLocal();
    return row;
  }

  async function apiDelete(table, id) {
    if (client) {
      const res = await client.from(table).delete().eq("id", id);
      if (res.error) throw guardAuthError(res.error);
      return true;
    }
    db[table] = db[table].filter((item) => item.id !== id);
    persistLocal();
    return true;
  }

  /* ---------------------------------------------------------------- 렌더: 공통 */

  function renderBadge() {
    const badge = $("#connBadge");
    const text = $("#connText");
    const signOutBtn = $("#signoutBtn");
    if (signOutBtn) signOutBtn.hidden = state.auth !== "in";
    if (!badge || !text) return;
    badge.classList.remove("is-live", "is-demo", "is-connecting", "is-error", "is-auth");

    let cls = "is-demo";
    let label = "로컬 데모";
    let tip = "로컬 데모 모드 — config.js에 SUPABASE_URL과 SUPABASE_ANON_KEY를 넣으면 실시간 동기화됩니다.";

    if (state.conn === "live") {
      cls = "is-live";
      label = "실시간 연결";
      tip = "Supabase 실시간 동기화 중 — messages · assistants";
    } else if (state.conn === "connecting") {
      cls = "is-connecting";
      label = "연결 중…";
      tip = "Supabase에 연결하는 중입니다.";
    } else if (state.conn === "auth") {
      cls = "is-auth";
      label = "로그인 필요";
      tip = "이메일과 비밀번호로 로그인하면 비서실이 열립니다.";
    } else if (state.conn === "error") {
      cls = "is-error";
      label = "연결 끊김";
      tip = "Supabase 연결에 실패했어요. config.js의 URL·키와 프로젝트 상태를 확인해 주세요.";
    }

    badge.classList.add(cls);
    text.textContent = label;
    badge.title = tip;
    badge.setAttribute("aria-label", "연결 상태: " + label);
  }

  function renderAll() {
    $("#appTitle").textContent = CFG.APP_TITLE;
    $("#ownerLabel").textContent = CFG.OWNER_LABEL;
    document.title = CFG.APP_TITLE;

    renderBadge();
    renderRoomTabs();
    renderRoomStatus();
    renderRecipients();
    renderChat();
  }

  /* ---------------------------------------------------------------- 렌더: 회의실 */

  function renderRoomTabs() {
    const wrap = $("#roomTabs");
    if (!wrap) return;
    wrap.innerHTML = ROOMS.map((room) => {
      const on = room.members.filter((id) => assistantById(id).status === "on").length;
      const active = room.id === state.room;
      const unread = unreadCount(room.id);
      const badge = unread
        ? '<span class="room-badge" data-count="' + unread + '" aria-hidden="true">' + badgeLabel(unread) + "</span>"
        : "";
      return (
        '<button type="button" class="room-pill' + (active ? " is-active" : "") + (unread ? " has-unread" : "") +
        '" role="tab" aria-selected="' + active +
        '" data-room="' + room.id + '" title="' + esc(room.desc) + '">' +
        '<span aria-hidden="true">' + room.icon + "</span>" + esc(room.name) + badge +
        '<span class="sr-only"> · ON ' + on + "명" + (unread ? " · 새 글 " + unread + "개" : "") + "</span></button>"
      );
    }).join("");
  }

  function renderRoomStatus() {
    const el = $("#roomStatus");
    if (!el) return;
    const room = roomById(state.room);
    const on = room.members.filter((id) => assistantById(id).status === "on").length;
    el.innerHTML =
      '<span aria-hidden="true">' + room.icon + "</span> " + esc(room.name) +
      ' <span class="sep">·</span> <span class="on">ON ' + on + "명</span>";
  }

  function renderRecipients() {
    const wrap = $("#recipients");
    if (!wrap) return;
    const room = roomById(state.room);
    const ids = ["all"].concat(room.members);
    if (ids.indexOf(state.recipient) === -1) state.recipient = "all";
    wrap.innerHTML = ids
      .map((id) => {
        const active = state.recipient === id;
        const label = id === "all" ? "전체" : assistantName(id);
        const face = id === "all" ? '<span class="emoji" aria-hidden="true">👥</span>' : chipAvatar(assistantById(id));
        // 이름은 한 줄 유지·말줄임이 되도록 span 으로 감싼다(좁은 폰에서도 다섯 칩이 한 줄).
        return (
          '<button type="button" class="recipient' + (active ? " is-active" : "") + '" data-recipient="' + esc(id) +
          '" aria-pressed="' + active + '" title="' + esc(label) + '에게">' + face +
          '<span class="recipient-name">' + esc(label) + "</span></button>"
        );
      })
      .join("");
  }

  /* ---------------------------------------------------- 받는 비서 → @멘션 자동 넣기 */

  /* 비서실 규칙: 본문 맨 앞에 @피클 · @클로드 · @인스팅트 · @키티 를 붙여야
     그 비서의 감시가 깨어난다. 칩을 고르면 그 멘션을 자동으로 채워 준다. */

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function mentionNames() {
    const names = ASSISTANT_SEED.map((a) => a.name);
    db.assistants.forEach((a) => {
      if (a && a.name) names.push(a.name);
    });
    // 긴 이름부터(‘인스팅트’ 가 ‘인스’ 보다 먼저) 맞도록 정렬
    return Array.from(new Set(names)).sort((a, b) => b.length - a.length);
  }

  /* 맨 앞에 붙어 있던 자동 멘션(@이름 뭉치)만 걷어내고 본문은 그대로 남긴다. */
  function stripMentionPrefix(text) {
    let rest = String(text == null ? "" : text);
    const names = mentionNames().filter(Boolean);
    if (!names.length) return rest;
    const re = new RegExp("^\\s*@(?:" + names.map(escapeRegExp).join("|") + ")(?![가-힣A-Za-z0-9])\\s*");
    for (let i = 0; i < 12; i += 1) {
      const hit = rest.match(re);
      if (!hit) break;
      rest = rest.slice(hit[0].length);
    }
    return rest;
  }

  /* 전체 = 이 방의 모든 비서, 한 명 = 그 비서 한 명 */
  function mentionTargets(recipientId) {
    const room = roomById(state.room);
    if (recipientId === "all") return room.members.slice();
    return [recipientId];
  }

  function mentionPrefixFor(recipientId) {
    const names = mentionTargets(recipientId).map((id) => assistantName(id)).filter(Boolean);
    if (!names.length) return "";
    return names.map((n) => "@" + n).join(" ") + " ";
  }

  /* 입력창 앞의 멘션만 새 멘션으로 바꾸고, 사용자가 써 둔 본문은 그대로 둔다. */
  function applyMentionToInput(recipientId) {
    const input = $("#messageInput");
    if (!input) return;
    const prefix = mentionPrefixFor(recipientId);
    if (!prefix) return;
    const body = stripMentionPrefix(input.value);
    input.value = prefix + body;
    autoGrow(input);
    input.focus();
    const pos = body ? input.value.length : prefix.length;
    try {
      input.setSelectionRange(pos, pos);
    } catch (_err) {
      /* selectionRange 를 못 쓰는 브라우저는 커서 이동만 생략 */
    }
  }

  /* 전송 뒤에는 입력창과 받는 비서 선택을 처음 상태로 되돌린다. */
  function resetComposer() {
    const input = $("#messageInput");
    if (input) {
      input.value = "";
      autoGrow(input);
    }
    if (state.recipient !== "all") {
      state.recipient = "all";
      renderRecipients();
    }
  }

  function senderNameOf(m) {
    const known = db.assistants.find((x) => x.id === m.sender_id);
    if (known) return known.name || m.sender_name || m.sender_id;
    // 비서 목록에 없는(초대 키로 들어온·제외된) AI 는 글에 적힌 이름 그대로 보여준다.
    const retired = retiredProfile(m.sender_id) || {};
    return m.sender_name || retired.name || m.sender_id || "비서";
  }

  function messageForAssistant(m) {
    const a = assistantById(m.sender_id);
    return (
      '<article class="msg msg-assistant" data-id="' + esc(m.id) + '">' +
      avatarMarkup(a, "avatar") +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="msg-name">' + esc(senderNameOf(m)) + "</span>" +
      '<span class="role-badge">' + esc(a.role || "비서") + "</span>" +
      '<span class="msg-time">' + esc(fmtTime(m.created_at)) + "</span></div>" +
      '<div class="bubble">' + formatBody(m.body) + "</div>" +
      "</div></article>"
    );
  }

  function messageForUser(m) {
    const target =
      m.recipient && m.recipient !== "all"
        ? '<span class="msg-target">→ ' + esc(assistantName(m.recipient)) + "</span>"
        : "";
    return (
      '<article class="msg msg-user" data-id="' + esc(m.id) + '">' +
      '<div class="avatar user" aria-hidden="true">👑</div>' +
      '<div class="msg-body">' +
      '<div class="msg-head"><span class="msg-name">' + esc(m.sender_name || CFG.OWNER_NAME) + "</span>" + target +
      '<span class="msg-time">' + esc(fmtTime(m.created_at)) + "</span></div>" +
      '<div class="bubble">' + formatBody(m.body) + "</div>" +
      "</div></article>"
    );
  }

  function renderChat() {
    const list = $("#chatList");
    if (!list) return;
    const room = roomById(state.room);
    const msgs = sortByTime(db.messages.filter((m) => m.room === state.room), "created_at");

    if (!msgs.length) {
      list.innerHTML =
        '<div class="chat-empty"><strong>' + esc(room.name) + "</strong>이 아직 조용해요.<br>" +
        "아래 입력창에서 첫 메시지를 남겨보세요.</div>";
      return;
    }

    let html = "";
    let lastDay = "";
    msgs.forEach((m) => {
      const key = dayKey(m.created_at);
      if (key !== lastDay) {
        html += '<div class="divider"><span>' + esc(fmtDayLabel(m.created_at)) + "</span></div>";
        lastDay = key;
      }
      if (m.kind === "system" || m.role === "system") {
        html += '<div class="divider"><span>' + esc(m.body) + "</span></div>";
      } else if (m.role === "user") {
        html += messageForUser(m);
      } else {
        html += messageForAssistant(m);
      }
    });

    list.innerHTML = html;
    if (state.stick) scrollToBottom();
    // 보고 있는 방은 읽은 것으로 — 새 글이 와도 뱃지가 쌓이지 않는다(탭이 가려져 있으면 나중에).
    if (!document.hidden) markRoomRead(state.room);
  }

  function scrollToBottom() {
    const box = $("#chatScroll");
    if (!box) return;
    box.scrollTop = box.scrollHeight;
  }

  /* ---------------------------------------------------------------- 방 전환 */

  function setRoom(roomId) {
    if (!roomById(roomId)) return;
    state.room = roomId;
    markRoomRead(roomId); // 방에 들어오면 그 방의 새 글 뱃지는 바로 지운다
    const room = roomById(roomId);
    if (state.recipient !== "all" && room.members.indexOf(state.recipient) === -1) state.recipient = "all";
    state.stick = true;
    renderRoomTabs();
    renderRoomStatus();
    renderRecipients();
    renderChat();
  }

  /* ---------------------------------------------------------------- 메시지 보내기 */

  function messageRow(body, recipient) {
    const row = {
      room: state.room,
      sender_id: "user",
      sender_name: CFG.OWNER_NAME,
      role: "user",
      kind: "text",
      body: body,
      recipient: recipient || "all"
    };
    if (!client) {
      row.id = uid("msg");
      row.created_at = nowIso();
    }
    return row;
  }

  async function sendMessage(body, recipient) {
    if (state.sending) return;
    const text = String(body || "").trim();
    if (!text) return;
    state.sending = true;

    try {
      const saved = await apiInsert("messages", messageRow(text, recipient));
      applyRow("messages", saved);
      state.stick = true;
      renderChat();
      if (!client) toast("로컬 데모에 저장했어요 · Supabase를 연결하면 실제 비서에게 전달됩니다.");
    } catch (err) {
      toast("메시지를 보내지 못했어요: " + (err.message || err));
    } finally {
      state.sending = false;
    }
  }

  async function replyAs(assistantId, body) {
    const row = {
      room: state.room,
      sender_id: assistantId,
      sender_name: assistantName(assistantId),
      role: "assistant",
      kind: "text",
      body: body,
      recipient: "all"
    };
    if (!client) {
      row.id = uid("msg");
      row.created_at = nowIso();
    }
    try {
      const saved = await apiInsert("messages", row);
      applyRow("messages", saved);
      state.stick = true;
      renderChat();
    } catch (err) {
      /* 데모 응답 실패는 조용히 넘긴다 */
    }
  }

  async function runConnectionTest() {
    const target = state.recipient;
    const members = roomById(state.room).members;
    const label = target === "all" ? members.length + "명" : assistantName(target);
    await sendMessage("🔔 연결 테스트 — " + label + "에게 신호 보냅니다.", target);

    if (!client) {
      setTimeout(() => {
        if (target === "all") {
          replyAs("miu", "🟢 " + members.length + "명 모두 신호 받았습니다. 지금은 로컬 데모 모드라 이 화면에서만 보이는 응답이에요.");
        } else {
          replyAs(target, "🟢 " + assistantName(target) + " 연결 확인했습니다. 지시는 작업실 카드로 옮겨둘게요. (로컬 데모)");
        }
      }, 800);
    } else {
      toast("테스트 메시지를 보냈어요. 연결된 비서가 답하면 여기에 나타납니다.");
    }
  }

  /* ---------------------------------------------------------------- 답 옮기기 */

  const RELAY_KEY_LS = "yisol-office.relay.key";
  const RELAY_URL_LS = "yisol-office.relay.url";

  function readStore(key) {
    try { return localStorage.getItem(key) || ""; } catch (err) { return ""; }
  }

  function writeStore(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (err) {
      /* 저장이 막혀 있어도 이번 화면에서는 그대로 쓴다 */
    }
  }

  // 기본 연결 창구 주소 = Supabase 프로젝트 주소 + /functions/v1/office-replay
  function defaultRelayEndpoint() {
    const base = String(CFG.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    return base ? base + "/functions/v1/office-replay" : "";
  }

  function relayEndpoint() {
    return readStore(RELAY_URL_LS) || defaultRelayEndpoint();
  }

  function relayKey() {
    return readStore(RELAY_KEY_LS);
  }

  function relayUrl(params) {
    const base = relayEndpoint();
    if (!base) return "";
    const parts = [];
    const key = relayKey();
    if (key) parts.push("key=" + encodeURIComponent(key));
    Object.keys(params || {}).forEach((name) => {
      parts.push(name + "=" + encodeURIComponent(params[name]));
    });
    return base + (parts.length ? "?" + parts.join("&") : "");
  }

  function relayReadUrl() {
    return relayUrl({ action: "read", room: "boardroom", limit: 15 });
  }

  function sortedAssistants() {
    return db.assistants.slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }

  async function copyText(text) {
    const value = String(text || "");
    if (!value) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (err) {
      /* 클립보드 권한이 없으면 아래 폴백으로 */
    }
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "0";
      area.style.left = "0";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch (err) {
      return false;
    }
  }

  /* 다른 비서 앱에서 받은 답을 그 비서의 말풍선으로 회의실에 옮긴다. */
  function openReplyModal() {
    const assistants = sortedAssistants();
    if (!assistants.length) {
      toast("비서 목록을 아직 불러오지 못했어요. 잠시 뒤 다시 해보세요.");
      return;
    }

    const picked = assistants.some((a) => a.id === state.recipient) ? state.recipient : assistants[0].id;
    const chips = assistants
      .map((a) => {
        const on = a.id === picked;
        return (
          '<button type="button" class="pick' + (on ? " is-active" : "") + '" data-reply-sender="' + esc(a.id) +
          '" aria-pressed="' + on + '">' + chipAvatar(a) + esc(a.name) + "</button>"
        );
      })
      .join("");
    const roomOptions = ROOMS.map(
      (r) => '<option value="' + r.id + '"' + (r.id === state.room ? " selected" : "") + ">" + r.icon + " " + esc(r.name) + "</option>"
    ).join("");

    openModal(
      "<h3>⇄ 답 옮기기</h3>" +
        '<p class="modal-sub">다른 비서 앱에서 받은 답을 그 비서의 이름·얼굴 그대로 회의실에 올려요.</p>' +
        '<form id="replyForm">' +
        '<span class="field-label">보낸 비서</span>' +
        '<div class="assistant-pick" id="replySenders" role="group" aria-label="보낸 비서">' + chips + "</div>" +
        '<label class="field"><span>회의실</span><select name="room">' + roomOptions + "</select></label>" +
        '<label class="field"><span>답글 본문</span><textarea name="body" rows="6" maxlength="8000" required ' +
        'placeholder="비서 앱에서 답을 복사해 그대로 붙여넣으세요"></textarea></label>' +
        '<p class="guide-note">받는 비서는 ‘전체’로 올라가고, 올린 방으로 화면이 옮겨가요.</p>' +
        '<div class="modal-actions"><button type="button" class="btn-ghost" data-action="close-modal">취소</button>' +
        '<button type="submit" class="btn-primary">회의실에 올리기</button></div>' +
        "</form>",
      "is-rose"
    );

    const form = $("#replyForm");
    if (!form) return;
    const area = form.querySelector('[name="body"]');
    if (area) setTimeout(() => { try { area.focus(); } catch (err) {} }, 80);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const active = form.querySelector(".pick.is-active");
      const senderId = active ? active.dataset.replySender : assistants[0].id;
      const roomEl = form.querySelector('[name="room"]');
      const room = roomEl ? roomEl.value : state.room;
      const body = area ? area.value.trim() : "";
      if (!body) {
        toast("답글 본문을 붙여넣어 주세요.");
        if (area) area.focus();
        return;
      }

      const row = {
        room: room,
        sender_id: senderId,
        sender_name: assistantName(senderId),
        role: "assistant",
        kind: "text",
        body: body,
        recipient: "all"
      };
      if (!client) {
        row.id = uid("msg");
        row.created_at = nowIso();
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const saved = await apiInsert("messages", row);
        applyRow("messages", saved);
        closeModal();
        if (state.room !== room) setRoom(room);
        else {
          state.stick = true;
          renderChat();
        }
        toast(assistantName(senderId) + " 답을 " + roomById(room).name + "에 올렸어요.");
      } catch (err) {
        if (submitBtn) submitBtn.disabled = false;
        toast("올리지 못했어요: " + (err.message || err));
      }
    });
  }

  /* ---------------------------------------------------------------- 비서 연결 안내 */

  function buildRelaySnippet(id, name) {
    const base = relayEndpoint();
    if (!base) {
      return "[이솔 비서실 · " + name + " 연결]\n연결 창구 주소가 아직 없어요. 비서실 화면에서 주소를 한 번 넣어주세요.";
    }

    const key = relayKey();
    const read = relayReadUrl();
    const sendExample = relayUrl({ action: "send", room: "boardroom", sender: id, body: "여기에 답 내용" });

    const head =
      "[이솔 비서실 · " + name + " 연결]\n" +
      "아래 주소로 이솔 비서실 방(📝 블로그·🎁 체험단·💬 라운지)의 최근 대화·비서 상태를 읽고, " +
      "네 이름(" + name + ")으로 답을 남길 수 있어.\n";
    const readBlock = "\n■ 읽기\n" + read + "\n";
    const tail =
      "\n※ 새 글만 읽으려면 주소 뒤에 &since=<마지막 메시지 id 또는 시간> 을 붙이면 그 뒤 글만 와(응답의 next_since).\n" +
      "※ 주소를 열 수 없는 앱이면, 답을 복사해서 비서실 화면 회의실 아래 [⇄ 답 옮기기]에서 '" + name +
      "'을 고르고 붙여넣으면 돼.\n※ 이 문구에는 열쇠가 들어 있어. 다른 사람에게 보내지 마.";

    if (id === "claude") {
      const enc = ' --data-urlencode ';
      return (
        head + readBlock +
        "\n■ 내 답 올리기 (터미널)\n" +
        'curl -s -G "' + base + '"' + enc + '"key=' + key + '"' + enc + '"action=send"' +
        enc + '"room=boardroom"' + enc + '"sender=claude"' + enc + '"body=보고 내용"\n' +
        tail
      );
    }

    return (
      head + readBlock +
      "\n■ 내 답 올리기 (URL 열기)\n" + sendExample + "\n" +
      "\n· body 뒤에 네 답을 URL 인코딩해서 넣으면 " + name + " 이름으로 말풍선이 올라가." +
      tail
    );
  }

  function renderRelaySnippet() {
    const pre = $("#relaySnippet");
    if (!pre) return;
    const a = assistantById(state.guideSender);
    pre.textContent = buildRelaySnippet(a.id, a.name);

    const warn = $("#relayWarn");
    if (warn) {
      const hasUrl = !!relayEndpoint();
      const hasKey = !!relayKey();
      warn.hidden = hasUrl && hasKey;
      warn.textContent = !hasUrl && !hasKey
        ? "연결 창구 주소와 열쇠를 넣으면 비서에게 줄 주소가 완성돼요."
        : !hasUrl
          ? "연결 창구 주소가 비어 있어요. Supabase 함수 주소를 넣어 주세요."
          : !hasKey
            ? "열쇠 칸이 비어 있어요. Supabase에 넣은 RELAY_KEY 값을 적어 주세요."
            : "";
    }
  }

  function highlightGuidePick(id) {
    state.guideSender = id;
    $$("#relayPicker .pick").forEach((btn) => {
      const on = btn.dataset.guideAssistant === id;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    renderRelaySnippet();
  }

  function openRelayGuide() {
    const assistants = sortedAssistants();
    if (assistants.length && !assistants.some((a) => a.id === state.guideSender)) {
      state.guideSender = assistants[0].id;
    }
    const pickChips = assistants
      .map((a) => {
        const on = a.id === state.guideSender;
        return (
          '<button type="button" class="pick' + (on ? " is-active" : "") + '" data-guide-assistant="' + esc(a.id) +
          '" aria-pressed="' + on + '">' + chipAvatar(a) + esc(a.name) + "</button>"
        );
      })
      .join("");

    openModal(
      "<h3>🔗 비서 연결 안내</h3>" +
        '<p class="modal-sub">피클·클로드·키티가 비서실을 읽고 답을 남기는 두 가지 길이에요.</p>' +

        '<div class="guide-step">' +
        '<div class="guide-step-head"><span class="guide-num">1</span>답 옮기기<span class="guide-tag">준비 없이 바로</span></div>' +
        '<p class="guide-text">다른 비서 앱에서 받은 답을 복사해 회의실 아래 <b>⇄ 답 옮기기</b>에 붙여넣으면, 고른 비서의 이름·얼굴로 말풍선이 올라가요. <b>어떤 앱이든 이 방법은 됩니다.</b></p>' +
        "</div>" +

        '<div class="guide-step">' +
        '<div class="guide-step-head"><span class="guide-num">2</span>연결 창구 주소·열쇠</div>' +
        '<p class="guide-text">한 번만 올려두면 비서들이 주소를 열어 회의실을 읽고 직접 답을 남길 수 있어요.</p>' +
        '<label class="field"><span>연결 창구 주소</span><input type="text" id="relayUrlInput" spellcheck="false" autocomplete="off" value="' +
        esc(relayEndpoint()) + '" placeholder="https://<프로젝트>.supabase.co/functions/v1/office-replay"></label>' +
        '<label class="field"><span>열쇠 (RELAY_KEY · 이 브라우저에만 저장)</span><input type="text" id="relayKeyInput" spellcheck="false" autocomplete="off" value="' +
        esc(relayKey()) + '" placeholder="Supabase에 넣은 RELAY_KEY 값"></label>' +
        '<p class="guide-note">아직 창구를 안 올렸다면 — Supabase 대시보드 → <b>Edge Functions</b> → 함수 <b>office-replay</b> → 저장소의 <b>supabase/functions/office-replay/index.ts</b> 전체를 붙여넣고 배포 → 시크릿에 <b>RELAY_KEY</b> 추가 → 함수의 <b>JWT 확인(Verify JWT)은 꺼 주세요</b>(열쇠가 대신 문을 지켜요).</p>' +
        "</div>" +

        '<div class="guide-step">' +
        '<div class="guide-step-head"><span class="guide-num">3</span>비서에게 붙여넣을 문구</div>' +
        '<div class="assistant-pick" id="relayPicker" role="group" aria-label="안내할 비서">' + pickChips + "</div>" +
        '<div class="copy-block"><span class="copy-label">붙여넣기용 문구' +
        '<button type="button" class="copy-btn" data-action="copy" data-copy="#relaySnippet">복사</button></span>' +
        '<pre id="relaySnippet"></pre></div>' +
        '<p class="guide-note">다른 비서에게 지시·회신할 때는 본문 맨 앞에 <b>@피클 · @클로드 · @키티</b> 멘션이 있어야 그 비서의 감시가 깨어나요. 받는 비서 칩을 고르면 이 멘션이 입력창에 자동으로 붙습니다.</p>' +
        '<p class="guide-note" id="relayWarn" hidden>열쇠 칸이 비어 있어요. 위에 RELAY_KEY 값을 넣으면 주소가 완성돼요.</p>' +
        "</div>" +

        '<div class="modal-actions"><button type="button" class="btn-ghost" data-action="invite-keys">🎟 AI별 초대 키</button>' +
        '<button type="button" class="btn-primary" data-action="close-modal">닫기</button></div>',
      "is-rose is-wide"
    );

    renderRelaySnippet();

    const urlInput = $("#relayUrlInput");
    const keyInput = $("#relayKeyInput");
    if (urlInput) {
      urlInput.addEventListener("input", () => {
        const value = urlInput.value.trim();
        writeStore(RELAY_URL_LS, value && value !== defaultRelayEndpoint() ? value : "");
        renderRelaySnippet();
      });
    }
    if (keyInput) {
      keyInput.addEventListener("input", () => {
        writeStore(RELAY_KEY_LS, keyInput.value.trim());
        renderRelaySnippet();
      });
    }
  }

  /* ---------------------------------------------------------------- 🎟 초대 키 */

  // 키 원문은 이 브라우저에만 둡니다. 서버(assistant_keys)에는 SHA-256 해시만 저장돼요.
  const INVITE_RAW_LS = "yisol-office.invite.keys";
  const INVITE_ROWS_LS = "yisol-office.invite.rows"; // 로컬 데모 모드용
  const INVITE_COLS =
    "id,assistant_id,assistant_name,note,key_prefix,status,room,rate_limit_per_min,use_count,last_used_at,created_at,revoked_at";
  const INVITE_PRESETS = [
    { name: "피클", id: "miu" },
    { name: "클로드", id: "claude" },
    { name: "키티", id: "kitty" }
  ];
  const INVITE_ROOMS = [
    { value: "boardroom", label: "📝 블로그" },
    { value: "command", label: "🎁 체험단" },
    { value: "lounge", label: "💬 라운지" },
    { value: "all", label: "세 방 모두" }
  ];
  const INVITE_RATES = [10, 30, 60, 120];

  function inviteRawStore() {
    try { return JSON.parse(readStore(INVITE_RAW_LS) || "{}") || {}; } catch (err) { return {}; }
  }

  function inviteRawKey(keyId) {
    return inviteRawStore()[keyId] || "";
  }

  function rememberInviteRaw(keyId, raw) {
    if (!keyId || !raw) return;
    const map = inviteRawStore();
    map[keyId] = raw;
    writeStore(INVITE_RAW_LS, JSON.stringify(map));
  }

  function inviteRowsDemo() {
    try { return JSON.parse(readStore(INVITE_ROWS_LS) || "[]") || []; } catch (err) { return []; }
  }

  function isMissingInviteTable(err) {
    if (!err) return false;
    const text = [err.message, err.details, err.hint, err.code].join(" ");
    return err.code === "PGRST205" || (/assistant_keys/.test(text) && /schema cache|does not exist|relation/i.test(text));
  }

  async function loadInviteRows() {
    if (client) {
      const res = await client.from("assistant_keys").select(INVITE_COLS).order("created_at", { ascending: false });
      if (res.error) throw guardAuthError(res.error);
      return res.data || [];
    }
    return inviteRowsDemo();
  }

  function inviteRoomLabel(room) {
    const found = INVITE_ROOMS.find((r) => r.value === room);
    return found ? found.label : "세 방 모두";
  }

  function invitePromptFor(row, raw) {
    const kit = window.InviteKit;
    const room = row.room || "boardroom";
    return kit.buildPrompt({
      name: row.assistant_name || row.assistant_id,
      id: row.assistant_id,
      endpoint: relayEndpoint(),
      key: raw,
      room: room,
      roomLabel: row.room ? inviteRoomLabel(row.room) : "세 방 모두(예: 📝 블로그 room=boardroom)",
      rateLimit: row.rate_limit_per_min || 30,
      since: new Date().toISOString()
    });
  }

  async function openInviteModal() {
    const kit = window.InviteKit;
    if (!kit) {
      toast("초대 도우미를 불러오지 못했어요. 새로고침한 뒤 다시 열어 주세요.");
      return;
    }

    let rows = [];
    let loadNote = "";
    try {
      rows = await loadInviteRows();
    } catch (err) {
      loadNote = isMissingInviteTable(err)
        ? "missing"
        : "초대 키 목록을 불러오지 못했어요: " + (err.message || err);
    }

    const rowsHtml = rows.length
      ? rows
          .map((r) => {
            const on = r.status === "active";
            const raw = inviteRawKey(r.id);
            const used = Number(r.use_count) || 0;
            const last = r.last_used_at ? fmtRelative(r.last_used_at) + " " + fmtTime(r.last_used_at) : "아직 안 씀";
            return (
              '<div class="invite-row' + (on ? "" : " is-off") + '">' +
              '<div class="invite-row-main">' +
              '<div class="invite-title"><b>' + esc(r.assistant_name || r.assistant_id) + "</b>" +
              '<span class="invite-badge ' + (on ? "is-on" : "is-off") + '">' + (on ? "켜짐" : "꺼짐") + "</span></div>" +
              '<div class="invite-sub">' + esc(r.assistant_id) + " · " + esc(r.key_prefix || "—") + "</div>" +
              '<div class="invite-sub">' + esc(inviteRoomLabel(r.room)) + " · 분당 " + (r.rate_limit_per_min || 30) + "회 · " +
              used + "회 사용 · " + esc(last) + "</div>" +
              "</div>" +
              '<div class="invite-row-btns">' +
              (raw ? '<button type="button" class="invite-mini" data-invite-prompt="' + esc(r.id) + '">초대문</button>' : "") +
              (on
                ? '<button type="button" class="invite-mini danger" data-invite-revoke="' + esc(r.id) + '">끄기</button>'
                : '<button type="button" class="invite-mini" data-invite-restore="' + esc(r.id) + '">다시 켜기</button>') +
              "</div></div>"
            );
          })
          .join("")
      : '<p class="invite-empty">아직 발급한 초대 키가 없어요. 아래에서 새 AI를 초대해 보세요.</p>';

    const presetChips =
      INVITE_PRESETS.map((p) => '<button type="button" class="pick" data-invite-preset="' + esc(p.id) + '">' + esc(p.name) + "</button>").join("") +
      '<button type="button" class="pick" data-invite-preset="">새 AI</button>';

    const roomOptions = INVITE_ROOMS.map((r) => '<option value="' + r.value + '">' + r.label + "</option>").join("");
    const rateOptions = INVITE_RATES.map(
      (n) => '<option value="' + n + '"' + (n === 30 ? " selected" : "") + ">분당 " + n + "회</option>"
    ).join("");

    const noticeHtml = state.inviteNotice
      ? '<p class="guide-note is-warn">' + esc(state.inviteNotice) + "</p>"
      : loadNote === "missing"
        ? '<p class="guide-note is-warn">초대 키 표가 아직 없어요 — Supabase SQL Editor에서 <b>supabase-schema-v2.sql</b> 을 실행하면 켜져요. 그때까지는 [🔗 연결 안내]의 공용 열쇠를 쓰세요.</p>'
        : loadNote
          ? '<p class="guide-note is-warn">' + esc(loadNote) + "</p>"
          : "";

    const promptHtml = state.inviteText
      ? '<div class="copy-block"><span class="copy-label">새 AI에게 붙여넣을 초대문' +
        '<button type="button" class="copy-btn" data-action="copy" data-copy="#inviteSnippet">복사</button></span>' +
        '<pre id="inviteSnippet">' + esc(state.inviteText) + "</pre></div>" +
        '<p class="guide-note">키 원문은 이 브라우저에만 있고, 다시 보려면 위 목록에서 [초대문]을 누르면 돼요. 다른 기기·브라우저에서는 원문이 안 보여요.</p>'
      : "";

    openModal(
      "<h3>🎟 AI 초대 키</h3>" +
        '<p class="modal-sub">비서마다 키를 따로 주고, 필요 없으면 끄면 돼요. 서버에는 키 원문이 아니라 해시만 저장됩니다.</p>' +
        noticeHtml +
        '<div class="guide-step">' +
        '<div class="guide-step-head"><span class="guide-num">1</span>발급한 키<span class="guide-tag">켜기 · 끄기</span></div>' +
        rowsHtml +
        "</div>" +
        '<div class="guide-step">' +
        '<div class="guide-step-head"><span class="guide-num">2</span>새 AI 초대하기</div>' +
        '<div class="assistant-pick" id="invitePresets" role="group" aria-label="초대할 AI">' + presetChips + "</div>" +
        '<form id="inviteForm">' +
        '<div class="field-row">' +
        '<label class="field"><span>이름</span><input type="text" id="inviteName" maxlength="24" placeholder="예: 제미나이" required /></label>' +
        '<label class="field"><span>id (영문·숫자·-)</span><input type="text" id="inviteId" maxlength="32" placeholder="비우면 자동" spellcheck="false" autocomplete="off" /></label>' +
        "</div>" +
        '<div class="field-row">' +
        '<label class="field"><span>쓸 수 있는 방</span><select id="inviteRoom">' + roomOptions + "</select></label>" +
        '<label class="field"><span>분당 호출 제한</span><select id="inviteRate">' + rateOptions + "</select></label>" +
        "</div>" +
        '<div class="modal-actions"><button type="submit" class="btn-primary">초대 키 만들기</button></div>' +
        "</form>" +
        "</div>" +
        promptHtml +
        '<div class="modal-actions"><button type="button" class="btn-ghost" data-action="close-modal">닫기</button></div>',
      "is-rose is-wide"
    );

    const presetWrap = $("#invitePresets");
    if (presetWrap) {
      presetWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-invite-preset]");
        if (!btn) return;
        $$(".pick", presetWrap).forEach((b) => {
          const on = b === btn;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", String(on));
        });
        const presetId = btn.dataset.invitePreset;
        const preset = INVITE_PRESETS.find((p) => p.id === presetId);
        const nameInput = $("#inviteName");
        const idInput = $("#inviteId");
        if (preset) {
          if (nameInput) nameInput.value = preset.name;
          if (idInput) idInput.value = preset.id;
        } else {
          if (nameInput) nameInput.value = "";
          if (idInput) idInput.value = "";
          if (nameInput) nameInput.focus();
        }
      });
    }

    const form = $("#inviteForm");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        createInviteKeyFromForm(form);
      });
    }
  }

  async function createInviteKeyFromForm(form) {
    const kit = window.InviteKit;
    if (!kit) return;

    const nameInput = $("#inviteName");
    const idInput = $("#inviteId");
    const roomSelect = $("#inviteRoom");
    const rateSelect = $("#inviteRate");

    const cleanName = nameInput ? nameInput.value.trim() : "";
    if (!cleanName) {
      toast("초대할 AI 이름을 적어 주세요.");
      if (nameInput) nameInput.focus();
      return;
    }

    const current = await loadInviteRows().catch(() => []);
    const taken = current.map((r) => String(r.assistant_id || ""));
    let senderId = idInput ? idInput.value.trim().toLowerCase() : "";
    if (senderId) {
      if (!/^[a-z0-9-]{1,32}$/.test(senderId)) {
        toast("id 는 영문 소문자·숫자·- 로 32자까지 쓸 수 있어요.");
        if (idInput) idInput.focus();
        return;
      }
      if (taken.indexOf(senderId) >= 0) {
        toast("이미 '" + senderId + "' 키가 있어요. 그 키를 끄고 새로 발급해 주세요.");
        return;
      }
    } else {
      senderId = kit.suggestId(cleanName, taken);
    }

    // 제외된 비서(뮤즈·챗지피티·키링·BrowserOS·요메이츠) id 는 새로 만들 수 없다(연결 창구도 403).
    if (RETIRED_ASSISTANTS.indexOf(senderId) >= 0) {
      toast("'" + senderId + "'는 비서실에서 제외된 비서예요. 이름이나 id 를 바꿔 주세요.");
      if (idInput) idInput.focus();
      return;
    }

    const roomValue = roomSelect ? roomSelect.value : "boardroom";
    const room = roomValue === "all" ? null : roomValue;
    const rate = Number(rateSelect ? rateSelect.value : 30) || 30;

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "만드는 중…";
    }

    try {
      const raw = kit.newKey();
      const row = {
        assistant_id: senderId,
        assistant_name: cleanName,
        note: "",
        key_hash: await kit.sha256Hex(raw),
        key_prefix: kit.maskKey(raw),
        status: "active",
        room: room,
        rate_limit_per_min: rate
      };

      let saved;
      if (client) {
        const res = await client.from("assistant_keys").insert(row).select().single();
        if (res.error) throw guardAuthError(res.error);
        saved = res.data;
      } else {
        saved = Object.assign(
          { id: uid("key"), created_at: nowIso(), use_count: 0, last_used_at: null, revoked_at: null },
          row
        );
        const demoRows = inviteRowsDemo();
        demoRows.unshift(saved);
        writeStore(INVITE_ROWS_LS, JSON.stringify(demoRows));
      }

      rememberInviteRaw(saved.id, raw);
      state.inviteKeyId = saved.id;
      state.inviteNotice = "";
      state.inviteText = invitePromptFor(saved, raw);
      await openInviteModal();
      toast(cleanName + " 초대 키를 만들었어요. 초대문을 복사해 그 AI에게 붙여넣으세요.");
    } catch (err) {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "초대 키 만들기";
      }
      toast(
        isMissingInviteTable(err)
          ? "초대 키 표가 아직 없어요 — supabase-schema-v2.sql 을 Supabase SQL Editor에서 실행해 주세요."
          : "키를 만들지 못했어요: " + (err.message || err)
      );
    }
  }

  async function showInvitePrompt(keyId) {
    const kit = window.InviteKit;
    if (!kit) return;

    const rows = await loadInviteRows().catch(() => []);
    const row = rows.find((r) => String(r.id) === String(keyId));
    if (!row) {
      toast("키를 찾지 못했어요. 목록을 다시 불러올게요.");
      await openInviteModal();
      return;
    }

    const raw = inviteRawKey(keyId);
    if (!raw) {
      state.inviteText = "";
      state.inviteNotice =
        "'" + (row.assistant_name || row.assistant_id) + "' 키의 원문은 이 브라우저에 남아 있지 않아요. 새 키를 발급하고 이 키는 꺼 주세요.";
      await openInviteModal();
      return;
    }

    state.inviteKeyId = keyId;
    state.inviteNotice =
      row.status === "active" ? "" : "이 키는 꺼져 있어요. 다시 켜거나 새 키를 발급한 뒤 초대문을 보내 주세요.";
    state.inviteText = invitePromptFor(row, raw);
    await openInviteModal();
  }

  async function setInviteStatus(keyId, next) {
    const rows = await loadInviteRows().catch(() => []);
    const row = rows.find((r) => String(r.id) === String(keyId));
    if (!row) {
      toast("키를 찾지 못했어요.");
      return;
    }

    const label = row.assistant_name || row.assistant_id;
    const patch = { status: next, revoked_at: next === "revoked" ? nowIso() : null };

    try {
      if (client) {
        const res = await client.from("assistant_keys").update(patch).eq("id", keyId);
        if (res.error) throw guardAuthError(res.error);
      } else {
        const demoRows = inviteRowsDemo();
        const target = demoRows.find((r) => String(r.id) === String(keyId));
        if (target) Object.assign(target, patch);
        writeStore(INVITE_ROWS_LS, JSON.stringify(demoRows));
      }

      state.inviteNotice =
        next === "revoked"
          ? label + " 키를 껐어요. 이 키로는 이제 읽지도 쓰지도 못해요."
          : label + " 키를 다시 켰어요.";
      await openInviteModal();
      toast(label + (next === "revoked" ? " 키를 껐어요." : " 키를 다시 켰어요."));
    } catch (err) {
      toast("키 상태를 바꾸지 못했어요: " + (err.message || err));
    }
  }

  /* ---------------------------------------------------------------- 모달 */

  function openModal(html, extraClass) {
    const root = $("#modalRoot");
    root.innerHTML =
      '<div class="modal-backdrop" data-modal-backdrop><div class="modal' + (extraClass ? " " + extraClass : "") +
      '" role="dialog" aria-modal="true">' + html + "</div></div>";
    const backdrop = root.firstElementChild;
    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop) closeModal();
    });
    const firstField = root.querySelector("input, textarea, select, button");
    if (firstField) setTimeout(() => firstField.focus(), 30);
  }

  function closeModal() {
    $("#modalRoot").innerHTML = "";
  }

  function confirmModal(title, text, onConfirm) {
    openModal(
      "<h3>" + esc(title) + '</h3><p class="modal-sub">' + esc(text) + "</p>" +
        '<div class="modal-actions"><button type="button" class="btn-ghost" data-action="close-modal">취소</button>' +
        '<button type="button" class="btn-primary danger" id="confirmYes">삭제</button></div>'
    );
    $("#confirmYes").addEventListener("click", () => {
      closeModal();
      onConfirm();
    });
  }

  /* ---------------------------------------------------------------- 이벤트 */

  function bindEvents() {
    document.addEventListener("click", onClick);

    const authForm = $("#authForm");
    if (authForm) authForm.addEventListener("submit", handleSignIn);

    const signOutBtn = $("#signoutBtn");
    if (signOutBtn) signOutBtn.addEventListener("click", handleSignOut);

    const composer = $("#composer");
    if (composer) {
      composer.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = $("#messageInput");
        const text = input.value;
        if (!text.trim()) {
          input.focus();
          return;
        }
        const target = state.recipient;
        resetComposer();
        sendMessage(text, target);
      });
    }

    const input = $("#messageInput");
    if (input) {
      input.addEventListener("input", () => autoGrow(input));
      input.addEventListener("keydown", (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const text = input.value;
          if (!text.trim()) return;
          const target = state.recipient;
          resetComposer();
          sendMessage(text, target);
        }
      });
    }

    const testBtn = $("#testBtn");
    if (testBtn) testBtn.addEventListener("click", runConnectionTest);

    const relayBtn = $("#relayBtn");
    if (relayBtn) relayBtn.addEventListener("click", openReplyModal);

    const relayGuideBtn = $("#relayGuideBtn");
    if (relayGuideBtn) relayGuideBtn.addEventListener("click", openRelayGuide);

    const inviteBtn = $("#inviteBtn");
    if (inviteBtn) {
      inviteBtn.addEventListener("click", () => {
        state.inviteNotice = "";
        openInviteModal();
      });
    }

    const chatScroll = $("#chatScroll");
    if (chatScroll) {
      chatScroll.addEventListener("scroll", () => {
        state.stick = chatScroll.scrollHeight - chatScroll.scrollTop - chatScroll.clientHeight < 90;
      });
    }

    const badge = $("#connBadge");
    if (badge) badge.addEventListener("click", () => toast(badge.title));

    // 다른 탭에서 글이 올라오거나 읽으면(데모 모드) 바로 맞춰 그린다.
    window.addEventListener("storage", (e) => {
      if (client || !e || e.key !== LS_KEY) return;
      const saved = loadLocal();
      if (!saved) return;
      db.messages = saved.messages;
      db.tasks = saved.tasks;
      db.assistants = saved.assistants;
      db.memos = saved.memos;
      renderAll();
    });

    // 폰을 다시 켜거나 다른 앱에서 돌아오면, 보고 있는 방의 새 글은 읽은 것으로 넘긴다.
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      markRoomRead(state.room);
      renderRoomTabs();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });
  }

  function autoGrow(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }

  async function onClick(e) {
    const roomBtn = e.target.closest("[data-room]");
    if (roomBtn) {
      setRoom(roomBtn.dataset.room);
      return;
    }

    const recipientBtn = e.target.closest("#recipients [data-recipient]");
    if (recipientBtn) {
      state.recipient = recipientBtn.dataset.recipient;
      renderRecipients();
      // 칩을 고르면 입력창 맨 앞에 @멘션이 따라 들어간다(본문은 유지).
      applyMentionToInput(state.recipient);
      return;
    }

    // ⇄ 답 옮기기 — 보낸 비서 고르기
    const replyPick = e.target.closest("[data-reply-sender]");
    if (replyPick) {
      const wrap = replyPick.parentNode;
      if (wrap) {
        $$(".pick", wrap).forEach((btn) => {
          const on = btn === replyPick;
          btn.classList.toggle("is-active", on);
          btn.setAttribute("aria-pressed", String(on));
        });
      }
      return;
    }

    // 🔗 비서 연결 안내 — 안내할 비서 고르기
    const guidePick = e.target.closest("[data-guide-assistant]");
    if (guidePick) {
      highlightGuidePick(guidePick.dataset.guideAssistant);
      return;
    }

    // 🎟 초대 키 — 초대문 보기 / 끄기 / 다시 켜기
    const invitePromptBtn = e.target.closest("[data-invite-prompt]");
    if (invitePromptBtn) {
      await showInvitePrompt(invitePromptBtn.dataset.invitePrompt);
      return;
    }

    const inviteRevokeBtn = e.target.closest("[data-invite-revoke]");
    if (inviteRevokeBtn) {
      await setInviteStatus(inviteRevokeBtn.dataset.inviteRevoke, "revoked");
      return;
    }

    const inviteRestoreBtn = e.target.closest("[data-invite-restore]");
    if (inviteRestoreBtn) {
      await setInviteStatus(inviteRestoreBtn.dataset.inviteRestore, "active");
      return;
    }

    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const id = actionEl.dataset.id;

    if (action === "close-modal") {
      closeModal();
      return;
    }

    if (action === "relay-guide") {
      state.inviteNotice = "";
      openRelayGuide();
      return;
    }

    if (action === "invite-keys") {
      state.inviteNotice = "";
      await openInviteModal();
      return;
    }

    if (action === "copy") {
      const selector = actionEl.dataset.copy;
      const target = selector ? $(selector) : null;
      if (!target) return;
      const text = target.tagName === "INPUT" ? target.value : target.textContent;
      const copied = await copyText(text);
      toast(copied ? "복사했어요. 비서 앱에 붙여넣으세요." : "복사가 안 됐어요. 문구를 길게 눌러 직접 복사해 주세요.");
      return;
    }

    if (action === "retry-load") {
      await loadOffice();
      return;
    }
  }

  /* ---------------------------------------------------------------- 시작 */

  async function init() {
    const hasRemote =
      typeof CFG.SUPABASE_URL === "string" &&
      /^https?:\/\//.test(CFG.SUPABASE_URL.trim()) &&
      typeof CFG.SUPABASE_ANON_KEY === "string" &&
      CFG.SUPABASE_ANON_KEY.trim().length > 20;

    bindEvents();

    // Supabase를 안 쓰는 로컬 데모 모드: 로그인 없이 바로 연다.
    if (!hasRemote) {
      useLocalData();
      roomReadAt = loadRoomReadAt();
      primeRoomReadAt();
      state.ready = true;
      state.conn = "demo";
      state.auth = "off";
      renderAll();
      return;
    }

    // Supabase 모드: 로그인 전에는 비서실을 가리고(로컬 샘플 데이터도 보이지 않게)
    // 로그인 화면만 보여준다.
    state.conn = "connecting";
    state.auth = "checking";
    document.body.classList.add("is-locked");
    const gate = $("#authGate");
    if (gate) gate.hidden = false;
    setAuthBusy(true, "연결 확인 중…");
    renderAll();

    try {
      await withTimeout(bootstrapRemote(), 15000, "Supabase 응답이 없어요.");
    } catch (err) {
      connectAborted = true;
      state.conn = "error";
      showAuthGate(loginErrorMessage(err));
      console.warn("[이솔 비서실] Supabase 연결 실패:", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
