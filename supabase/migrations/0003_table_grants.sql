-- Yeni Supabase projelerinde public şemasındaki tablolara API rolleri için
-- otomatik yetki verilmiyor. Uygulamanın giriş yapmış kullanıcısı
-- (authenticated) için gereken yetkiler; satır bazlı kısıtlar RLS ile uygulanır.
grant usage on schema public to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.stock_batches to authenticated;
grant select, insert on public.action_logs to authenticated;
