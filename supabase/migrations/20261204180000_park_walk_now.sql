-- Walk now is parked (Charlie, Dec 4). The app no longer calls these, so nobody can start,
-- join or nod on a live walk from outside the app either. Tables and functions stay in place
-- so Walk now can come back by granting execute to authenticated again.
-- Not applied yet: apply this when the park-walk-now branch ships to main. The nightly retention
-- cleanup (20261204170000) stays on; it only erases old preview test walks.
revoke execute on function public.walk_now_start(text), public.walk_now_beat(int, text), public.walk_now_rematch(text),
  public.walk_now_nod(bigint, text), public.walk_now_recorded(text), public.walk_now_end(int, text),
  public.walk_now_share(bigint, boolean), public.walk_now_status() from authenticated;
