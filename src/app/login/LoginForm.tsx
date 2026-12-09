"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { getSupabase } from "@/lib/supabase/client";
import { requestPasswordReset } from "@/lib/api";

/**
 * E-posta + şifre ile giriş. Hesaplar Supabase panelinden (Authentication >
 * Users > Add user) yönetici tarafından açılır; açık kayıt yoktur.
 */
type Mode = "login" | "signup" | "forgot";

export function LoginForm() {
  const { session, loading, configError } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && session) router.replace("/");
  }, [loading, session, router]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const sb = getSupabase();
      if (mode === "login") {
        const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (err) {
          setError(
            /banned/i.test(err.message)
              ? "Hesabınız kapatılmış. Market yöneticinizle görüşün."
              : err.message.includes("Invalid")
                ? "E-posta veya şifre hatalı."
                : /confirm/i.test(err.message)
                  ? "E-posta adresiniz henüz doğrulanmamış. Yöneticinize haber verin."
                  : err.message,
          );
          return;
        }
        router.replace("/");
      } else if (mode === "signup") {
        if (password.length < 8) {
          setError("Şifre en az 8 karakter olmalı.");
          return;
        }
        const { data, error: err } = await sb.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { full_name: fullName.trim() } },
        });
        if (err) {
          setError(
            /already|registered/i.test(err.message)
              ? "Bu e-postayla bir hesap zaten var. Giriş yapın ya da şifrenizi unuttuysanız talep gönderin."
              : /signups? not allowed|disabled/i.test(err.message)
                ? "Yeni hesap açma şu an kapalı. Market yöneticinizle görüşün."
                : err.message,
          );
          return;
        }
        if (data.session) {
          router.replace("/"); // onay bekleniyor ekranı gösterilir
        } else {
          setInfo("Hesabınız oluşturuldu. Yönetici onayladıktan sonra giriş yapabilirsiniz.");
          switchModeKeepInfo("login");
        }
      } else {
        await requestPasswordReset(email);
        setInfo("Talebiniz yöneticiye iletildi. Yöneticiniz size yeni bir şifre verecek.");
      }
    } catch (ex) {
      setError((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const switchModeKeepInfo = (m: Mode) => setMode(m);

  const title = mode === "login" ? "Giriş Yap" : mode === "signup" ? "Hesap Oluştur" : "Şifremi Unuttum";

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-900 p-6">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-4 rounded-3xl bg-white p-6 shadow-xl">
        <div className="flex flex-col items-center gap-2 pb-2">
          <CalendarClock className="h-14 w-14 text-red-600" aria-hidden />
          <h1 className="text-3xl font-black text-slate-900">SKT Kontrol</h1>
          <p className="text-center text-lg font-bold text-slate-700">{title}</p>
        </div>
        {configError && <p className="rounded-xl bg-red-50 p-3 font-semibold text-red-900">{configError}</p>}
        {mode === "signup" && (
          <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
            Ad Soyad
            <input
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
            />
          </label>
        )}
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
        {mode !== "forgot" && (
          <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
            {mode === "signup" ? "Şifre (en az 8 karakter)" : "Şifre"}
            <input
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={mode === "signup" ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
            />
          </label>
        )}
        {mode === "forgot" && (
          <p className="text-base text-slate-700">
            E-postanızı yazın. Talebiniz market yöneticisine düşer, yöneticiniz size yeni bir şifre verir.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-900">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="rounded-xl bg-green-50 p-3 font-semibold text-green-900">
            {info}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || Boolean(configError)}
          className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-blue-700 text-xl font-extrabold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="h-6 w-6 animate-spin" />}
          {mode === "login" ? "Giriş Yap" : mode === "signup" ? "Hesap Oluştur" : "Talep Gönder"}
        </button>
        <div className="flex flex-col gap-1 pt-1">
          {mode !== "login" && (
            <button type="button" onClick={() => switchMode("login")} className="h-12 text-base font-bold text-blue-800">
              Girişe dön
            </button>
          )}
          {mode !== "signup" && (
            <button type="button" onClick={() => switchMode("signup")} className="h-12 text-base font-bold text-blue-800">
              Hesabınız yok mu? Hesap oluşturun
            </button>
          )}
          {mode !== "forgot" && (
            <button type="button" onClick={() => switchMode("forgot")} className="h-12 text-base font-bold text-slate-600">
              Şifrenizi mi unuttunuz?
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
