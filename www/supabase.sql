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
  verif text not null default 'aucun' check (verif in ('aucun','soumis','valide','refuse')),
  verif_note text,
  is_admin boolean not null default false,
  created_at timestamptz default now()
);
-- (projet déjà créé avec l'ancienne version : ajoute les colonnes manquantes)
alter table public.profiles add column if not exists verif text not null default 'aucun';
alter table public.profiles add column if not exists verif_note text;
alter table public.profiles add column if not exists is_admin boolean not null default false;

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
-- le numéro du profil doit être celui vérifié par le code SMS / WhatsApp
create policy "creer mon profil" on public.profiles for insert to authenticated
  with check (id = auth.uid() and (coalesce(auth.jwt()->>'phone','') = '' or right(auth.jwt()->>'phone', 9) = tel));
create policy "modifier mon profil" on public.profiles for update to authenticated using (id = auth.uid())
  with check (id = auth.uid() and (coalesce(auth.jwt()->>'phone','') = '' or right(auth.jwt()->>'phone', 9) = tel));

create policy "trajets lisibles" on public.trips for select to authenticated using (true);
create policy "le pro publie" on public.trips for insert to authenticated
  -- pièces obligatoires : remplacez ('soumis','valide') par ('valide') pour exiger la validation avant tout trajet
  with check (driver_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'pro' and p.verif in ('soumis','valide')));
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

-- ===== Vérification des pros : permis, carte grise, photo d'identité =====
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false)
$$;

-- Un utilisateur ne peut pas se donner lui-même le statut « vérifié » ou « admin »
create or replace function public.protect_profile() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is null or current_setting('yobale.bypass', true) = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.verif := 'aucun'; new.verif_note := null; new.is_admin := false;
  else
    new.verif := old.verif; new.verif_note := old.verif_note; new.is_admin := old.is_admin;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before insert or update on public.profiles
  for each row execute function public.protect_profile();

-- Dossier privé « pieces » : chacun dépose ses photos dans son dossier, seuls lui et les admins les voient
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pieces', 'pieces', false, 5242880, array['image/jpeg','image/png'])
on conflict (id) do nothing;
create policy "pieces ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'pieces' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pieces remplacement" on storage.objects for update to authenticated
  using (bucket_id = 'pieces' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'pieces' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "pieces lecture" on storage.objects for select to authenticated
  using (bucket_id = 'pieces' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Le pro envoie ses 3 pièces pour vérification
create or replace function public.submit_docs() returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  select count(distinct name) into n from storage.objects
   where bucket_id = 'pieces' and name in (auth.uid()::text || '/permis.jpg', auth.uid()::text || '/carte_grise.jpg', auth.uid()::text || '/photo.jpg');
  if n < 3 then raise exception 'Il manque une pièce'; end if;
  perform set_config('yobale.bypass', '1', true);
  update profiles set verif = 'soumis', verif_note = null where id = auth.uid() and role = 'pro';
  return 'soumis';
end $$;

-- Un admin valide ou refuse les pièces d'un pro
create or replace function public.set_verif(pro uuid, status text, note text default null) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Non autorisé'; end if;
  if status not in ('valide','refuse') then raise exception 'Statut invalide'; end if;
  perform set_config('yobale.bypass', '1', true);
  update profiles set verif = status, verif_note = note where id = pro;
  return status;
end $$;

revoke all on function public.submit_docs() from public, anon;
revoke all on function public.set_verif(uuid, text, text) from public, anon;
grant execute on function public.submit_docs() to authenticated;
grant execute on function public.set_verif(uuid, text, text) to authenticated;

-- Pour devenir admin (une seule fois, remplacez le numéro) :
-- update public.profiles set is_admin = true where tel = '771234567';
