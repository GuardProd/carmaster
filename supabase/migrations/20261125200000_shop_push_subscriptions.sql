create table public.shop_push_subscriptions (
  shop_id uuid not null,
  user_id uuid not null default auth.uid(),
  endpoint text not null check (
    length(endpoint) between 20 and 1500 and endpoint ~
      '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[^[:space:]#]+$'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  primary key (shop_id, user_id, endpoint),
  foreign key (shop_id, user_id) references public.shop_members (shop_id, user_id) on delete cascade
);

alter table public.shop_push_subscriptions enable row level security;
revoke all on public.shop_push_subscriptions from public, anon, authenticated;
grant select (shop_id, user_id, endpoint), insert (shop_id, endpoint, p256dh, auth), delete
  on public.shop_push_subscriptions to authenticated;
grant select, delete on public.shop_push_subscriptions to service_role;
create policy shop_push_owner on public.shop_push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()) and public.motorbox_is_manager(shop_id))
  with check (user_id = (select auth.uid()) and public.motorbox_is_manager(shop_id));
