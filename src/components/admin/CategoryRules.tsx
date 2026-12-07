"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Minus, Plus, PlusCircle } from "lucide-react";
import { createCategory, listCategories, updateCategoryDays } from "@/lib/api";
import type { Category } from "@/lib/types";

/**
 * Kategori bazlı "SKT'den kaç gün önce çekilsin" kuralları.
 * Kural değişince aktif partilerin çekim tarihleri veritabanı tetikleyicisi
 * ile otomatik yeniden hesaplanır.
 */
export function CategoryRules() {
  const [items, setItems] = useState<Category[]>([]);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [newDays, setNewDays] = useState(7);

  const load = () =>
    listCategories()
      .then((rows) => {
        setItems(rows);
        setDraft(Object.fromEntries(rows.map((r) => [r.id, r.pull_days_before])));
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));

  useEffect(() => {
    void load();
  }, []);

  const change = (id: string, delta: number) =>
    setDraft((d) => ({ ...d, [id]: Math.max(0, Math.min(365, (d[id] ?? 0) + delta)) }));

  const save = async (c: Category) => {
    setSavingId(c.id);
    setError(null);
    try {
      await updateCategoryDays(c.id, draft[c.id]);
      setItems((list) => list.map((x) => (x.id === c.id ? { ...x, pull_days_before: draft[c.id] } : x)));
      setSavedId(c.id);
      setTimeout(() => setSavedId((s) => (s === c.id ? null : s)), 1500);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingId(null);
    }
  };

  const add = async () => {
    const name = newName.trim();
    if (name.length < 2) return;
    setError(null);
    try {
      await createCategory(name, newDays);
      setNewName("");
      setNewDays(7);
      await load();
    } catch (e) {
      setError((e as Error).message.includes("duplicate") ? "Bu adla bir kategori zaten var." : (e as Error).message);
    }
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="rules-title">
      <h2 id="rules-title" className="text-2xl font-extrabold text-slate-900">
        Kategori Çekim Kuralları
      </h2>
      <p className="text-base text-slate-700">
        Ürünler SKT&apos;den belirtilen gün kadar önce “Acil” listesine düşer. Değişiklik, raftaki aktif partilere hemen uygulanır.
      </p>
      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 font-semibold text-red-900">
          {error}
        </div>
      )}
      {loading && <Loader2 className="mx-auto h-10 w-10 animate-spin text-slate-500" aria-label="Yükleniyor" />}
      <ul className="flex flex-col gap-2">
        {items.map((c) => {
          const value = draft[c.id] ?? c.pull_days_before;
          const dirty = value !== c.pull_days_before;
          return (
            <li key={c.id} className="flex flex-col gap-2 rounded-2xl bg-white p-3">
              <span className="text-lg font-bold text-slate-900">{c.name}</span>
              <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => change(c.id, -1)}
                className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200 active:bg-slate-300"
                aria-label={`${c.name} gün azalt`}
              >
                <Minus className="h-6 w-6" />
              </button>
              <span className="w-16 text-center text-2xl font-black tabular-nums" aria-live="polite">
                {value}
                <span className="block text-xs font-bold text-slate-500">gün</span>
              </span>
              <button
                type="button"
                onClick={() => change(c.id, 1)}
                className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200 active:bg-slate-300"
                aria-label={`${c.name} gün artır`}
              >
                <Plus className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => void save(c)}
                disabled={!dirty || savingId === c.id}
                className="ml-auto flex h-12 w-28 items-center justify-center rounded-xl bg-green-700 text-base font-extrabold text-white disabled:bg-slate-300 disabled:text-slate-600"
              >
                {savingId === c.id ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : savedId === c.id ? (
                  <Check className="h-6 w-6" aria-label="Kaydedildi" />
                ) : (
                  "Kaydet"
                )}
              </button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2 rounded-2xl border-2 border-dashed border-slate-400 bg-white p-3">
        <label htmlFor="new-cat" className="text-base font-bold text-slate-800">
          Yeni kategori
        </label>
        <input
          id="new-cat"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Ör. Organik Ürünler"
          className="h-12 rounded-xl border-2 border-slate-300 px-3 text-lg"
        />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setNewDays((d) => Math.max(0, d - 1))} className="h-12 w-12 rounded-xl bg-slate-200" aria-label="Gün azalt">
            <Minus className="mx-auto h-6 w-6" />
          </button>
          <span className="w-20 text-center text-xl font-black">{newDays} gün</span>
          <button type="button" onClick={() => setNewDays((d) => Math.min(365, d + 1))} className="h-12 w-12 rounded-xl bg-slate-200" aria-label="Gün artır">
            <Plus className="mx-auto h-6 w-6" />
          </button>
          <button
            type="button"
            onClick={() => void add()}
            disabled={newName.trim().length < 2}
            className="ml-auto flex h-12 items-center gap-2 rounded-xl bg-slate-900 px-4 font-extrabold text-white disabled:opacity-40"
          >
            <PlusCircle className="h-5 w-5" aria-hidden />
            Ekle
          </button>
        </div>
      </div>
    </section>
  );
}
