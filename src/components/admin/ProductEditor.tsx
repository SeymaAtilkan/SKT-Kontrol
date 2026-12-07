"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, Pencil, Search, Tag, X } from "lucide-react";
import { listCategories, searchProducts, updateProduct, type ProductRow } from "@/lib/api";
import type { Category } from "@/lib/types";

/**
 * Yönetici için ürün adı / kategori düzeltme. Kategori değişirse raftaki
 * aktif partilerin çekim tarihleri veritabanında otomatik yeniden hesaplanır.
 */
export function ProductEditor() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    listCategories()
      .then(setCategories)
      .catch((e: Error) => setError(e.message));
  }, []);

  // Yazmayı bitirince ara (300 ms bekleme)
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      searchProducts(query)
        .then((rows) => {
          if (!cancelled) {
            setItems(rows);
            setError(null);
          }
        })
        .catch((e: Error) => !cancelled && setError(e.message))
        .finally(() => !cancelled && setLoading(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? "Kategorisiz";

  const onSaved = (row: ProductRow) => {
    setItems((list) => list.map((x) => (x.id === row.id ? row : x)));
    setEditingId(null);
    setSavedId(row.id);
    setTimeout(() => setSavedId((s) => (s === row.id ? null : s)), 1500);
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="products-title">
      <h2 id="products-title" className="text-2xl font-extrabold text-slate-900">
        Ürünler
      </h2>
      <p className="text-base text-slate-700">Yanlış okunan ürün adını ya da kategorisini buradan düzeltin.</p>
      <label className="relative block">
        <span className="sr-only">Ürün ara</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-6 w-6 -translate-y-1/2 text-slate-500" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setLoading(true);
            setQuery(e.target.value);
          }}
          placeholder="Ürün adı veya barkod"
          className="h-14 w-full rounded-2xl border-2 border-slate-300 bg-white pl-12 pr-3 text-lg"
          autoComplete="off"
        />
      </label>

      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 font-semibold text-red-900">
          {error}
        </div>
      )}
      {loading && items.length === 0 && (
        <Loader2 className="mx-auto h-10 w-10 animate-spin text-slate-500" aria-label="Yükleniyor" />
      )}
      {!loading && items.length === 0 && !error && (
        <p className="rounded-2xl bg-white p-4 font-semibold text-slate-600">
          {query ? "Bu aramayla eşleşen ürün yok." : "Henüz ürün eklenmemiş."}
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {items.map((p) =>
          editingId === p.id ? (
            <EditRow key={p.id} product={p} categories={categories} onCancel={() => setEditingId(null)} onSaved={onSaved} />
          ) : (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
              {p.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.image_url} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg bg-slate-100 object-contain" />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-200">
                  <Tag className="h-6 w-6 text-slate-500" aria-hidden />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold leading-tight text-slate-900">{p.name}</p>
                <p className="font-mono text-sm text-slate-600">{p.barcode}</p>
                <p className="text-sm font-semibold text-slate-600">
                  {catName(p.category_id)} · rafta {p.active_batches} parti
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingId(p.id)}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-200 active:bg-slate-300"
                aria-label={`${p.name} düzenle`}
              >
                {savedId === p.id ? <Check className="h-6 w-6 text-green-700" /> : <Pencil className="h-6 w-6" />}
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function EditRow({
  product,
  categories,
  onCancel,
  onSaved,
}: {
  product: ProductRow;
  categories: Category[];
  onCancel: () => void;
  onSaved: (row: ProductRow) => void;
}) {
  const [name, setName] = useState(product.name);
  const [categoryId, setCategoryId] = useState(product.category_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== product.name || categoryId !== product.category_id;
  const categoryChanged = categoryId !== product.category_id;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateProduct(product.id, { name, category_id: categoryId });
      onSaved({ ...product, name: name.trim(), category_id: categoryId });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex flex-col gap-3 rounded-2xl border-4 border-blue-700 bg-white p-3">
      <p className="font-mono text-sm text-slate-600">{product.barcode}</p>
      <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
        Ürün adı
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
          autoComplete="off"
        />
      </label>
      <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
        Kategori
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="h-14 rounded-xl border-2 border-slate-400 bg-white px-3 text-lg font-normal"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.pull_days_before} gün)
            </option>
          ))}
        </select>
      </label>
      {categoryChanged && product.active_batches > 0 && (
        <p className="rounded-xl bg-amber-100 p-2 text-base font-semibold text-amber-950">
          Raftaki {product.active_batches} partinin çekim tarihi yeni kategoriye göre yeniden hesaplanacak.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-2 font-semibold text-red-900">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-slate-200 text-lg font-bold text-slate-900 active:bg-slate-300"
        >
          <X className="h-5 w-5" aria-hidden />
          Vazgeç
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || !changed || name.trim().length < 2}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-green-700 text-lg font-extrabold text-white disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" aria-hidden />}
          Kaydet
        </button>
      </div>
    </li>
  );
}
