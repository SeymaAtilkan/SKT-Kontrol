import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { HttpError, requireUser } from "./server";

/**
 * Yalnızca sunucuda kullanılan, service-role anahtarlı Supabase istemcisi.
 * Kullanıcı hesabı açma/kapama gibi Auth yönetim işlemleri için gereklidir.
 * Anahtar tarayıcıya asla gönderilmez (NEXT_PUBLIC_ öneki yok).
 */
function serviceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new HttpError(
      503,
      "Çalışan yönetimi için SUPABASE_SERVICE_ROLE_KEY sunucuda tanımlı değil (Vercel > Settings > Environment Variables).",
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** İsteği yapanın yönetici olduğunu doğrular ve yönetim istemcisini döndürür. */
export async function requireAdmin(request: Request) {
  const { supabase, user } = await requireUser(request);
  const { data, error } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (error) throw new HttpError(500, "Yetki kontrol edilemedi.");
  if (data?.role !== "admin") throw new HttpError(403, "Bu işlem yalnızca yöneticiler içindir.");
  return { admin: serviceClient(), user };
}
