-- ============================================================================
-- 이솔 비서실 — 2026-12-04 방 주제 분리 (네 방)
--   Supabase 대시보드 → SQL Editor → 아래 전체를 붙여넣고 Run (한 번이면 됩니다)
--
--   바뀌는 것: messages · assistant_keys 의 room 허용 목록에 threads(🧵 스레드) 추가
--     boardroom(📝 블로그) · threads(🧵 스레드) · command(🎁 체험단) · lounge(💬 라운지)
--
--   지금 DB 에는 아래 두 CHECK 제약이 걸려 있어서, 이걸 고치지 않으면
--   threads 방에 글을 쓰는 순간 23514(check_violation) 로 거절됩니다.
--     · messages_room_check
--     · assistant_keys_room_check
--
--   여러 번 실행해도 안전합니다(drop ... if exists → add).
-- ============================================================================

-- ① 글 표
alter table public.messages drop constraint if exists messages_room_check;
alter table public.messages add constraint messages_room_check
  check (room in ('boardroom', 'threads', 'command', 'lounge'));

-- ② 초대 키 표 (room 이 null 이면 '모든 방' 이라는 뜻)
alter table public.assistant_keys drop constraint if exists assistant_keys_room_check;
alter table public.assistant_keys add constraint assistant_keys_room_check
  check (room is null or room in ('boardroom', 'threads', 'command', 'lounge'));

-- 확인용: 아래 결과가 두 줄 모두 threads 를 포함하면 정상입니다.
-- select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--  where conrelid in ('public.messages'::regclass, 'public.assistant_keys'::regclass)
--    and conname in ('messages_room_check', 'assistant_keys_room_check');
