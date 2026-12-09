"use client";

import { useState } from "react";
import { Hourglass, Loader2, LogOut, RefreshCw } from "lucide-react";
import { useAuth } from "./AuthProvider";

/** Hesabı açılmış ama yönetici onayı bekleyen kullanıcıya gösterilen ekran. */
export function PendingApproval({ name, onSignOut }: { name: string | null; onSignOut: () => void }) {
  const { refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-900 p-6">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl bg-white p-6 text-center">
        <Hourglass className="h-14 w-14 text-amber-500" aria-hidden />
        <h1 className="text-2xl font-black text-slate-900">Onay bekleniyor</h1>
        <p className="text-lg text-slate-700">
          {name ? `${name}, hesabınız` : "Hesabınız"} oluşturuldu. Market yöneticisi onayladığında uygulamayı kullanmaya başlayabilirsiniz.
        </p>
        <button
          type="button"
          onClick={async () => {
            setChecking(true);
            await refreshProfile();
            setChecking(false);
          }}
          className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-blue-700 text-xl font-extrabold text-white active:bg-blue-800"
        >
          {checking ? <Loader2 className="h-6 w-6 animate-spin" /> : <RefreshCw className="h-6 w-6" aria-hidden />}
          Onaylandı mı? Kontrol et
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-slate-200 text-lg font-bold text-slate-900"
        >
          <LogOut className="h-5 w-5" aria-hidden />
          Çıkış
        </button>
      </div>
    </main>
  );
}
