"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, Loader2, UserRoundPlus, X } from "lucide-react";
import { approveUser, deleteStaff, listPendingUsers, listResetRequests, type OpenResetRequest, type PendingUser } from "@/lib/api";
import { formatTR, toTRDate } from "@/lib/dates";

/**
 * Yönetim ekranının en üstünde: onay bekleyen yeni hesaplar ve açık
 * "şifremi unuttum" talepleri. Bekleyen bir şey yoksa hiç görünmez.
 */
export function PendingApprovals() {
  const [pending, setPending] = useState<PendingUser[]>([]);
  const [resets, setResets] = useState<OpenResetRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([listPendingUsers(), listResetRequests()])
      .then(([p, r]) => {
        setPending(p);
        setResets(r);
      })
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    void refresh();
  }, []);

  const run = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
      setNotice(done);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  if (!pending.length && !resets.length && !error && !notice) return null;

  return (
    <section className="flex flex-col gap-3 rounded-3xl border-4 border-amber-400 bg-amber-50 p-3" aria-labelledby="pending-title">
      <h2 id="pending-title" className="text-2xl font-extrabold text-slate-900">
        Bekleyen İşler
      </h2>
      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 font-semibold text-red-900">
          {error}
        </div>
      )}
      {notice && <p className="rounded-xl bg-green-100 p-2 font-bold text-green-900">{notice}</p>}

      {pending.map((u) => (
        <div key={u.id} className="flex flex-col gap-2 rounded-2xl bg-white p-3">
          <div className="flex items-start gap-2">
            <UserRoundPlus className="mt-1 h-6 w-6 shrink-0 text-amber-600" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold text-slate-900">{u.full_name ?? "İsimsiz"}</p>
              <p className="truncate text-sm text-slate-600">{u.email}</p>
              <p className="text-sm text-slate-600">Kayıt: {formatTR(toTRDate(u.created_at))} · onay bekliyor</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busyId === u.id}
              onClick={() => void run(u.id, () => deleteStaff(u.id), `${u.full_name ?? u.email} reddedildi.`)}
              className="flex h-14 items-center justify-center gap-2 rounded-xl bg-slate-200 text-lg font-bold text-slate-900 disabled:opacity-50"
            >
              <X className="h-5 w-5" aria-hidden />
              Reddet
            </button>
            <button
              type="button"
              disabled={busyId === u.id}
              onClick={() => void run(u.id, () => approveUser(u.id), `${u.full_name ?? u.email} onaylandı.`)}
              className="flex h-14 items-center justify-center gap-2 rounded-xl bg-green-700 text-lg font-extrabold text-white disabled:opacity-50"
            >
              {busyId === u.id ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" aria-hidden />}
              Onayla
            </button>
          </div>
        </div>
      ))}

      {resets.map((r) => (
        <div key={r.user_id} className="flex items-start gap-2 rounded-2xl bg-white p-3">
          <KeyRound className="mt-1 h-6 w-6 shrink-0 text-amber-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold text-slate-900">{r.full_name ?? r.email} şifresini unuttu</p>
            <p className="text-sm text-slate-700">
              Aşağıdaki Çalışanlar listesinde bu kişinin <b>Yeni şifre</b> butonuna basıp çıkan şifreyi iletin.
            </p>
          </div>
        </div>
      ))}
    </section>
  );
}
