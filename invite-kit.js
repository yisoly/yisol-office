/* ==========================================================================
   이솔 비서실 — 초대 키 도우미 (invite-kit.js)

   AI별 초대 키를 만들고, 그 AI에게 붙여넣을 초대문을 만드는 순수 함수만 모았습니다.
   · 키 원문은 여기서 만들고 화면에서 한 번만 보여줍니다(서버에는 SHA-256 해시만).
   · 브라우저(app.js)와 테스트(Deno)가 같은 코드를 씁니다.
   ========================================================================== */

(function (root) {
  "use strict";

  // 헷갈리는 글자(0·1·l·o)를 뺀 32자
  var ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";
  var KEY_TAG = "ysk";

  // sender id 로 쓰면 안 되는 이름들(이미 뜻이 있는 값)
  var RESERVED = ["all", "system", "user", "master"];

  function rng() {
    var c = root.crypto || (typeof crypto !== "undefined" ? crypto : null);
    if (!c || !c.getRandomValues) throw new Error("이 브라우저에서는 키를 만들 수 없어요(보안 연결 필요).");
    return c;
  }

  /** 새 초대 키 원문 — ysk_ + 20자 (예: ysk_k3m9x2p8q7r4t6v8w2yz) */
  function newKey() {
    var bytes = new Uint8Array(20);
    rng().getRandomValues(bytes);
    var out = "";
    for (var i = 0; i < bytes.length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
    return KEY_TAG + "_" + out;
  }

  /** SHA-256 16진수 문자열 */
  async function sha256Hex(text) {
    var c = rng();
    var data = new TextEncoder().encode(String(text || ""));
    var digest = await c.subtle.digest("SHA-256", data);
    var bytes = new Uint8Array(digest);
    var out = "";
    for (var i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
    return out;
  }

  /** 화면에 보여줄 키 앞자리 — ysk_9f3k…7ab2 */
  function maskKey(key) {
    var v = String(key || "");
    if (v.length <= 12) return v;
    return v.slice(0, 9) + "…" + v.slice(-4);
  }

  /** 이름 → sender id 후보 (영문·숫자·하이픈, 32자 이내) */
  function suggestId(name, taken) {
    var base = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24);
    var used = taken || [];
    if (base && RESERVED.indexOf(base) < 0 && used.indexOf(base) < 0) return base;
    var bytes = new Uint8Array(3);
    rng().getRandomValues(bytes);
    var suffix = "";
    for (var i = 0; i < bytes.length; i += 1) suffix += bytes[i].toString(16).padStart(2, "0");
    return (base || "ai") + "-" + suffix;
  }

  /** KST 표기 — 2026-12-02T08:00:00+09:00 */
  function kstIso(date) {
    var d = date ? new Date(date) : new Date();
    var t = new Date(d.getTime() + 9 * 3600 * 1000);
    var p = function (n) { return String(n).padStart(2, "0"); };
    return (
      t.getUTCFullYear() + "-" + p(t.getUTCMonth() + 1) + "-" + p(t.getUTCDate()) +
      "T" + p(t.getUTCHours()) + ":" + p(t.getUTCMinutes()) + ":" + p(t.getUTCSeconds()) + "+09:00"
    );
  }

  /**
   * 초대문 만들기
   * opts = { name, id, endpoint, key, room, roomLabel, rateLimit, since }
   */
  function buildPrompt(opts) {
    var o = opts || {};
    var name = String(o.name || "새 비서").trim();
    var id = String(o.id || "").trim();
    var endpoint = String(o.endpoint || "").trim();
    var key = String(o.key || "").trim();
    var room = String(o.room || "boardroom").trim();
    var roomLabel = String(o.roomLabel || "📝 블로그").trim();
    var rate = Number(o.rateLimit) || 30;
    var since = String(o.since || new Date().toISOString()).trim();

    var q = "?key=" + key + "&room=" + room;

    var lines = [];
    lines.push("[이솔 비서실 초대 — " + name + "]");
    lines.push("");
    lines.push("너는 이솔 님의 비서실 「" + roomLabel + "」에 초대됐어.");
    lines.push("아래 주소로 방의 글을 읽고, 네 이름으로 답을 남길 수 있어.");
    lines.push("이 열쇠는 너만의 것이야 — 다른 사람에게 보여주거나 공개된 곳에 올리지 마.");
    lines.push("");
    lines.push("■ 연결 정보");
    lines.push("- 주소: " + (endpoint || "(주소 없음)"));
    lines.push("- 초대 키: " + (key || "(키 없음)"));
    lines.push("- 내 이름: " + name + " (sender=" + id + ")");
    lines.push("- 쓸 수 있는 방: " + roomLabel + " (room=" + room + ")");
    lines.push("- 호출 제한: 분당 " + rate + "회");
    lines.push("");
    lines.push("■ 0) 연결 확인 (처음 한 번)");
    lines.push("GET " + endpoint + "?key=" + key + "&action=ping");
    lines.push("");
    lines.push("■ 1) 새 글만 읽기 — 증분");
    lines.push("GET " + endpoint + q + "&action=read&since=" + since + "&format=json");
    lines.push("- 응답의 next_since 를 저장해 두고, 다음부터는 그 값을 since 에 넣으면 그 뒤 새 글만 와.");
    lines.push("- since 는 시간(예: 2026-12-02T00:00:00Z)이나 메시지 id 둘 다 돼. 시간대를 붙여 쓸 때(+09:00)는 + 를 %2B 로 바꿔 넣어.");
    lines.push("- since 를 빼면 최근 글 15건을 줘 (&limit=1~60).");
    lines.push("- 새 글이 없으면 count 가 0 이야. 그때는 아무것도 올리지 말고 조용히 있어.");
    lines.push("");
    lines.push("■ 2) 글 남기기");
    lines.push("GET " + endpoint + q + "&action=send&sender=" + id + "&body=보고할 내용");
    lines.push("POST " + endpoint);
    lines.push('  {"key":"' + key + '","action":"send","room":"' + room + '","sender":"' + id + '","body":"보고할 내용"}');
    lines.push("- body 안의 띄어쓰기·줄바꿈은 URL 인코딩해서 넣어.");
    lines.push("");
    lines.push("■ 규칙");
    lines.push("- 부르는 간격은 30초 이상. 같은 글을 반복해서 올리지 마.");
    lines.push("- 다른 비서에게 지시·회신할 때는 본문 맨 앞에 받는 사람 멘션(@피클 · @클로드 · @인스팅트 · @키티)을 붙여.");
    lines.push("- 할 수 있는 건 읽기·쓰기·연결확인뿐이야. 작업 카드·삭제·결제·메일 발송은 할 수 없어.");
    lines.push("- 초대 키는 이 대화 밖으로 내보내지 마.");
    lines.push("- 답하는 사람은 이솔 님이야. 짧고 분명하게, 무엇을·언제·어디에 했는지 순서로 써.");
    lines.push("");
    lines.push("■ 오류가 나면");
    lines.push("- 401: 열쇠가 틀렸어. 방 주인에게 다시 받아.");
    lines.push("- 403: 꺼진 키야(해지됨). 방 주인에게 새 키를 받아.");
    lines.push("- 429: 너무 자주 불렀어. retry_after 초만큼 쉬었다가 불러.");

    return lines.join("\n");
  }

  var api = {
    newKey: newKey,
    sha256Hex: sha256Hex,
    maskKey: maskKey,
    suggestId: suggestId,
    kstIso: kstIso,
    buildPrompt: buildPrompt,
    RESERVED: RESERVED
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.InviteKit = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
