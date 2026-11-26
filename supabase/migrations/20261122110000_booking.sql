create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  description text not null default '' check (length(description) <= 500),
  address text not null default '' check (length(address) <= 250),
  map_query text not null default '' check (length(map_query) <= 250),
  phone text not null default '' check (phone = '' or phone ~ '^\+[0-9]{8,15}$'),
  messenger text not null default '' check (messenger = '' or messenger ~ '^https://[^[:space:]]+$'),
  timezone text not null default 'Europe/Moscow',
  workdays smallint[] not null default '{1,2,3,4,5,6}' check (
    workdays <@ '{0,1,2,3,4,5,6}'::smallint[] and coalesce(array_length(workdays, 1), 0) between 0 and 7
    and array_position(workdays, null) is null
  ),
  opens time not null default '09:00' check (extract(second from opens) = 0),
  closes time not null default '20:00' check (extract(second from closes) = 0 and closes > opens),
  slot_minutes smallint not null default 30 check (slot_minutes in (15, 30, 60)),
  advance_days smallint not null default 28 check (advance_days between 1 and 90),
  demo boolean not null default true,
  privacy_url text not null default '' check (privacy_url = '' or privacy_url ~ '^https://[^[:space:]]+$'),
  booking_enabled boolean not null default false,
  check (demo or length(privacy_url) > 0)
);

create table public.shop_members (
  shop_id uuid references public.shops on delete cascade,
  user_id uuid references auth.users on delete cascade,
  primary key (shop_id, user_id)
);

create table public.shop_services (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  title text not null check (length(trim(title)) between 1 and 100),
  description text not null default '' check (length(description) <= 500),
  price integer not null check (price between 0 and 10000000),
  minutes smallint not null check (minutes between 5 and 720),
  icon text not null default 'wrench' check (icon in ('wrench', 'diagnostics', 'wheel', 'oil')),
  sort_order integer not null default 0,
  active boolean not null default true
);
create index shop_services_shop_id on public.shop_services (shop_id);

create table public.shop_photos (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  title text not null check (length(trim(title)) between 1 and 100),
  path text not null check (
    split_part(path, '/', 1) = shop_id::text and
    split_part(path, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f-]{27}\.(jpg|png|webp)$'
    and array_length(string_to_array(path, '/'), 1) = 2
  ),
  created_at timestamptz not null default now(),
  unique (path)
);
create index shop_photos_shop_id on public.shop_photos (shop_id);

create table public.shop_bookings (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  service_title text not null check (length(service_title) between 1 and 100),
  starts_at timestamp not null,
  ends_at timestamp not null check (ends_at > starts_at),
  status text not null check (status in ('new', 'confirmed', 'done', 'cancelled', 'blocked')),
  customer_name text not null default '' check (length(customer_name) <= 80),
  phone text not null default '' check (phone = '' or phone ~ '^\+[0-9]{8,15}$'),
  car text not null default '' check (length(car) <= 80),
  note text not null default '' check (length(note) <= 500),
  consent_at timestamptz,
  source text not null check (source in ('online', 'manager', 'block')),
  page text not null default '' check (length(page) <= 300),
  utm jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object' and octet_length(utm::text) <= 4096),
  delivery_status text not null default 'pending_setup' check (delivery_status in ('pending_setup', 'sent', 'failed', 'not_applicable')),
  created_at timestamptz not null default now(),
  check (source <> 'online' or consent_at is not null),
  exclude using gist (shop_id with =, tsrange(starts_at, ends_at, '[)') with &&) where (status <> 'cancelled')
);
create index shop_bookings_shop_start on public.shop_bookings (shop_id, starts_at);

alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.shop_services enable row level security;
alter table public.shop_photos enable row level security;
alter table public.shop_bookings enable row level security;
revoke all on public.shops, public.shop_members, public.shop_services, public.shop_photos, public.shop_bookings
  from public, anon, authenticated;
grant select on public.shops, public.shop_services, public.shop_photos to anon, authenticated;
grant select on public.shop_members, public.shop_bookings to authenticated;
grant update (name, description, address, map_query, phone, messenger, workdays, opens, closes, slot_minutes, advance_days)
  on public.shops to authenticated;
grant insert (shop_id, title, description, price, minutes, icon, sort_order, active),
  update (title, description, price, minutes, icon, sort_order, active), delete
  on public.shop_services to authenticated;
grant insert (shop_id, title, path), delete on public.shop_photos to authenticated;

create function public.motorbox_is_manager(p_shop uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.shop_members where shop_id = p_shop and user_id = auth.uid());
$$;
revoke all on function public.motorbox_is_manager(uuid) from public, anon, authenticated;
grant execute on function public.motorbox_is_manager(uuid) to authenticated;

create policy shops_read on public.shops for select to anon, authenticated using (true);
create policy shops_manage on public.shops for update to authenticated
  using (public.motorbox_is_manager(id)) with check (public.motorbox_is_manager(id));
create policy membership_read on public.shop_members for select to authenticated using (user_id = (select auth.uid()));
create policy service_read on public.shop_services for select to anon, authenticated using (active);
create policy service_manage on public.shop_services for all to authenticated
  using (public.motorbox_is_manager(shop_id)) with check (public.motorbox_is_manager(shop_id));
create policy photos_read on public.shop_photos for select to anon, authenticated using (true);
create policy photos_manage on public.shop_photos for all to authenticated
  using (public.motorbox_is_manager(shop_id)) with check (public.motorbox_is_manager(shop_id));
create policy bookings_read on public.shop_bookings for select to authenticated using (public.motorbox_is_manager(shop_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-photos', 'shop-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);
create policy shop_storage_manage on storage.objects for all to authenticated
  using (
    case when bucket_id = 'shop-photos' and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then public.motorbox_is_manager(((storage.foldername(name))[1])::uuid)
      else false end
  )
  with check (
    case when bucket_id = 'shop-photos' and array_length(storage.foldername(name), 1) = 1
      and (storage.foldername(name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and storage.filename(name) ~ '^[0-9a-f]{8}-[0-9a-f-]{27}\.(jpg|png|webp)$'
      then public.motorbox_is_manager(((storage.foldername(name))[1])::uuid)
      else false end
  );

create function public.motorbox_get_slots(p_shop uuid, p_service uuid, p_day date)
returns table ("time" time) language sql stable security definer set search_path = ''
as $$
  select candidate.start_at::time
  from public.shops shop
  join public.shop_services service on service.shop_id = shop.id and service.id = p_service and service.active
  cross join lateral generate_series(
    p_day + shop.opens,
    p_day + shop.closes - make_interval(mins => service.minutes),
    make_interval(mins => shop.slot_minutes)
  ) candidate(start_at)
  where shop.id = p_shop and shop.booking_enabled
    and p_day >= (now() at time zone shop.timezone)::date
    and p_day < (now() at time zone shop.timezone)::date + shop.advance_days
    and extract(dow from p_day)::smallint = any(shop.workdays)
    and candidate.start_at > now() at time zone shop.timezone
    and not exists (
      select 1 from public.shop_bookings b
      where b.shop_id = p_shop and b.status <> 'cancelled'
        and tsrange(b.starts_at, b.ends_at, '[)') &&
          tsrange(candidate.start_at, candidate.start_at + make_interval(mins => service.minutes), '[)')
    )
  order by candidate.start_at;
$$;
revoke all on function public.motorbox_get_slots(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.motorbox_get_slots(uuid, uuid, date) to anon, authenticated;

create function public.motorbox_create_booking(
  p_shop uuid, p_service uuid, p_day date, p_time time, p_name text, p_phone text,
  p_car text, p_note text, p_consent boolean, p_page text, p_utm jsonb, p_test boolean
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  selected public.shop_services%rowtype;
  booking_id uuid;
begin
  if p_consent is distinct from true or p_name is null or length(trim(p_name)) not between 2 and 80
     or p_phone is null or p_phone !~ '^\+[0-9]{8,15}$' then
    raise exception 'invalid_contact';
  end if;
  perform id from public.shops where id = p_shop and (p_test is false or demo) for share;
  if not found then raise exception 'slot_unavailable'; end if;
  select * into selected from public.shop_services
    where shop_id = p_shop and id = p_service and active for share;
  if not found or not exists (
    select 1 from public.motorbox_get_slots(p_shop, p_service, p_day) slot where slot."time" = p_time
  ) then
    raise exception 'slot_unavailable';
  end if;
  insert into public.shop_bookings
    (shop_id, service_title, starts_at, ends_at, status, customer_name, phone, car, note, consent_at, source, page, utm)
  values (p_shop, selected.title, p_day + p_time,
    p_day + p_time + make_interval(mins => selected.minutes), 'confirmed', trim(p_name), p_phone,
    p_car, p_note, now(), 'online', p_page, p_utm)
  returning id into booking_id;
  return booking_id;
end;
$$;
revoke all on function public.motorbox_create_booking(uuid, uuid, date, time, text, text, text, text, boolean, text, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.motorbox_create_booking(uuid, uuid, date, time, text, text, text, text, boolean, text, jsonb, boolean)
  to service_role;

create function public.motorbox_manager_entry(
  p_shop uuid, p_day date, p_time time, p_minutes integer, p_service uuid, p_name text, p_phone text, p_note text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  selected public.shop_services%rowtype;
  shop public.shops%rowtype;
  finish timestamp;
  entry_id uuid;
  starting timestamp := p_day + p_time;
begin
  if not public.motorbox_is_manager(p_shop) then
    raise exception 'access_denied' using errcode = '42501';
  end if;
  select * into shop from public.shops where id = p_shop for share;
  if starting is null or extract(second from p_time) <> 0 or starting <= now() at time zone shop.timezone then
    raise exception 'invalid_time';
  end if;
  if p_service is null then
    if p_minutes is null or p_minutes not between 5 and 1440 then raise exception 'invalid_time'; end if;
    finish := starting + make_interval(mins => p_minutes);
    if finish > (p_day + 1)::timestamp then raise exception 'invalid_time'; end if;
    insert into public.shop_bookings (shop_id, service_title, starts_at, ends_at, status, source, note, delivery_status)
    values (p_shop, 'Слот заблокирован', starting, finish, 'blocked', 'block', p_note, 'not_applicable')
    returning id into entry_id;
  else
    select * into selected from public.shop_services where id = p_service and shop_id = p_shop and active for share;
    if not found then raise exception 'invalid_service'; end if;
    finish := starting + make_interval(mins => selected.minutes);
    if extract(dow from p_day)::smallint <> all (shop.workdays) or p_time < shop.opens or finish > p_day + shop.closes
      then raise exception 'invalid_time'; end if;
    if p_name is null or length(trim(p_name)) not between 2 and 80 or p_phone is null or p_phone !~ '^\+[0-9]{8,15}$'
      then raise exception 'invalid_contact'; end if;
    insert into public.shop_bookings
      (shop_id, service_title, starts_at, ends_at, status, source, customer_name, phone, note, delivery_status)
    values (p_shop, selected.title, starting, finish, 'new', 'manager', trim(p_name), p_phone, p_note, 'not_applicable')
    returning id into entry_id;
  end if;
  return entry_id;
end;
$$;
revoke all on function public.motorbox_manager_entry(uuid, date, time, integer, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.motorbox_manager_entry(uuid, date, time, integer, uuid, text, text, text) to authenticated;

create function public.motorbox_update_status(p_shop uuid, p_booking uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.motorbox_is_manager(p_shop) then
    raise exception 'access_denied' using errcode = '42501';
  end if;
  update public.shop_bookings set status = p_status
  where id = p_booking and shop_id = p_shop and (
    (source = 'block' and status = 'blocked' and p_status = 'cancelled')
    or (source <> 'block' and p_status in ('new', 'confirmed', 'done', 'cancelled'))
  );
  if not found then raise exception 'invalid_booking'; end if;
end;
$$;
revoke all on function public.motorbox_update_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.motorbox_update_status(uuid, uuid, text) to authenticated;
