# SKT Kontrol

Tek şubeli bir market için, raflardaki ürünlerin son kullanma tarihi (SKT) geçmeden, kategoriye göre belirlenen gün kadar önce raftan çekilmesini sağlayan, mobil öncelikli bir PWA. Çalışan neredeyse hiç yazı yazmaz: barkod kamerayla okunur, ürün adı yerel veritabanından ya da Open Food Facts'ten gelir, SKT ise ambalajın fotoğrafından Vision modeliyle okunur.

## Teknoloji

- Next.js 16 (App Router), TypeScript, Tailwind CSS 4, Lucide ikonları
- Supabase (PostgreSQL, Auth, Row Level Security)
- Barkod: tarayıcının yerleşik `BarcodeDetector` API'si (Android Chrome), yoksa `@zxing/browser` (iOS Safari dahil). EAN-13, EAN-8, UPC-A
- Vision: Google Gemini veya OpenAI uyumlu herhangi bir servis (`.env` ile seçilir)
- PWA: `app/manifest.ts` + `public/sw.js`

## Kurulum

1. **Supabase projesi** açın. SQL Editor'de sırasıyla çalıştırın:
   - `supabase/migrations/0001_init.sql` (tablolar, tetikleyiciler, RPC fonksiyonları, RLS)
   - `supabase/migrations/0002_hardening.sql` (güvenlik sıkılaştırmaları)
   - `supabase/migrations/0003_table_grants.sql` (tablo yetkileri)
   - `supabase/seed.sql` (varsayılan Türk market kategorileri)
2. **Kullanıcılar:** Supabase panelinde *Authentication > Users > Add user* ile hesap açın. Açılan **ilk hesap otomatik yönetici** olur, sonrakiler çalışan. Sonradan yönetici yapmak için:
   ```sql
   update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'ornek@market.com');
   ```
   Açık kaydı kapatmanız önerilir: *Authentication > Sign In / Providers > Allow new users to sign up* kapalı.
3. **Ortam değişkenleri:** (Çalışanlar ekranı için sunucuda `SUPABASE_SERVICE_ROLE_KEY` da gerekir; bu anahtar gizlidir, `NEXT_PUBLIC_` önekiyle tanımlamayın.) `.env.example` dosyasını `.env.local` olarak kopyalayıp doldurun.
4. Çalıştırın:
   ```bash
   npm install
   npm run dev        # geliştirme
   npm run build && npm start   # üretim
   npm test           # tarih/SKT ayrıştırıcı birim testleri
   ```

> Kamera yalnızca **HTTPS** (veya `localhost`) üzerinde çalışır. Telefonda denemek için uygulamayı Vercel gibi HTTPS sunan bir yere yayınlayın.

## Ekranlar

| Yol | Ekran |
| --- | --- |
| `/` | Bugün Toplanacaklar: 🔴 Acil, ⚫ SKT Geçmiş, 🟡 Yaklaşanlar (3 gün). Kartta tek dokunuşla Raftan Çekildi / İndirime Alındı / Fire-İade |
| `/tara` | Ürün Tara: barkod → (yeni ürünse bir kez etiket okuma) → SKT okuma → Onayla |
| `/yonetim` | Yönetici: günlük/haftalık özet, çalışan hesapları (aç/kapat, rol, yeni şifre), ürün adı/kategori düzeltme ve kategori gün kuralları |
| `/login` | E-posta + şifre girişi |

## Mimari notlar

- **Tarihler:** Tüm iş tarihleri `YYYY-MM-DD` metni olarak taşınır. "Bugün" istemcide `Intl` ile, veritabanında `now() at time zone 'Europe/Istanbul'` ile hesaplanır. Gün farkları UTC gece yarısına sabitlenmiş değerlerle yapılır (`src/lib/dates.ts`). Cihazın saat dilimi sonucu değiştirmez.
- **Çekim tarihi** (`pull_date`) veritabanı tetikleyicisiyle `expiry_date - pull_days_before` olarak hesaplanır. Kategori kuralı ya da ürünün kategorisi değişince **aktif** partiler yeniden hesaplanır.
- **SKT doğrulama:** Vision modeli hem ham metni hem tarihi döndürür. Ham metin `src/lib/expiry-parser.ts` ile yeniden ayrıştırılır. ÜT/PROD gibi üretim tarihleri ayıklanır, `AA.YYYY` gibi yalnızca ay yazan tarihlerde ayın son günü alınır.
- **Atomik işlemler:** `register_scan` (ürün + parti + log) ve `apply_batch_action` (durum + log) PostgreSQL fonksiyonlarıdır. Aynı ürün ve aynı SKT için açık parti varsa adet artırılır.
- **Güvenlik:** API route'ları kullanıcının Supabase jetonunu doğrular ve sorguları o jetonla yapar (service-role anahtarı yok). Vision anahtarları yalnızca sunucudadır.

## Varsayımlar

- Yönetici paneli için `profiles` tablosu (rol: `admin`/`staff`) ve `action_logs.performed_by` sütunu eklendi.
- Kart aksiyonları partinin tamamına uygulanır (kısmi adet yok).
- "Zamanında toplandı": çekme/indirim işlemi, İstanbul saatine göre çekim tarihinde ya da öncesinde yapılmış.
- Barkod/etiket okunamazsa son çare olarak takvimden tarih seçme ve (iki başarısız etiket okumasından sonra) ürün adı yazma alanı açılır.
- Varsayılan modeller: `gemini-flash-latest` ve `gpt-5.4-mini`. İkisi de `.env` ile değiştirilebilir.
