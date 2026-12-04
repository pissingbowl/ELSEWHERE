-- Push notifications for nods (the iPhone app). NOT APPLIED. Branch ios; apply once the app is on TestFlight.
--
-- 1. device_tokens: one row per phone that allowed notifications. Erased with the account (on delete cascade).
-- 2. save_device_token(token, platform): the app calls it after iOS hands over a token.
-- 3. The push-nod edge function sends the notification. Wire it up with two Database Webhooks in the Supabase
--    dashboard (Database > Webhooks), both "Insert" events, both calling the push-nod function with the header
--    x-push-secret set to the PUSH_HOOK_SECRET secret: one on public.nods, one on public.live_nods.
--    docs/IOS.md has the steps.

create table if not exists public.device_tokens (
  token text primary key check (char_length(token) between 32 and 200),
  walker_id uuid not null references public.walkers(id) on delete cascade,
  platform text not null default 'ios' check (platform in ('ios')),
  updated_at timestamptz not null default now()
);
create index if not exists device_tokens_walker on public.device_tokens (walker_id);
alter table public.device_tokens enable row level security;
revoke all on public.device_tokens from public, anon, authenticated;

-- A token moves with the phone: if another account signs in on it, the token follows the new account.
create or replace function public.save_device_token(token text, platform text default 'ios')
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.walkers where id = uid) then raise exception 'no walker'; end if;
  insert into public.device_tokens (token, walker_id, platform, updated_at)
  values (save_device_token.token, uid, coalesce(save_device_token.platform, 'ios'), now())
  on conflict (token) do update set walker_id = excluded.walker_id, platform = excluded.platform, updated_at = now();
  -- One phone per walker is plenty for nods; keep the five newest in case they switch phones.
  delete from public.device_tokens d where d.walker_id = uid and d.token not in
    (select t.token from public.device_tokens t where t.walker_id = uid order by t.updated_at desc limit 5);
end;
$$;
revoke all on function public.save_device_token(text, text) from public, anon;
grant execute on function public.save_device_token(text, text) to authenticated;
