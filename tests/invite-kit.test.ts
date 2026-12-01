/**
 * invite-kit.js 단위 테스트
 *   실행: deno test --allow-read tests/invite-kit.test.ts
 */
import "../invite-kit.js";

const Kit = (globalThis as Record<string, any>).InviteKit;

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

Deno.test("초대 키 도우미", async () => {
  // 키 모양
  const k1 = Kit.newKey();
  const k2 = Kit.newKey();
  ok("키는 ysk_ + 20자", /^ysk_[0-9a-z]{20}$/.test(k1), k1);
  ok("키는 매번 다르다", k1 !== k2);
  ok("헷갈리는 글자(0·1·l·o) 없음", !/[01lo]/.test(k1.slice(4)), k1);

  // 해시 — 알려진 값과 비교
  ok(
    "SHA-256('abc') 알려진 값",
    (await Kit.sha256Hex("abc")) === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    await Kit.sha256Hex("abc"),
  );
  ok("해시는 64자 16진수", /^[0-9a-f]{64}$/.test(await Kit.sha256Hex(k1)));

  // 표시용 마스킹
  ok("마스킹은 앞 9자 + … + 뒤 4자", Kit.maskKey("ysk_abcd1234efgh5678") === "ysk_abcd1…5678", Kit.maskKey("ysk_abcd1234efgh5678"));

  // id 제안
  ok("영문 이름은 그대로 id", Kit.suggestId("BrowserOS", []) === "browseros", Kit.suggestId("BrowserOS", []));
  ok("한글 이름은 ai- 로 시작", /^ai-[0-9a-f]{6}$/.test(Kit.suggestId("요메이츠", [])), Kit.suggestId("요메이츠", []));
  ok("이미 쓰는 id 는 피한다", Kit.suggestId("요메이츠", ["ai-", "요메이츠"]).startsWith("ai-"));
  ok("예약어는 id 로 안 쓴다", Kit.suggestId("system", []) !== "system", Kit.suggestId("system", []));

  // KST 표기
  const iso = Kit.kstIso(new Date("2026-12-02T00:00:00Z"));
  ok("KST 표기", iso === "2026-12-02T09:00:00+09:00", iso);

  // 초대문
  const text = Kit.buildPrompt({
    name: "요메이츠",
    id: "yomates",
    endpoint: "https://x.supabase.co/functions/v1/office-replay",
    key: "ysk_abcdefghij1234567890",
    room: "boardroom",
    roomLabel: "대회의실",
    rateLimit: 30,
    since: "2026-12-02T08:00:00+09:00",
  });
  const need = [
    "이솔 비서실 초대 — 요메이츠",
    "https://x.supabase.co/functions/v1/office-replay",
    "ysk_abcdefghij1234567890",
    "sender=yomates",
    "room=boardroom",
    "action=ping",
    "action=read",
    "since=2026-12-02T08:00:00+09:00",
    "next_since",
    "action=send",
    '"action":"send"',
    "분당 30회",
    "401",
    "403",
    "429",
    "다른 사람에게 보여주거나",
  ];
  need.forEach((piece) => ok("초대문에 '" + piece + "' 포함", text.includes(piece)));

  ok("초대문에 결제·발송 금지 안내", text.includes("결제") && text.includes("발송"));
  ok("초대문 줄 수가 충분", text.split("\n").length > 20, String(text.split("\n").length));

  console.log("");
  console.log("PASS " + pass + " / FAIL " + failures.length);
  if (failures.length) throw new Error("invite-kit 테스트 실패 " + failures.length + "건");
});
