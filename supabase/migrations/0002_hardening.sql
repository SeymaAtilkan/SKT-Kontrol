-- Supabase güvenlik danışmanı önerileri: fonksiyonlarda sabit search_path,
-- SECURITY DEFINER fonksiyonların anonim kullanıcıya kapatılması.
alter function public.today_tr() set search_path = public;
alter function public.set_batch_pull_date() set search_path = public;
alter function public.recalc_pull_dates_for_category() set search_path = public;
alter function public.recalc_pull_dates_for_product() set search_path = public;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke execute on function public.register_scan(text, text, uuid, text, date, integer) from public;
revoke execute on function public.apply_batch_action(uuid, text, text) from public;
revoke execute on function public.get_summary(date, date) from public;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
