"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, ScanLine } from "lucide-react";
import { applyBatchAction, fetchTaskBuckets, UPCOMING_WINDOW_DAYS, type TaskBuckets } from "@/lib/api";
import { formatTRLong, todayTR } from "@/lib/dates";
import type { BatchWithProduct, ResolveAction } from "@/lib/types";
import { BatchCard, type Tone } from "./BatchCard";

const ACTION_DONE: Record<ResolveAction, string> = {
  pulled: "raftan çekildi",
  discounted: "indirime alındı",
  waste: "fire/iade olarak kaydedildi",
};

const SECTIONS: Array<{ key: keyof Omit<TaskBuckets, "today">; tone: Tone; emoji: string; title: string; empty: string }> = [
  { key: "urgent", tone: "urgent", emoji: "🔴", title: "Acil / Bugün Çekilmeli", empty: "Bugün çekilecek ürün yok." },
  { key: "expired", tone: "expired", emoji: "⚫", title: "SKT Geçmiş (Acil İmha/İade)", empty: "SKT'si geçmiş ürün yok." },
  {
    key: "upcoming",
    tone: "upcoming",
    emoji: "🟡",
    title: "Yaklaşanlar",
    empty: `Önümüzdeki ${UPCOMING_WINDOW_DAYS} günde çekilecek ürün yok.`,
  },
];

export function TaskList() {
  const [data, setData] = useState<TaskBuckets | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      fetchTaskBuckets()
        .then((next) => {
          setData(next);
          setError(null);
        })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false)),
    [],
  );

  const load = useCallback(() => {
    setLoading(true);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    // İlk yükleme ve uygulamaya geri dönüldüğünde (gün değişmiş olabilir) yenile
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => void refresh(), 5 * 60_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  const onAction = async (batch: BatchWithProduct, action: ResolveAction) => {
    try {
      await applyBatchAction(batch.id, action);
      if ("vibrate" in navigator) navigator.vibrate?.(60);
      setData((prev) =>
        prev
          ? {
              ...prev,
              urgent: prev.urgent.filter((b) => b.id !== batch.id),
              expired: prev.expired.filter((b) => b.id !== batch.id),
              upcoming: prev.upcoming.filter((b) => b.id !== batch.id),
            }
          : prev,
      );
      setToast(`${batch.product.name}: ${ACTION_DONE[action]}`);
    } catch (e) {
      setError((e as Error).message);
      void refresh();
    }
  };

  const today = data?.today ?? todayTR();
  const total = data ? data.urgent.length + data.expired.length : 0;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold uppercase text-slate-500">Bugün</p>
          <p className="text-2xl font-extrabold text-slate-900">{formatTRLong(today)}</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow active:bg-slate-200"
          aria-label="Listeyi yenile"
        >
          <RefreshCw className={`h-7 w-7 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {data && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <Counter value={data.urgent.length} label="Acil" cls="bg-red-600 text-white" />
          <Counter value={data.expired.length} label="SKT Geçmiş" cls="bg-black text-white" />
          <Counter value={data.upcoming.length} label="Yaklaşan" cls="bg-amber-400 text-black" />
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-4 text-lg font-semibold text-red-900">
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="flex justify-center py-16">
          <Loader2 className="h-12 w-12 animate-spin text-slate-500" aria-label="Yükleniyor" />
        </div>
      )}

      {data && total === 0 && data.upcoming.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-green-700 p-8 text-center text-white">
          <CheckCircle2 className="h-16 w-16" aria-hidden />
          <p className="text-2xl font-extrabold">Bugün toplanacak ürün yok</p>
          <Link href="/tara" className="mt-2 flex h-16 items-center gap-2 rounded-2xl bg-white px-6 text-xl font-extrabold text-green-800">
            <ScanLine className="h-7 w-7" aria-hidden />
            Ürün Tara
          </Link>
        </div>
      )}

      {data &&
        SECTIONS.map(({ key, tone, emoji, title, empty }) => {
          const items = data[key];
          if (items.length === 0 && total === 0 && data.upcoming.length === 0) return null;
          return (
            <section key={key} aria-labelledby={`sec-${key}`} className="flex flex-col gap-3">
              <h2 id={`sec-${key}`} className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
                <span aria-hidden>{emoji}</span>
                {title}
                <span className="ml-auto rounded-full bg-slate-900 px-3 py-0.5 text-base text-white">{items.length}</span>
              </h2>
              {items.length === 0 ? (
                <p className="rounded-2xl bg-white p-4 text-base font-semibold text-slate-600">{empty}</p>
              ) : (
                items.map((b) => <BatchCard key={b.id} batch={b} tone={tone} today={today} onAction={onAction} />)
              )}
            </section>
          );
        })}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-24 z-40 flex items-center gap-2 rounded-2xl bg-slate-900 p-4 text-lg font-bold text-white shadow-xl"
        >
          <CheckCircle2 className="h-6 w-6 shrink-0 text-green-400" aria-hidden />
          {toast}
        </div>
      )}
    </div>
  );
}

function Counter({ value, label, cls }: { value: number; label: string; cls: string }) {
  return (
    <div className={`rounded-2xl p-3 ${cls}`}>
      <p className="text-3xl font-black tabular-nums">{value}</p>
      <p className="text-sm font-bold">{label}</p>
    </div>
  );
}
