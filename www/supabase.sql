-- Yobalé : base de données en ligne (Supabase, offre gratuite)
-- À coller dans Supabase > SQL Editor > New query, puis "Run".

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  tel text not null check (tel ~ '^7[05678][0-9]{7}$'),
  name text not null check (char_length(name) between 1 and 60),
  role text not null check (role in ('user','pro')),
  vehicle text, plate text,
  seats int check (seats between 1 and 20),
  created_at timestamptz default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  from_label text, to_label text,
  from_lat double precision, from_lng double precision,
  to_lat double precision, to_lng double precision,
  route jsonb not null,                 -- itinéraire OSRM : [[lat,lng], ...]
  distance_m int, duration_s int,
  depart_at timestamptz not null,
  seats int not null check (seats between 1 and 20),
  seats_left int not null check (seats_left >= 0),
  price int not null default 0 check (price >= 0),
  note text check (char_length(note) <= 200),
  status text not null default 'publie' check (status in ('publie','en_cours','termine','annule')),
  cur_lat double precision, cur_lng double precision,   -- position en direct du pro
  created_at timestamptz default now()
);
create index if not exists trips_open_idx on public.trips (status, depart_at);
create index if not exists trips_driver_idx on public.trips (driver_id);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  passenger_id uuid not null references public.profiles(id) on delete cascade,
  seats int not null default 1 check (seats between 1 and 8),
  pickup_lat double precision, pickup_lng double precision, pickup_label text,
  drop_lat double precision, drop_lng double precision, drop_label text,
  status text not null default 'en_attente' check (status in ('en_attente','acceptee','refusee','annulee')),
  created_at timestamptz default now()
);
create index if not exists bookings_trip_idx on public.bookings (trip_id);
create index if not exists bookings_pass_idx on public.bookings (passenger_id);

create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_id uuid not null references public.profiles(id) on delete cascade,
  to_id uuid not null references public.profiles(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text check (char_length(comment) <= 300),
  created_at timestamptz default now(),
  unique (trip_id, from_id, to_id)
);

-- Sécurité : chacun ne modifie que ses propres données
alter table public.profiles enable row level security;
alter table public.trips    enable row level security;
alter table public.bookings enable row level security;
alter table public.ratings  enable row level security;

create policy "profils lisibles" on public.profiles for select to authenticated using (true);
create policy "creer mon profil" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "modifier mon profil" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "trajets lisibles" on public.trips for select to authenticated using (true);
create policy "le pro publie" on public.trips for insert to authenticated
  with check (driver_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'pro'));
create policy "le pro modifie" on public.trips for update to authenticated
  using (driver_id = auth.uid()) with check (driver_id = auth.uid());

create policy "reservations visibles" on public.bookings for select to authenticated
  using (passenger_id = auth.uid() or exists (select 1 from public.trips t where t.id = trip_id and t.driver_id = auth.uid()));
create policy "le passager reserve" on public.bookings for insert to authenticated
  with check (passenger_id = auth.uid() and status = 'en_attente'
    and exists (select 1 from public.trips t where t.id = trip_id and t.status = 'publie' and t.driver_id <> auth.uid() and t.seats_left >= seats));

create policy "notes lisibles" on public.ratings for select to authenticated using (true);
create policy "noter apres trajet" on public.ratings for insert to authenticated
  with check (from_id = auth.uid() and exists (
    select 1 from public.trips t where t.id = trip_id and t.status = 'termine'
      and (t.driver_id = auth.uid() or exists (select 1 from public.bookings b where b.trip_id = t.id and b.passenger_id = auth.uid() and b.status = 'acceptee'))));
create policy "modifier ma note" on public.ratings for update to authenticated using (from_id = auth.uid()) with check (from_id = auth.uid());

-- Le pro accepte ou refuse une demande (les places sont décomptées sans conflit)
create or replace function public.respond_booking(bid uuid, accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare b bookings; t trips;
begin
  select * into b from bookings where id = bid for update;
  if not found then raise exception 'Réservation introuvable'; end if;
  select * into t from trips where id = b.trip_id for update;
  if t.driver_id <> auth.uid() then raise exception 'Non autorisé'; end if;
  if b.status <> 'en_attente' then return b.status; end if;
  if accept and t.seats_left >= b.seats then
    update trips set seats_left = seats_left - b.seats where id = t.id;
    update bookings set status = 'acceptee' where id = bid;
    return 'acceptee';
  end if;
  update bookings set status = 'refusee' where id = bid;
  return 'refusee';
end $$;

-- Le passager annule (la place est rendue si le trajet n'a pas démarré)
create or replace function public.cancel_booking(bid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare b bookings; t trips;
begin
  select * into b from bookings where id = bid for update;
  if not found or b.passenger_id <> auth.uid() then raise exception 'Non autorisé'; end if;
  select * into t from trips where id = b.trip_id for update;
  if b.status = 'acceptee' and t.status = 'publie' then
    update trips set seats_left = seats_left + b.seats where id = t.id;
  end if;
  update bookings set status = 'annulee' where id = bid and status in ('en_attente','acceptee');
  return 'annulee';
end $$;

revoke all on function public.respond_booking(uuid, boolean) from public, anon;
revoke all on function public.cancel_booking(uuid) from public, anon;
grant execute on function public.respond_booking(uuid, boolean) to authenticated;
grant execute on function public.cancel_booking(uuid) to authenticated;
