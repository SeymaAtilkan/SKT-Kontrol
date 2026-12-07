"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchRecentActions, fetchSummary, type RecentAction } from "@/lib/api";
import { addDays, formatTR, startOfWeekTR, toTRDate, todayTR } from "@/lib/dates";
import type { Summary } from "@/lib/types";

type Range = "day" | "week";

const ACTION_LABEL: Record<string, string> = {
  added: "Eklendi",
  pulled: "Raftan çekildi",
  discounted: "İndirime alındı",
  waste: "Fire / İade",
};

function pct(part: number, whole: number): string {
  if (!whole) return "—";
  return `%${Math.round((part / whole) * 100)}`;
}

/**
 * Günlük / haftalık özet.
 *  - Toplanması gereken: çekim tarihi aralıkta olan partiler
 *  - Zamanında toplanan: çekim tarihinde ya da öncesinde çekilen/indirime alınan
 *  - Fire oranı: fire adedi / (çekilen + indirime alınan + fire) adedi
 */
export function SummaryPanel() {
  const [range, setRange] = useState<Range>("day");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [recent, setRecent] = useState<RecentAction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const today = todayTR();
    const start = range === "day" ? today : startOfWeekTR(today);
    const end = range === "day" ? today : addDays(start, 6);
    let cancelled = false;
    Promise.all([fetchSummary(start, end), fetchRecentActions(15)])
      .then(([s, r]) => {
        if (cancelled) return;
        setSummary(s);
        setRecent(r);
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [range]);

  const closedUnits = summary ? summary.pulled_units + summary.discounted_units + summary.waste_units : 0;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="summary-title">
      <div className="flex items-center justify-between">
        <h2 id="summary-title" className="text-2xl font-extrabold text-slate-900">
          Özet
        </h2>
        <div className="flex rounded-xl bg-slate-200 p-1" role="tablist">
          {(["day", "week"] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={range === r}
              onClick={() => {
                if (r === range) return;
                setLoading(true);
                setRange(r);
              }}
              className={`h-11 rounded-lg px-4 text-base font-extrabold ${range === r ? "bg-slate-900 text-white" : "text-slate-700"}`}
            >
              {r === "day" ? "Bugün" : "Bu Hafta"}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 font-semibold text-red-900">
          {error}
        </div>
      )}
      {loading && !summary && <Loader2 className="mx-auto h-10 w-10 animate-spin text-slate-500" aria-label="Yükleniyor" />}

      {summary && (
        <>
          <p className="text-sm font-semibold text-slate-600">
            {summary.start === summary.end
              ? formatTR(summary.start)
              : `${formatTR(summary.start)} – ${formatTR(summary.end)}`}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Toplanması gereken parti" value={String(summary.due_batches)} sub={`${summary.due_units} adet`} />
            <Stat
              label="Zamanında toplanan"
              value={pct(summary.handled_on_time, summary.due_batches)}
              sub={`${summary.handled_on_time} parti`}
              tone="good"
            />
            <Stat label="Geç toplanan" value={String(summary.handled_late)} sub="parti" tone={summary.handled_late ? "warn" : undefined} />
            <Stat label="Bekleyen" value={String(summary.pending)} sub="parti hâlâ rafta" tone={summary.pending ? "bad" : undefined} />
            <Stat
              label="Fire oranı"
              value={pct(summary.waste_units, closedUnits)}
              sub={`${summary.waste_units} / ${closedUnits} adet`}
              tone={summary.waste_units ? "bad" : "good"}
            />
            <Stat label="İndirime alınan" value={String(summary.discounted_units)} sub="adet" />
            <Stat label="Raftan çekilen" value={String(summary.pulled_units)} sub="adet" />
            <Stat label="Yeni eklenen" value={String(summary.added_units)} sub="adet" />
          </div>
        </>
      )}

      {recent.length > 0 && (
        <div className="rounded-2xl bg-white p-3">
          <h3 className="mb-2 text-lg font-extrabold text-slate-900">Son İşlemler</h3>
          <ul className="divide-y divide-slate-200">
            {recent.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-base">
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">
                  {r.batch?.product?.name ?? "Silinmiş ürün"}
                </span>
                <span className="shrink-0 text-slate-700">
                  {ACTION_LABEL[r.action_type] ?? r.action_type} · {r.quantity} ad.
                </span>
                <span className="shrink-0 text-sm tabular-nums text-slate-500">{formatTR(toTRDate(r.performed_at))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "good" | "warn" | "bad" }) {
  const cls =
    tone === "good"
      ? "border-green-600"
      : tone === "warn"
        ? "border-amber-500"
        : tone === "bad"
          ? "border-red-600"
          : "border-slate-300";
  return (
    <div className={`rounded-2xl border-l-8 bg-white p-3 ${cls}`}>
      <p className="text-sm font-bold text-slate-600">{label}</p>
      <p className="text-3xl font-black tabular-nums text-slate-900">{value}</p>
      <p className="text-sm text-slate-600">{sub}</p>
    </div>
  );
}
