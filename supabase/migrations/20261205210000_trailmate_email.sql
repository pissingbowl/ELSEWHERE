-- One email when a Trailmate arrives, for walkers who ask for it.
-- The walker switches it on in Settings once their account has a real email. When a pair is made, a row is queued
-- for each side that asked, carrying only the other walker's trail name. The notify edge function sends it and marks it sent.
-- The address itself is read from auth.users at send time and never copied into the queue.

alter table public.walkers add column if not exists notify_pair boolean not null default false;

create table if not exists private.mail_out (
  id bigserial primary key,
  walker_id uuid not null references public.walkers(id) on delete cascade,
  trail_name text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  tries int not null default 0
);
create index if not exists mail_out_unsent on private.mail_out (created_at) where sent_at is null;
revoke all on private.mail_out from public, anon, authenticated;

create or replace function private.queue_trailmate_mail()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into private.mail_out (walker_id, trail_name)
    select w.id, case when w.id = new.a then new.b_name else new.a_name end
    from public.walkers w
    join auth.users u on u.id = w.id
    where w.id in (new.a, new.b)
      and w.notify_pair
      and u.email is not null
      and u.email not like '%@walkers.elsewhere.invalid';
  return new;
end;
$$;

drop trigger if exists queue_trailmate_mail on public.pairs;
create trigger queue_trailmate_mail after insert on public.pairs
  for each row execute function private.queue_trailmate_mail();

-- Switch the email on or off. It can only be on for an account with a real email address.
create or replace function public.set_notify_pair(on_notify boolean)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  addr text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select email into addr from auth.users where id = uid;
  if coalesce(on_notify, false) and (addr is null or addr like '%@walkers.elsewhere.invalid') then
    raise exception 'no email on this account';
  end if;
  update public.walkers set notify_pair = coalesce(on_notify, false) where id = uid;
  return coalesce(on_notify, false);
end;
$$;
revoke all on function public.set_notify_pair(boolean) from public, anon;
grant execute on function public.set_notify_pair(boolean) to authenticated;

create or replace function public.notify_pair_setting()
returns boolean
language sql
security definer
set search_path to ''
stable
as $$
  select coalesce((select notify_pair from public.walkers where id = auth.uid()), false);
$$;
revoke all on function public.notify_pair_setting() from public, anon;
grant execute on function public.notify_pair_setting() to authenticated;

-- For the notify edge function (service role only): the unsent mail with its address, and marking it done.
create or replace function private.mail_due(max_rows int default 20)
returns table (id bigint, email text, trail_name text)
language sql
security definer
set search_path to ''
as $$
  select m.id, u.email, m.trail_name
  from private.mail_out m
  join auth.users u on u.id = m.walker_id
  where m.sent_at is null and m.tries < 5 and m.created_at > now() - interval '2 days'
  order by m.created_at
  limit max_rows;
$$;

create or replace function public.mail_mark(mail_id bigint, ok boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  update private.mail_out set sent_at = case when ok then now() else sent_at end, tries = tries + 1 where id = mail_id;
  -- Sent mail rows are only kept a week.
  delete from private.mail_out where sent_at < now() - interval '7 days' or created_at < now() - interval '7 days';
end;
$$;

create or replace function public.mail_due_rows(max_rows int default 20)
returns table (id bigint, email text, trail_name text)
language sql
security definer
set search_path to ''
as $$ select * from private.mail_due(max_rows); $$;

revoke all on function public.mail_due_rows(int) from public, anon, authenticated;
revoke all on function public.mail_mark(bigint, boolean) from public, anon, authenticated;
grant execute on function public.mail_due_rows(int) to service_role;
grant execute on function public.mail_mark(bigint, boolean) to service_role;
revoke all on function private.mail_due(int) from public, anon, authenticated;
revoke all on function private.queue_trailmate_mail() from public, anon, authenticated;
