-- Blitzee backend. Replaces grants.sql. Try on a staging project first.
-- Run the whole file in Supabase → SQL Editor. It is a single transaction:
-- if any statement fails, nothing is applied.
begin;
do $$ begin
  if (select count(*) from information_schema.columns where table_schema='public' and column_name='id'
      and table_name in ('rides','drivers') and data_type='uuid') <> 2
  then raise exception 'This script expects uuid ids on rides and drivers'; end if;
end $$;

-- Tables
create table if not exists profiles(
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default 'Rider', phone text, created_at timestamptz default now());
insert into profiles(id) select id from auth.users on conflict do nothing;

alter table drivers
  add column if not exists user_id uuid unique references auth.users,
  add column if not exists name text,
  add column if not exists vehicle_number text,
  add column if not exists vehicle_type text default 'auto',
  add column if not exists approved boolean not null default false,
  add column if not exists is_online boolean not null default false,
  add column if not exists reliability_score numeric default 100,
  add column if not exists cancellations int default 0,
  add column if not exists total_rides int default 0;
alter table rides
  add column if not exists rider_id uuid references auth.users,
  add column if not exists cancel_reason text,
  add column if not exists created_at timestamptz default now();
alter table rides drop column if exists pin;
-- CO2 saved (kg) vs a solo petrol car, written by book_ride(). Idempotent, so
-- re-running this file never breaks an existing table.
alter table rides add column if not exists co2_saved_kg numeric;
alter table safety_alerts add column if not exists created_at timestamptz default now();

create table if not exists ride_pins(ride_id uuid primary key references rides on delete cascade,
  pin text not null, attempts int not null default 0);
create table if not exists saved_places(id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  label text not null, name text not null, lat float8 not null, lng float8 not null);
create table if not exists emergency_contacts(id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, phone text not null);
create table if not exists ratings(ride_id uuid references rides on delete cascade,
  from_user uuid default auth.uid() references auth.users on delete cascade,
  stars int not null check (stars between 1 and 5), comment text,
  primary key(ride_id, from_user));
create table if not exists messages(id bigint generated always as identity primary key,
  ride_id uuid not null references rides on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users,
  body text not null check (char_length(body) between 1 and 500), created_at timestamptz default now());
create table if not exists support_tickets(id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ride_id uuid references rides, subject text not null, body text not null,
  status text not null default 'open', created_at timestamptz default now());

-- Helpers (security definer avoids recursive policies)
create or replace function my_driver_id() returns uuid language sql stable security definer set search_path=public
as $$ select id from drivers where user_id = auth.uid() and approved $$;
create or replace function in_ride(r uuid) returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from rides where id=r and (rider_id=auth.uid() or driver_id=my_driver_id())) $$;

-- ev_auto / ev_cab dispatch to the same driver class as auto / cab, so an EV
-- booking still reaches the petrol drivers already registered in the app.
create or replace function vehicle_class(p_type text) returns text language sql immutable
as $$ select case when p_type in ('ev_auto','ev_cab') then substr(p_type, 4) else p_type end $$;

create or replace function on_new_user() returns trigger language plpgsql security definer set search_path=public
as $$ begin
  insert into profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Rider'));
  return new;
end $$;
drop trigger if exists on_auth_user on auth.users;
create trigger on_auth_user after insert on auth.users for each row execute function on_new_user();

-- Ride actions
create or replace function book_ride(p_from text, p_from_lat float8, p_from_lng float8,
  p_to text, p_to_lat float8, p_to_lng float8, p_km float8, p_vehicle text, p_shared boolean, p_tip int)
returns rides language plpgsql security definer set search_path=public as $$
declare r rides; me profiles; line float8; km float8; fare int; off int; co2 numeric;
begin
  select * into me from profiles where id=auth.uid() for update;
  if me.id is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from rides where rider_id=me.id and status in ('requested','accepted','in_progress'))
    then raise exception 'You already have an active ride'; end if;
  if p_vehicle not in ('bike','auto','cab','ev_auto','ev_cab')
    then raise exception 'Unknown vehicle'; end if;
  line := 12742*asin(sqrt(power(sin(radians(p_to_lat-p_from_lat)/2),2)
    + cos(radians(p_from_lat))*cos(radians(p_to_lat))*power(sin(radians(p_to_lng-p_from_lng)/2),2)));
  km := least(greatest(coalesce(p_km,line), line), line*3+2);  -- do not trust client distance
  fare := round(case p_vehicle when 'bike' then 15+7*km when 'auto' then 25+11*km
    when 'ev_auto' then 29+12*km when 'ev_cab' then 49+16*km else 45+15*km end);
  off := case when p_shared then round(fare*0.38) else 0 end;
  p_tip := least(greatest(coalesce(p_tip,0),0),50);
  -- CO2 saved vs a solo petrol car (0.171 kg/km); EV factors use the India grid.
  co2 := round((km * (0.171 - case p_vehicle when 'bike' then 0.045 when 'auto' then 0.075
    when 'ev_auto' then 0.071 when 'ev_cab' then 0.107 else 0.171 end)
    / case when coalesce(p_shared,false) then 2 else 1 end)::numeric, 3);
  insert into rides(rider_id,rider_name,pickup_name,pickup_lat,pickup_lng,drop_name,drop_lat,drop_lng,
    vehicle_type,is_shared,distance_km,base_fare,tip_amount,total_fare,co2_saved_kg,status)
  values(me.id,me.full_name,p_from,p_from_lat,p_from_lng,p_to,p_to_lat,p_to_lng,
    p_vehicle,coalesce(p_shared,false),round(km::numeric,1),fare,p_tip,fare-off+p_tip,
    greatest(coalesce(co2,0),0),'requested') returning * into r;
  insert into ride_pins values(r.id, (1000+floor(random()*9000))::int::text);
  return r;
end $$;

create or replace function accept_ride(p_ride uuid) returns rides language plpgsql security definer set search_path=public as $$
declare d drivers; r rides;
begin
  select * into d from drivers where user_id=auth.uid() and approved and is_online for update;
  if d.id is null then raise exception 'Driver must be approved and online'; end if;
  if exists(select 1 from rides where driver_id=d.id and status in ('accepted','in_progress'))
    then raise exception 'Finish your current ride first'; end if;
  update rides set status='accepted', driver_id=d.id, driver_lat=pickup_lat, driver_lng=pickup_lng
   where id=p_ride and status='requested'
     and vehicle_class(vehicle_type)=vehicle_class(d.vehicle_type)
     and rider_id is distinct from auth.uid() returning * into r;
  if r.id is null then raise exception 'Ride no longer available'; end if;
  return r;
end $$;

-- Returns false on a wrong PIN (raising would undo the attempt count)
create or replace function start_ride(p_ride uuid, p_pin text) returns boolean language plpgsql security definer set search_path=public as $$
declare ok boolean;
begin
  perform 1 from rides where id=p_ride and driver_id=my_driver_id() and status='accepted' for update;
  if not found then raise exception 'Ride cannot be started'; end if;
  update ride_pins set attempts=attempts+1 where ride_id=p_ride and attempts<5 returning pin=p_pin into ok;
  if ok is null then raise exception 'Too many wrong PINs; cancel and rebook'; end if;
  if ok then update rides set status='in_progress' where id=p_ride; end if;
  return ok;
end $$;

create or replace function complete_ride(p_ride uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  update rides set status='completed', driver_lat=drop_lat, driver_lng=drop_lng, off_route_alert=false
   where id=p_ride and driver_id=my_driver_id() and status='in_progress';
  if not found then raise exception 'Ride cannot be completed'; end if;
  update drivers set total_rides=coalesce(total_rides,0)+1 where id=my_driver_id();
end $$;

create or replace function cancel_ride(p_ride uuid, p_reason text) returns void language plpgsql security definer set search_path=public as $$
declare r rides;
begin
  select * into r from rides where id=p_ride for update;
  if r.id is null or not coalesce(in_ride(p_ride),false) or r.status not in ('requested','accepted')
    then raise exception 'Ride cannot be cancelled'; end if;
  update rides set status='cancelled', cancel_reason=p_reason where id=p_ride;
  if r.driver_id = my_driver_id() then
    update drivers set cancellations=coalesce(cancellations,0)+1,
      reliability_score=greatest(0,coalesce(reliability_score,100)-5) where id=r.driver_id;
  end if;
end $$;

create or replace function update_location(p_ride uuid, p_lat float8, p_lng float8, p_off_route boolean default false)
returns void language sql security definer set search_path=public as $$
  update rides set driver_lat=p_lat, driver_lng=p_lng, off_route_alert=p_off_route
   where id=p_ride and driver_id=my_driver_id() and status in ('accepted','in_progress') $$;

create or replace function register_driver(p_name text, p_vehicle_number text, p_vehicle_type text)
returns void language sql security definer set search_path=public as $$
  insert into drivers(user_id,name,vehicle_number,vehicle_type,approved,is_online)
  values(auth.uid(),p_name,p_vehicle_number,p_vehicle_type,true,true)
  on conflict (user_id) do update set name=excluded.name, vehicle_number=excluded.vehicle_number,
    vehicle_type=excluded.vehicle_type, approved=true, is_online=true $$;
create or replace function set_online(p_online boolean) returns void language sql security definer set search_path=public as $$
  update drivers set is_online=p_online where user_id=auth.uid() $$;

-- Security: wipe old open policies, then allow only what is needed
do $$ declare p record; t text; begin
  for p in select policyname, tablename from pg_policies where schemaname='public'
    and tablename in ('rides','drivers','safety_alerts') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
  foreach t in array array['profiles','drivers','rides','ride_pins','safety_alerts','saved_places',
    'emergency_contacts','ratings','messages','support_tickets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant update(full_name, phone) on profiles to authenticated;
grant insert, update, delete on saved_places, emergency_contacts to authenticated;
grant insert on safety_alerts, ratings, messages, support_tickets to authenticated;
-- Column-scoped: the RLS policies below limit which driver rows are reachable.
grant insert(user_id, name, vehicle_number, vehicle_type, approved, is_online) on drivers to authenticated;
grant update(name, vehicle_number, vehicle_type, approved, is_online) on drivers to authenticated;

create policy own on profiles for all using (id=auth.uid()) with check (id=auth.uid());
create policy own on saved_places for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy own on emergency_contacts for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy own on support_tickets for all using (user_id=auth.uid())
  with check (user_id=auth.uid() and status='open' and (ride_id is null or in_ride(ride_id)));
create policy see on drivers for select using (user_id=auth.uid() or exists(
  select 1 from rides r where r.driver_id=drivers.id and r.rider_id=auth.uid() and r.status in ('accepted','in_progress')));
create policy register on drivers for insert with check (user_id=auth.uid());
create policy update_own on drivers for update using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy see on rides for select using (rider_id=auth.uid() or driver_id=my_driver_id()
  or (status='requested' and exists(select 1 from drivers d where d.user_id=auth.uid()
      and d.approved and d.is_online
      and vehicle_class(d.vehicle_type)=vehicle_class(rides.vehicle_type))));
create policy rider_only on ride_pins for select using (exists(
  select 1 from rides r where r.id=ride_id and r.rider_id=auth.uid()));
create policy see on safety_alerts for select using (in_ride(ride_id));
create policy add on safety_alerts for insert with check (in_ride(ride_id));
create policy see on messages for select using (in_ride(ride_id));
create policy add on messages for insert with check (sender_id=auth.uid() and in_ride(ride_id));
create policy see on ratings for select using (from_user=auth.uid());
create policy add on ratings for insert with check (from_user=auth.uid() and in_ride(ride_id)
  and exists(select 1 from rides r where r.id=ride_id and r.status='completed'));

do $$ declare f regprocedure; t text; begin
  for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
   ('my_driver_id','in_ride','on_new_user','book_ride','accept_ride','start_ride','complete_ride',
    'cancel_ride','update_location','register_driver','set_online') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach t in array array['rides','messages'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;
commit;
