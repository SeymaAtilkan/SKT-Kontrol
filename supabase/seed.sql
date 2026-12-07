-- =====================================================================
-- SKT Kontrol - Varsayılan Türk market kategorileri ve çekim kuralları
-- pull_days_before: SKT'den kaç gün önce raftan çekileceği.
-- Yönetici panelinden değiştirilebilir. Tekrar çalıştırmak mevcut
-- kuralları EZMEZ (on conflict do nothing).
-- =====================================================================
insert into public.categories (name, pull_days_before) values
  ('Günlük Süt ve Ekmek',                  2),
  ('Süt ve Süt Ürünleri',                  4),
  ('Şarküteri',                            5),
  ('Et, Tavuk ve Balık',                   2),
  ('Hazır Yemek ve Salata',                1),
  ('Unlu Mamul',                           3),
  ('Meyve ve Sebze (Paketli)',             2),
  ('Dondurulmuş Gıda',                    10),
  ('Kahvaltılık',                         10),
  ('Atıştırmalık',                        15),
  ('Paketli Gıda',                        15),
  ('Bebek Gıdası',                        20),
  ('İçecek',                              30),
  ('Temizlik ve Kişisel Bakım',           30),
  ('Diğer',                                7)
on conflict (name) do nothing;
