-- =====================================================================
-- Kendi kendine kayıt + yönetici onayı + uygulama içi şifre talebi
--  * Herkes hesap açabilir; yönetici onaylayana kadar hiçbir veriyi göremez.
--  * "Şifremi unuttum": e-posta göndermeden yöneticiye talep düşer
--    (Supabase'in varsayılan e-posta servisi yalnızca proje ekibine gönderir).
-- =====================================================================

alter table public.profiles add column if not exists approved boolean not null default false;
alter table public.profiles add column if not exists email text;

-- Mevcut kullanıcılar onaylı sayılır
update public.profiles p
   set approved = true,
       email = coalesce(p.email, u.email)
  from auth.users u
 where u.id = p.id;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first boolean;
begin
  v_first := not exists (select 1 from public.profiles);
  insert into public.profiles (id, full_name, role, approved, email)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    case when v_first then 'admin' else 'staff' end,
    v_first,               -- ilk kullanıcı (kurucu yönetici) otomatik onaylı
    lower(new.email)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.approved);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.approved
  );
$$;

revoke execute on function public.is_approved() from public, anon;
grant execute on function public.is_approved() to authenticated;

-- Onaysız kullanıcılar okuma/yazma yapamaz
alter policy categories_select on public.categories
  using (public.is_approved());

alter policy products_select on public.products
  using (public.is_approved());
alter policy products_insert on public.products
  with check (public.is_approved());

alter policy batches_select on public.stock_batches
  using (public.is_approved());
alter policy batches_insert on public.stock_batches
  with check (public.is_approved() and created_by = auth.uid());
alter policy batches_update on public.stock_batches
  using (public.is_approved()) with check (public.is_approved());

alter policy logs_select on public.action_logs
  using (public.is_approved());
alter policy logs_insert on public.action_logs
  with check (public.is_approved() and performed_by = auth.uid());

-- ---------------------------------------------------------------------
-- Şifre talepleri
-- ---------------------------------------------------------------------
create table if not exists public.password_reset_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references auth.users (id) on delete set null
);
create index if not exists password_reset_open_idx
  on public.password_reset_requests (created_at) where resolved_at is null;

alter table public.password_reset_requests enable row level security;
create policy reset_admin_select on public.password_reset_requests
  for select to authenticated using (public.is_admin());
create policy reset_admin_update on public.password_reset_requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, update on public.password_reset_requests to authenticated;

-- Giriş yapmadan çağrılabilir. Hesabın var olup olmadığını dışarıya söylemez;
-- aynı kullanıcı için açık talep varsa yenisini eklemez.
create or replace function public.request_password_reset(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_user is null then
    return;
  end if;
  if exists (
    select 1 from public.password_reset_requests
     where user_id = v_user and resolved_at is null
  ) then
    return;
  end if;
  insert into public.password_reset_requests (user_id) values (v_user);
end;
$$;
revoke execute on function public.request_password_reset(text) from public;
grant execute on function public.request_password_reset(text) to anon, authenticated;

-- Yönetici şifreyi yenileyince talepleri kapat (Çalışanlar ekranı çağırır)
create or replace function public.resolve_password_requests(p_user uuid)
returns void
language sql
security invoker
set search_path = public
as $$
  update public.password_reset_requests
     set resolved_at = now(), resolved_by = auth.uid()
   where user_id = p_user and resolved_at is null;
$$;
revoke execute on function public.resolve_password_requests(uuid) from public, anon;
grant execute on function public.resolve_password_requests(uuid) to authenticated;
