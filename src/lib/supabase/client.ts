"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

let browserClient: SupabaseClient | null = null;

/**
 * Tarayıcı tarafı tekil Supabase istemcisi. Oturum localStorage'da tutulur
 * ve otomatik yenilenir; tüm veri erişimi RLS kurallarına tabidir.
 */
export function getSupabase(): SupabaseClient {
  if (browserClient) return browserClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase ayarları eksik: NEXT_PUBLIC_SUPABASE_URL ve NEXT_PUBLIC_SUPABASE_ANON_KEY tanımlayın (.env.example).",
    );
  }
  browserClient = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: "skt-kontrol-auth" },
  });
  return browserClient;
}

/** API route'larına gönderilecek yetkilendirme başlığı. */
export async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
