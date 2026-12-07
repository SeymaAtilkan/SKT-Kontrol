"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { getSupabase } from "@/lib/supabase/client";

/**
 * E-posta + şifre ile giriş. Hesaplar Supabase panelinden (Authentication >
 * Users > Add user) yönetici tarafından açılır; açık kayıt yoktur.
 */
export function LoginForm() {
  const { session, loading, configError } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session) router.replace("/");
  }, [loading, session, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (err) {
        setError(err.message.includes("Invalid") ? "E-posta veya şifre hatalı." : err.message);
        return;
      }
      router.replace("/");
    } catch (ex) {
      setError((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-900 p-6">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4 rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex flex-col items-center gap-2 pb-2">
          <CalendarClock className="h-14 w-14 text-red-600" aria-hidden />
          <h1 className="text-3xl font-black text-slate-900">SKT Kontrol</h1>
          <p className="text-center text-base text-slate-600">Raftaki ürünleri zamanında toplayın.</p>
        </div>
        {configError && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-900">{configError}</p>}
        <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
          E-posta
          <input
            type="email"
            inputMode="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
          Şifre
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-900">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || Boolean(configError)}
          className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-blue-700 text-xl font-extrabold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="h-6 w-6 animate-spin" />}
          Giriş Yap
        </button>
      </form>
    </main>
  );
}
