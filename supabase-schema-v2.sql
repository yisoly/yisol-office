-- ============================================================================
-- 이솔 비서실 — v2 추가분: AI별 초대 키 표 (assistant_keys)
--   2026-12-02 · office-replay v2 와 함께 쓰는 표입니다.
--
-- 사용법
--   Supabase 대시보드 → SQL Editor → 아래 전체를 붙여넣고 Run
--   (여러 번 실행해도 안전합니다. 기존 표·데이터는 건드리지 않습니다.)
--
-- 이 표에 들어가는 것
--   · 키 원문은 저장하지 않습니다. 브라우저에서 SHA-256 으로 바꾼 해시만 저장합니다.
--   · 키마다 쓸 수 있는 방(room)과 분당 호출 제한(rate_limit_per_min)을 정합니다.
--   · status 를 'revoked' 로 바꾸면 그 키는 즉시 막힙니다(끄기).
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.assistant_keys (
  id                 uuid primary key default gen_random_uuid(),
  assistant_id       text not null,                        -- 예: instinct, claude (2026-12-02 키링·browseros·yomates, 2026-12-03 뮤즈·챗지피티 제외)
  assistant_name     text not null default '',             -- 표시명. 예: 인스팅트, 클로드
  note               text not null default '',              -- 방 주인 메모
  key_hash           text not null unique,                  -- SHA-256 16진수 (원문 없음)
  key_prefix         text not null default '',              -- 화면에 보여줄 앞자리 (예: ysk_ab12…)
  status             text not null default 'active' check (status in ('active', 'revoked')),
  room               text check (room is null or room in ('boardroom', 'threads', 'command', 'lounge')),
  rate_limit_per_min integer not null default 30 check (rate_limit_per_min between 1 and 600),
  use_count          integer not null default 0,
  last_used_at       timestamptz,
  created_at         timestamptz not null default now(),
  revoked_at         timestamptz
);

-- 이미 만들어 둔 경우에도 컬럼이 빠지지 않게 보강 (멱등)
alter table public.assistant_keys add column if not exists assistant_name     text not null default '';
alter table public.assistant_keys add column if not exists note               text not null default '';
alter table public.assistant_keys add column if not exists key_prefix         text not null default '';
alter table public.assistant_keys add column if not exists status             text not null default 'active';
alter table public.assistant_keys add column if not exists room               text;
alter table public.assistant_keys add column if not exists rate_limit_per_min integer not null default 30;
alter table public.assistant_keys add column if not exists use_count          integer not null default 0;
alter table public.assistant_keys add column if not exists last_used_at       timestamptz;
alter table public.assistant_keys add column if not exists revoked_at         timestamptz;

-- 2026-12-04 방 주제 분리 — threads(🧵 스레드) 방이 허용 목록에 없으면 다시 건다(멱등).
alter table public.assistant_keys drop constraint if exists assistant_keys_room_check;
alter table public.assistant_keys add constraint assistant_keys_room_check
  check (room is null or room in ('boardroom', 'threads', 'command', 'lounge'));

create unique index if not exists assistant_keys_hash_idx on public.assistant_keys (key_hash);
create index if not exists assistant_keys_status_idx on public.assistant_keys (status, created_at desc);

-- ---------------------------------------------------------------------------
-- 권한: anon 은 전부 회수, 로그인한 방 주인과 창구(service_role)만
-- ---------------------------------------------------------------------------
alter table public.assistant_keys enable row level security;

revoke all on table public.assistant_keys from anon;
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.assistant_keys to service_role;
grant select, insert, update, delete on table public.assistant_keys to authenticated;

drop policy if exists "assistant_keys read"   on public.assistant_keys;
drop policy if exists "assistant_keys write"  on public.assistant_keys;
drop policy if exists "assistant_keys update" on public.assistant_keys;
drop policy if exists "assistant_keys delete" on public.assistant_keys;
create policy "assistant_keys read"   on public.assistant_keys for select to authenticated using (auth.role() = 'authenticated');
create policy "assistant_keys write"  on public.assistant_keys for insert to authenticated with check (auth.role() = 'authenticated');
create policy "assistant_keys update" on public.assistant_keys for update to authenticated using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "assistant_keys delete" on public.assistant_keys for delete to authenticated using (auth.role() = 'authenticated');

-- 확인용: 실행 뒤 아래 한 줄의 결과가 0 이면 정상입니다(아직 발급 전).
-- select count(*) from public.assistant_keys;
