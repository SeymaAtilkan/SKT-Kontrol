import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * API route'larında isteği yapan kullanıcının erişim jetonuyla Supabase
 * istemcisi oluşturur. Böylece sunucu tarafı sorgular da RLS'e tabidir;
 * service-role anahtarı kullanılmaz.
 */
export async function requireUser(request: Request): Promise<{ supabase: SupabaseClient; user: User }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new HttpError(500, "Sunucuda Supabase ayarları eksik.");

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Oturum bulunamadı. Lütfen tekrar giriş yapın.");

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Oturum süresi doldu. Lütfen tekrar giriş yapın.");
  return { supabase, user: data.user };
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  console.error(err);
  return Response.json({ error: "Beklenmeyen bir hata oluştu." }, { status: 500 });
}
