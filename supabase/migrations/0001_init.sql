-- =====================================================================
-- SKT Kontrol - Veritabanı şeması (Supabase / PostgreSQL)
-- Supabase SQL Editor'de tek seferde çalıştırılabilir. Tekrar çalıştırmaya
-- dayanıklıdır (IF NOT EXISTS / CREATE OR REPLACE / ON CONFLICT).
-- Tüm "bugün" hesapları Europe/Istanbul saat dilimine göre yapılır.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Yardımcı: İstanbul saatine göre bugünün tarihi
-- ---------------------------------------------------------------------
create or replace function public.today_tr()
returns date
language sql
stable
as $$
  select (now() at time zone 'Europe/Istanbul')::date;
$$;

-- ---------------------------------------------------------------------
-- 0) profiles: kullanıcı rolleri (admin / staff)
--    Varsayım: Yönetici panelini korumak için rol tablosu eklendi.
--    Sisteme kaydolan İLK kullanıcı otomatik 'admin' olur, sonrakiler 'staff'.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text,
  role        text not null default 'staff' check (role in ('admin', 'staff')),
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles) then 'staff' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------
-- 1) categories
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique,
  pull_days_before  integer not null default 7 check (pull_days_before between 0 and 365),
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2) products
-- ---------------------------------------------------------------------
create table if not exists public.products (
  id           uuid primary key default gen_random_uuid(),
  barcode      text not null unique check (barcode ~ '^[0-9]{8,14}$'),
  name         text not null check (length(trim(name)) > 0),
  category_id  uuid not null references public.categories (id) on update cascade on delete restrict,
  image_url    text,
  created_at   timestamptz not null default now()
);
create index if not exists products_category_idx on public.products (category_id);

-- ---------------------------------------------------------------------
-- 3) stock_batches (parti / lot bazlı takip)
--    pull_date = expiry_date - categories.pull_days_before (trigger ile)
-- ---------------------------------------------------------------------
create table if not exists public.stock_batches (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id) on delete cascade,
  expiry_date  date not null,
  pull_date    date not null,
  quantity     integer not null default 1 check (quantity > 0),
  status       text not null default 'active'
               check (status in ('active', 'pulled', 'discounted', 'expired_waste')),
  created_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists stock_batches_active_pull_idx
  on public.stock_batches (pull_date) where status = 'active';
create index if not exists stock_batches_active_expiry_idx
  on public.stock_batches (expiry_date) where status = 'active';
create index if not exists stock_batches_product_idx on public.stock_batches (product_id);

create or replace function public.set_batch_pull_date()
returns trigger
language plpgsql
as $$
declare
  v_days integer;
begin
  select c.pull_days_before into v_days
  from public.products p
  join public.categories c on c.id = p.category_id
  where p.id = new.product_id;

  new.pull_date := new.expiry_date - coalesce(v_days, 0);
  return new;
end;
$$;

drop trigger if exists stock_batches_set_pull_date on public.stock_batches;
create trigger stock_batches_set_pull_date
  before insert or update of expiry_date, product_id on public.stock_batches
  for each row execute function public.set_batch_pull_date();

-- Kategori kuralı değişince AKTİF partilerin çekim tarihi yeniden hesaplanır.
-- (Varsayım: kapanmış partilerin geçmiş çekim tarihleri raporlar için korunur.)
create or replace function public.recalc_pull_dates_for_category()
returns trigger
language plpgsql
as $$
begin
  if new.pull_days_before is distinct from old.pull_days_before then
    update public.stock_batches b
       set pull_date = b.expiry_date - new.pull_days_before
      from public.products p
     where p.id = b.product_id
       and p.category_id = new.id
       and b.status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists categories_recalc_pull_dates on public.categories;
create trigger categories_recalc_pull_dates
  after update of pull_days_before on public.categories
  for each row execute function public.recalc_pull_dates_for_category();

-- Ürünün kategorisi değişince aktif partiler yeniden hesaplanır.
create or replace function public.recalc_pull_dates_for_product()
returns trigger
language plpgsql
as $$
begin
  if new.category_id is distinct from old.category_id then
    update public.stock_batches b
       set pull_date = b.expiry_date - c.pull_days_before
      from public.categories c
     where c.id = new.category_id
       and b.product_id = new.id
       and b.status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists products_recalc_pull_dates on public.products;
create trigger products_recalc_pull_dates
  after update of category_id on public.products
  for each row execute function public.recalc_pull_dates_for_product();

-- ---------------------------------------------------------------------
-- 4) action_logs
--    Varsayım: işlemi yapan kullanıcıyı izlemek için performed_by eklendi.
-- ---------------------------------------------------------------------
create table if not exists public.action_logs (
  id            uuid primary key default gen_random_uuid(),
  batch_id      uuid not null references public.stock_batches (id) on delete cascade,
  action_type   text not null check (action_type in ('added', 'pulled', 'discounted', 'waste')),
  quantity      integer not null check (quantity > 0),
  note          text,
  performed_by  uuid references auth.users (id) on delete set null default auth.uid(),
  performed_at  timestamptz not null default now()
);
create index if not exists action_logs_batch_idx on public.action_logs (batch_id);
create index if not exists action_logs_performed_at_idx on public.action_logs (performed_at);

-- ---------------------------------------------------------------------
-- RPC: Tarama sonucu kaydet (ürünü gerekirse oluşturur + parti + log)
-- ---------------------------------------------------------------------
create or replace function public.register_scan(
  p_barcode      text,
  p_name         text,
  p_category_id  uuid,
  p_image_url    text,
  p_expiry_date  date,
  p_quantity     integer
)
returns public.stock_batches
language plpgsql
set search_path = public
as $$
declare
  v_product_id uuid;
  v_batch      public.stock_batches;
begin
  if auth.uid() is null then
    raise exception 'Oturum gerekli';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Adet en az 1 olmalı';
  end if;

  select id into v_product_id from public.products where barcode = p_barcode;

  if v_product_id is null then
    if p_category_id is null or coalesce(trim(p_name), '') = '' then
      raise exception 'Yeni ürün için ad ve kategori gerekli';
    end if;
    insert into public.products (barcode, name, category_id, image_url)
    values (p_barcode, trim(p_name), p_category_id, nullif(p_image_url, ''))
    on conflict (barcode) do nothing
    returning id into v_product_id;

    -- Eşzamanlı ekleme olduysa mevcut ürünü kullan
    if v_product_id is null then
      select id into v_product_id from public.products where barcode = p_barcode;
    end if;
  end if;

  -- Aynı ürün + aynı SKT için açık parti varsa adedi artır (lot birleştirme)
  select * into v_batch
  from public.stock_batches
  where product_id = v_product_id
    and expiry_date = p_expiry_date
    and status = 'active'
  order by created_at
  limit 1
  for update;

  if found then
    update public.stock_batches
       set quantity = quantity + p_quantity
     where id = v_batch.id
    returning * into v_batch;
  else
    insert into public.stock_batches (product_id, expiry_date, pull_date, quantity)
    values (v_product_id, p_expiry_date, p_expiry_date, p_quantity) -- pull_date trigger ile ezilir
    returning * into v_batch;
  end if;

  insert into public.action_logs (batch_id, action_type, quantity, note)
  values (v_batch.id, 'added', p_quantity, null);

  return v_batch;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: Parti aksiyonu (Raftan Çekildi / İndirime Alındı / Fire-İade)
-- ---------------------------------------------------------------------
create or replace function public.apply_batch_action(
  p_batch_id  uuid,
  p_action    text,
  p_note      text default null
)
returns public.stock_batches
language plpgsql
set search_path = public
as $$
declare
  v_batch   public.stock_batches;
  v_status  text;
begin
  if auth.uid() is null then
    raise exception 'Oturum gerekli';
  end if;

  v_status := case p_action
    when 'pulled'     then 'pulled'
    when 'discounted' then 'discounted'
    when 'waste'      then 'expired_waste'
    else null
  end;
  if v_status is null then
    raise exception 'Geçersiz aksiyon: %', p_action;
  end if;

  select * into v_batch from public.stock_batches where id = p_batch_id for update;
  if not found then
    raise exception 'Parti bulunamadı';
  end if;
  if v_batch.status <> 'active' then
    raise exception 'Bu parti zaten işlem görmüş';
  end if;

  update public.stock_batches set status = v_status where id = p_batch_id
  returning * into v_batch;

  insert into public.action_logs (batch_id, action_type, quantity, note)
  values (p_batch_id, p_action, v_batch.quantity, nullif(trim(p_note), ''));

  return v_batch;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: Özet rapor (günlük / haftalık)  -- tarihler Europe/Istanbul
--   due_batches     : çekim tarihi aralıkta olan partiler
--   handled_on_time : çekim/indirim aksiyonu, çekim tarihinde veya öncesinde
--   handled_late    : aksiyon çekim tarihinden sonra yapılmış
--   pending         : hâlâ aktif
--   waste_rate      : fire adedi / kapatılan toplam adet (aralıktaki loglar)
-- ---------------------------------------------------------------------
create or replace function public.get_summary(p_start date, p_end date)
returns json
language sql
stable
set search_path = public
as $$
  with due as (
    select b.id, b.pull_date, b.quantity, b.status
    from public.stock_batches b
    where b.pull_date between p_start and p_end
  ),
  closing as (
    select distinct on (l.batch_id)
      l.batch_id, l.action_type,
      (l.performed_at at time zone 'Europe/Istanbul')::date as action_day
    from public.action_logs l
    where l.action_type in ('pulled', 'discounted', 'waste')
    order by l.batch_id, l.performed_at
  ),
  due_eval as (
    select d.*, c.action_type, c.action_day
    from due d
    left join closing c on c.batch_id = d.id
  ),
  logs_in_range as (
    select l.action_type, l.quantity
    from public.action_logs l
    where (l.performed_at at time zone 'Europe/Istanbul')::date between p_start and p_end
  )
  select json_build_object(
    'start', p_start,
    'end', p_end,
    'due_batches', (select count(*) from due_eval),
    'due_units', (select coalesce(sum(quantity), 0) from due_eval),
    'handled_on_time', (select count(*) from due_eval
                         where action_type in ('pulled', 'discounted') and action_day <= pull_date),
    'handled_late', (select count(*) from due_eval
                      where action_type in ('pulled', 'discounted') and action_day > pull_date),
    'wasted_batches', (select count(*) from due_eval where action_type = 'waste'),
    'pending', (select count(*) from due_eval where status = 'active'),
    'added_units', (select coalesce(sum(quantity), 0) from logs_in_range where action_type = 'added'),
    'pulled_units', (select coalesce(sum(quantity), 0) from logs_in_range where action_type = 'pulled'),
    'discounted_units', (select coalesce(sum(quantity), 0) from logs_in_range where action_type = 'discounted'),
    'waste_units', (select coalesce(sum(quantity), 0) from logs_in_range where action_type = 'waste')
  );
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.categories     enable row level security;
alter table public.products       enable row level security;
alter table public.stock_batches  enable row level security;
alter table public.action_logs    enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- categories: herkes okur, sadece yönetici değiştirir
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories
  for select to authenticated using (true);
drop policy if exists categories_admin_insert on public.categories;
create policy categories_admin_insert on public.categories
  for insert to authenticated with check (public.is_admin());
drop policy if exists categories_admin_update on public.categories;
create policy categories_admin_update on public.categories
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists categories_admin_delete on public.categories;
create policy categories_admin_delete on public.categories
  for delete to authenticated using (public.is_admin());

-- products: çalışanlar okur/ekler, yönetici düzenler/siler
drop policy if exists products_select on public.products;
create policy products_select on public.products
  for select to authenticated using (true);
drop policy if exists products_insert on public.products;
create policy products_insert on public.products
  for insert to authenticated with check (true);
drop policy if exists products_admin_update on public.products;
create policy products_admin_update on public.products
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products
  for delete to authenticated using (public.is_admin());

-- stock_batches
drop policy if exists batches_select on public.stock_batches;
create policy batches_select on public.stock_batches
  for select to authenticated using (true);
drop policy if exists batches_insert on public.stock_batches;
create policy batches_insert on public.stock_batches
  for insert to authenticated with check (created_by = auth.uid());
drop policy if exists batches_update on public.stock_batches;
create policy batches_update on public.stock_batches
  for update to authenticated using (true) with check (true);
drop policy if exists batches_admin_delete on public.stock_batches;
create policy batches_admin_delete on public.stock_batches
  for delete to authenticated using (public.is_admin());

-- action_logs: ekleme ve okuma; değiştirme/silme yok (denetim izi)
drop policy if exists logs_select on public.action_logs;
create policy logs_select on public.action_logs
  for select to authenticated using (true);
drop policy if exists logs_insert on public.action_logs;
create policy logs_insert on public.action_logs
  for insert to authenticated with check (performed_by = auth.uid());

grant execute on function public.register_scan(text, text, uuid, text, date, integer) to authenticated;
grant execute on function public.apply_batch_action(uuid, text, text) to authenticated;
grant execute on function public.get_summary(date, date) to authenticated;
grant execute on function public.today_tr() to authenticated;
revoke execute on function public.register_scan(text, text, uuid, text, date, integer) from anon;
revoke execute on function public.apply_batch_action(uuid, text, text) from anon;
revoke execute on function public.get_summary(date, date) from anon;
