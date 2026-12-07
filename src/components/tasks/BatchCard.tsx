"use client";

import { useState } from "react";
import { ArchiveX, Loader2, PackageMinus, Percent, Tag } from "lucide-react";
import { diffDays, formatTR, remainingLabel, type ISODate } from "@/lib/dates";
import type { BatchWithProduct, ResolveAction } from "@/lib/types";

export type Tone = "urgent" | "expired" | "upcoming";

const TONE_STYLES: Record<Tone, { border: string; badge: string }> = {
  urgent: { border: "border-l-red-600", badge: "bg-red-600 text-white" },
  expired: { border: "border-l-black", badge: "bg-black text-white" },
  upcoming: { border: "border-l-amber-400", badge: "bg-amber-400 text-black" },
};

const ACTIONS: Array<{ action: ResolveAction; label: string; icon: typeof PackageMinus; cls: string }> = [
  { action: "pulled", label: "Raftan Çekildi", icon: PackageMinus, cls: "bg-blue-700 active:bg-blue-800 text-white" },
  { action: "discounted", label: "İndirime Alındı", icon: Percent, cls: "bg-amber-500 active:bg-amber-600 text-black" },
  { action: "waste", label: "Fire / İade", icon: ArchiveX, cls: "bg-slate-800 active:bg-black text-white" },
];

export function BatchCard({
  batch,
  tone,
  today,
  onAction,
}: {
  batch: BatchWithProduct;
  tone: Tone;
  today: ISODate;
  onAction: (batch: BatchWithProduct, action: ResolveAction) => Promise<void>;
}) {
  const [pending, setPending] = useState<ResolveAction | null>(null);
  const daysToExpiry = diffDays(today, batch.expiry_date);
  const daysToPull = diffDays(today, batch.pull_date);
  const style = TONE_STYLES[tone];

  // SKT geçmiş partide indirim seçeneği gösterilmez: yalnızca çekme veya fire
  const actions = tone === "expired" ? ACTIONS.filter((a) => a.action !== "discounted") : ACTIONS;

  const run = async (action: ResolveAction) => {
    setPending(action);
    try {
      await onAction(batch, action);
    } finally {
      setPending(null);
    }
  };

  return (
    <article className={`overflow-hidden rounded-2xl border-l-8 bg-white shadow-sm ${style.border}`}>
      <div className="flex gap-3 p-3">
        {batch.product.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={batch.product.image_url}
            alt=""
            loading="lazy"
            className="h-24 w-24 shrink-0 rounded-xl bg-slate-100 object-contain"
          />
        ) : (
          <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-slate-200">
            <Tag className="h-10 w-10 text-slate-500" aria-hidden />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-extrabold leading-tight text-slate-900">{batch.product.name}</h3>
          <p className="font-mono text-sm text-slate-600">{batch.product.barcode}</p>
          <p className="text-sm font-semibold text-slate-600">{batch.product.category?.name ?? "Kategorisiz"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`rounded-lg px-2 py-1 text-base font-extrabold ${style.badge}`}>
              {tone === "upcoming" ? `Çekim: ${remainingLabel(daysToPull).replace("kaldı", "sonra")}` : remainingLabel(daysToExpiry)}
            </span>
            <span className="rounded-lg bg-slate-200 px-2 py-1 text-base font-bold text-slate-900">
              {batch.quantity} adet
            </span>
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 border-t border-slate-200 px-3 py-2 text-base">
        <div>
          <dt className="text-xs font-bold uppercase text-slate-500">SKT</dt>
          <dd className="font-extrabold tabular-nums text-slate-900">{formatTR(batch.expiry_date)}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase text-slate-500">Çekim Tarihi</dt>
          <dd className="font-extrabold tabular-nums text-slate-900">{formatTR(batch.pull_date)}</dd>
        </div>
      </dl>
      <div className={`grid gap-1 p-1 ${actions.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {actions.map(({ action, label, icon: Icon, cls }) => (
          <button
            key={action}
            type="button"
            disabled={pending !== null}
            onClick={() => void run(action)}
            className={`flex h-20 flex-col items-center justify-center gap-1 rounded-xl text-sm font-extrabold disabled:opacity-60 ${cls}`}
          >
            {pending === action ? <Loader2 className="h-7 w-7 animate-spin" /> : <Icon className="h-7 w-7" aria-hidden />}
            {label}
          </button>
        ))}
      </div>
    </article>
  );
}
