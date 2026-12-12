-- Blitzee: privileges + row level policies for the ride flow.
-- Run this in Supabase → SQL Editor. The publishable/anon key used by the app
-- currently gets "permission denied for table rides" (code 42501), so the
-- rider booking, driver console and live tracking all fail until this runs.

grant usage on schema public to anon, authenticated;

grant select, insert, update on public.rides to anon, authenticated;
grant select, insert, update on public.drivers to anon, authenticated;
grant select, insert on public.safety_alerts to anon, authenticated;

alter table public.rides enable row level security;
alter table public.drivers enable row level security;
alter table public.safety_alerts enable row level security;

-- Rides: any rider may create a request, any driver may see and update it.
drop policy if exists "rides readable by everyone" on public.rides;
create policy "rides readable by everyone"
  on public.rides for select
  to anon, authenticated
  using (true);

drop policy if exists "rides insertable by rider" on public.rides;
create policy "rides insertable by rider"
  on public.rides for insert
  to anon, authenticated
  with check (true);

drop policy if exists "rides updatable by driver" on public.rides;
create policy "rides updatable by driver"
  on public.rides for update
  to anon, authenticated
  using (true)
  with check (true);

-- Drivers: readable and updatable by the console.
drop policy if exists "drivers readable by everyone" on public.drivers;
create policy "drivers readable by everyone"
  on public.drivers for select
  to anon, authenticated
  using (true);

drop policy if exists "drivers updatable by console" on public.drivers;
create policy "drivers updatable by console"
  on public.drivers for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "drivers insertable by console" on public.drivers;
create policy "drivers insertable by console"
  on public.drivers for insert
  to anon, authenticated
  with check (true);

-- Safety alerts: written by the driver app during an off-route event.
drop policy if exists "alerts readable by everyone" on public.safety_alerts;
create policy "alerts readable by everyone"
  on public.safety_alerts for select
  to anon, authenticated
  using (true);

drop policy if exists "alerts insertable by driver" on public.safety_alerts;
create policy "alerts insertable by driver"
  on public.safety_alerts for insert
  to anon, authenticated
  with check (true);

-- Live updates (driver position, status changes) need the table in the
-- realtime publication.
do $$
begin
  alter publication supabase_realtime add table public.rides;
exception
  when duplicate_object then null;
end $$;
