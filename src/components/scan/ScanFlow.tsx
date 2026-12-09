"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarSearch,
  Check,
  Flashlight,
  FlashlightOff,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ScanLine,
  Tag,
  X,
} from "lucide-react";
import { listCategories, lookupProduct, readExpiry, readLabel, registerScan } from "@/lib/api";
import { addDays, diffDays, formatTR, formatTRLong, remainingLabel, todayTR, type ISODate } from "@/lib/dates";
import type { Category } from "@/lib/types";
import { createBarcodeDecoder, type BarcodeDecoder } from "./barcode-detect";
import { captureFrame } from "./capture";
import { feedbackError, feedbackSaved, feedbackSuccess, unlockAudio } from "./feedback";
import { useCamera } from "./useCamera";

type Step = "idle" | "barcode" | "lookup" | "label" | "expiry" | "confirm" | "saving" | "done";

interface ProductDraft {
  barcode: string;
  source: "local" | "openfoodfacts" | "none";
  name: string | null;
  imageUrl: string | null;
  categoryId: string | null;
  isNew: boolean;
}

interface ExpiryDraft {
  date: ISODate;
  precision: "day" | "month";
  rawText: string;
  manual: boolean;
}

const SCAN_INTERVAL_MS = 120;
const MAX_QTY = 999;

export function ScanFlow() {
  const {
    videoRef,
    active: cameraActive,
    error: cameraError,
    start: startCamera,
    stop: stopCamera,
    torchAvailable,
    torchOn,
    toggleTorch,
  } = useCamera();
  const [step, setStep] = useState<Step>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [product, setProduct] = useState<ProductDraft | null>(null);
  const [expiry, setExpiry] = useState<ExpiryDraft | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [labelFailures, setLabelFailures] = useState(0);
  const [manualName, setManualName] = useState("");
  const [savedCount, setSavedCount] = useState(0);
  const decoderRef = useRef<BarcodeDecoder | null>(null);
  const nextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (nextTimerRef.current) clearTimeout(nextTimerRef.current);
    },
    [],
  );
  const [pickedDate, setPickedDate] = useState("");

  useEffect(() => {
    listCategories()
      .then(setCategories)
      .catch((e: Error) => setError(e.message));
  }, []);

  // Uygulama arka plana alınınca kamerayı kapat (pil ve gizlilik)
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") {
        if (nextTimerRef.current) clearTimeout(nextTimerRef.current);
        stopCamera();
        setStep((s) => (s === "saving" ? s : "idle"));
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [stopCamera]);

  const resetForNext = useCallback(() => {
    setProduct(null);
    setExpiry(null);
    setQuantity(1);
    setLabelFailures(0);
    setManualName("");
    setPickedDate("");
    setError(null);
    setStep("barcode");
  }, []);

  const handleBarcode = useCallback(async (code: string) => {
    feedbackSuccess();
    setStep("lookup");
    setError(null);
    try {
      const res = await lookupProduct(code);
      const p = res.product;
      const draft: ProductDraft = {
        barcode: code,
        source: res.source,
        name: p?.name ?? null,
        imageUrl: p?.image_url ?? null,
        categoryId: p?.category_id ?? null,
        isNew: res.source !== "local",
      };
      setProduct(draft);
      // Ad yoksa (yerel/özel ürün) bir kereliğine etiket Vision ile okunur
      setStep(draft.name ? "expiry" : "label");
    } catch (e) {
      feedbackError();
      setError((e as Error).message);
      setStep("barcode");
    }
  }, []);

  // Barkod okuma döngüsü
  useEffect(() => {
    if (step !== "barcode" || !cameraActive) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let last: string | null = null;

    const tick = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      try {
        decoderRef.current ??= await createBarcodeDecoder();
        const code = video ? await decoderRef.current.decode(video) : null;
        if (cancelled) return;
        // Yanlış okumayı önlemek için aynı kod art arda iki karede görülmeli
        if (code && code === last) {
          void handleBarcode(code);
          return;
        }
        last = code;
      } catch {
        /* sonraki karede tekrar dene */
      }
      timer = setTimeout(tick, SCAN_INTERVAL_MS);
    };
    timer = setTimeout(tick, SCAN_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [step, cameraActive, videoRef, handleBarcode]);

  const startScanning = async () => {
    unlockAudio();
    setError(null);
    const ok = await startCamera();
    if (ok) resetForNext();
  };

  // Raf sayımında aynı ürünün farklı SKT'li partileri için barkodu tekrar okutmadan tarihe geç
  const sameProductAnotherDate = () => {
    if (nextTimerRef.current) clearTimeout(nextTimerRef.current);
    if (!product) return;
    setProduct({ ...product, source: "local", isNew: false });
    setExpiry(null);
    setQuantity(1);
    setPickedDate("");
    setError(null);
    setStep("expiry");
  };

  const finish = () => {
    if (nextTimerRef.current) clearTimeout(nextTimerRef.current);
    stopCamera();
    setProduct(null);
    setExpiry(null);
    setStep("idle");
  };

  const grab = (): string | null => {
    const video = videoRef.current;
    if (!video) return null;
    try {
      return captureFrame(video);
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };

  const onReadLabel = async () => {
    const image = grab();
    if (!image || !product) return;
    setBusy(true);
    setError(null);
    try {
      const r = await readLabel(image);
      feedbackSuccess();
      setProduct({ ...product, name: r.name, categoryId: product.categoryId ?? r.category_id });
      setStep("expiry");
    } catch (e) {
      feedbackError();
      setLabelFailures((n) => n + 1);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onManualName = () => {
    const name = manualName.trim();
    if (!product || name.length < 2) return;
    setProduct({ ...product, name });
    setStep("expiry");
  };

  const onReadDate = async () => {
    const image = grab();
    if (!image) return;
    setBusy(true);
    setError(null);
    try {
      const r = await readExpiry(image);
      if (!r.expiry_date || !r.precision) throw new Error("Tarih okunamadı.");
      feedbackSuccess();
      setExpiry({ date: r.expiry_date, precision: r.precision, rawText: r.raw_text, manual: false });
      setStep("confirm");
    } catch (e) {
      feedbackError();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };


  const onPickDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    setExpiry({ date: value, precision: "day", rawText: "", manual: true });
    setError(null);
    setStep("confirm");
  };

  const onConfirm = async () => {
    if (!product || !expiry || !product.name || !product.categoryId) return;
    setStep("saving");
    setError(null);
    try {
      await registerScan({
        barcode: product.barcode,
        name: product.name,
        categoryId: product.categoryId,
        imageUrl: product.imageUrl,
        expiryDate: expiry.date,
        quantity,
      });
      feedbackSaved();
      setSavedCount((n) => n + 1);
      setStep("done");
      nextTimerRef.current = setTimeout(() => resetForNext(), 3000);
    } catch (e) {
      feedbackError();
      setError((e as Error).message);
      setStep("confirm");
    }
  };

  const category = categories.find((c) => c.id === product?.categoryId) ?? null;
  const today = todayTR();
  const pullDate = expiry && category ? addDays(expiry.date, -category.pull_days_before) : null;
  const daysLeft = expiry ? diffDays(today, expiry.date) : null;
  const cameraVisible = cameraActive && ["barcode", "lookup", "label", "expiry"].includes(step);

  // Gizlenip yeniden gösterilen video iOS'ta duraklayabilir: tekrar oynat
  useEffect(() => {
    if (cameraVisible) void videoRef.current?.play().catch(() => undefined);
  }, [cameraVisible, videoRef]);

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Kamera önizleme: iOS Safari için playsInline + muted zorunlu */}
      <div
        className={`relative overflow-hidden rounded-3xl bg-black ${cameraVisible ? "block" : "hidden"}`}
        style={{ aspectRatio: "3 / 4", maxHeight: step === "barcode" ? "55dvh" : "42dvh" }}
      >
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          playsInline
          muted
          autoPlay
          disablePictureInPicture
          aria-label="Kamera görüntüsü"
        />
        <ScanOverlay step={step} />
        {torchAvailable && (
          <button
            type="button"
            onClick={() => void toggleTorch()}
            className="absolute right-3 top-3 flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white"
            aria-label={torchOn ? "Feneri kapat" : "Feneri aç"}
          >
            {torchOn ? <FlashlightOff className="h-7 w-7" /> : <Flashlight className="h-7 w-7" />}
          </button>
        )}
        {step === "lookup" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
            <Loader2 className="h-14 w-14 animate-spin text-white" aria-label="Ürün aranıyor" />
          </div>
        )}
      </div>

      {(error || cameraError) && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border-2 border-red-700 bg-red-50 p-4 text-lg font-semibold text-red-900">
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden />
          <span>{cameraError ?? error}</span>
        </div>
      )}

      {step === "idle" && (
        <div className="flex flex-col items-center gap-4 pt-6">
          <button
            type="button"
            onClick={() => void startScanning()}
            className="flex h-40 w-full flex-col items-center justify-center gap-3 rounded-3xl bg-blue-700 text-3xl font-extrabold text-white shadow-lg active:bg-blue-800"
          >
            <ScanLine className="h-16 w-16" aria-hidden />
            Ürün Tara
          </button>
          {savedCount > 0 && (
            <p className="text-lg font-semibold text-slate-700">Bu oturumda {savedCount} parti kaydedildi.</p>
          )}
          <p className="text-center text-base text-slate-600">
            Barkodu okutun, ardından kamerayı son kullanma tarihine tutun. Yazı yazmanız gerekmez.
          </p>
        </div>
      )}

      {product && step !== "idle" && step !== "barcode" && (
        <ProductCard product={product} categoryName={category?.name ?? null} />
      )}

      {step === "barcode" && (
        <StepHint number={1} title="Barkodu çerçeveye getirin" text="Okununca bip sesi duyacaksınız." />
      )}

      {step === "label" && product && (
        <div className="flex flex-col gap-3">
          <StepHint
            number={1}
            title="Yeni ürün: ön yüzünü gösterin"
            text="Bu ürün sistemde yok. Etiketi bir kez okuyup adını ve kategorisini otomatik dolduracağız."
          />
          <div className="sticky bottom-24 z-10">
            <BigButton onClick={() => void onReadLabel()} disabled={busy} color="blue" icon={busy ? Loader2 : Tag} spin={busy}>
            {busy ? "Okunuyor..." : "Etiketi Oku"}
          </BigButton>
          </div>
          {labelFailures >= 2 && (
            <div className="rounded-2xl bg-white p-4">
              <label htmlFor="manual-name" className="mb-2 block text-base font-bold text-slate-800">
                Etiket okunamadı. Son çare olarak ürün adını yazın:
              </label>
              <div className="flex gap-2">
                <input
                  id="manual-name"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  className="h-14 min-w-0 flex-1 rounded-xl border-2 border-slate-400 px-3 text-lg"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={onManualName}
                  disabled={manualName.trim().length < 2}
                  className="h-14 rounded-xl bg-slate-900 px-5 text-lg font-bold text-white disabled:opacity-40"
                >
                  Devam
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {step === "expiry" && (
        <div className="flex flex-col gap-3">
          <StepHint number={2} title="Kamerayı SKT'ye tutun" text="Tarih çerçevenin içinde ve net görünsün, sonra butona basın." />
          <div className="sticky bottom-24 z-10">
            <BigButton onClick={() => void onReadDate()} disabled={busy} color="blue" icon={busy ? Loader2 : CalendarSearch} spin={busy}>
            {busy ? "Okunuyor..." : "Tarihi Oku"}
          </BigButton>
          </div>
          {/* Yerel tarih seçici doğrudan dokunulan alanın üzerinde durur:
              iOS Safari gizli bir input'u programla açmaya izin vermez. */}
          <label className="relative flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-slate-400 bg-white text-lg font-bold text-slate-800 active:bg-slate-100">
            <Calendar className="h-6 w-6" aria-hidden />
            {pickedDate ? `Seçilen: ${formatTR(pickedDate)}` : "Okunmuyorsa takvimden seç"}
            <input
              type="date"
              value={pickedDate}
              min={addDays(today, -365)}
              aria-label="Son kullanma tarihini takvimden seç"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(e) => setPickedDate(e.target.value)}
            />
          </label>
          {pickedDate && (
            <button
              type="button"
              onClick={() => onPickDate(pickedDate)}
              className="flex h-16 items-center justify-center gap-2 rounded-2xl bg-green-700 text-xl font-extrabold text-white active:bg-green-800"
            >
              <Check className="h-7 w-7" aria-hidden />
              Bu tarihi kullan
            </button>
          )}
        </div>
      )}

      {(step === "confirm" || step === "saving") && product && expiry && (
        <div className="flex flex-col gap-4">
          <div
            className={`rounded-3xl border-4 p-5 text-center ${
              daysLeft !== null && daysLeft < 0 ? "border-black bg-slate-900 text-white" : "border-blue-700 bg-white text-slate-900"
            }`}
          >
            <p className="text-base font-bold uppercase tracking-wide opacity-80">Son Kullanma Tarihi</p>
            <p className="text-5xl font-black tabular-nums">{formatTR(expiry.date)}</p>
            <p className="mt-1 text-xl font-semibold">{formatTRLong(expiry.date)}</p>
            {daysLeft !== null && <p className="mt-2 text-2xl font-extrabold">{remainingLabel(daysLeft)}</p>}
            {expiry.precision === "month" && (
              <p className="mt-2 text-base font-semibold">Ambalajda yalnızca ay/yıl yazıyor: ayın son günü alındı.</p>
            )}
            {expiry.rawText && <p className="mt-2 text-sm opacity-70">Okunan: “{expiry.rawText}”</p>}
            {pullDate && category && (
              <p className="mt-3 rounded-xl bg-amber-100 p-2 text-lg font-bold text-amber-950">
                Raftan çekme: {formatTR(pullDate)} ({category.pull_days_before} gün önce)
              </p>
            )}
          </div>

          {!product.categoryId && (
            <CategoryPicker
              categories={categories}
              onPick={(id) => setProduct({ ...product, categoryId: id })}
            />
          )}

          <div className="flex items-center justify-between rounded-3xl bg-white p-3">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-200 active:bg-slate-300"
              aria-label="Adedi azalt"
            >
              <Minus className="h-10 w-10" />
            </button>
            <div className="text-center">
              <p className="text-sm font-bold uppercase text-slate-600">Adet</p>
              <p className="text-5xl font-black tabular-nums" aria-live="polite">{quantity}</p>
            </div>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(MAX_QTY, q + 1))}
              className="flex h-20 w-20 items-center justify-center rounded-2xl bg-slate-200 active:bg-slate-300"
              aria-label="Adedi artır"
            >
              <Plus className="h-10 w-10" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[5, 10, 20].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setQuantity((q) => Math.min(MAX_QTY, q + n))}
                className="h-14 rounded-2xl bg-slate-200 text-xl font-extrabold active:bg-slate-300"
              >
                +{n}
              </button>
            ))}
          </div>

          <div className="sticky bottom-24 z-10">
            <BigButton
            onClick={() => void onConfirm()}
            disabled={step === "saving" || !product.categoryId || !product.name}
            color="green"
            icon={step === "saving" ? Loader2 : Check}
            spin={step === "saving"}
          >
            {step === "saving" ? "Kaydediliyor..." : "Onayla"}
          </BigButton>
          </div>
          <button
            type="button"
            onClick={() => {
              setExpiry(null);
              setError(null);
              setStep("expiry");
            }}
            disabled={step === "saving"}
            className="flex h-16 items-center justify-center gap-2 rounded-2xl border-2 border-slate-400 bg-white text-xl font-bold text-slate-800 active:bg-slate-100"
          >
            <RotateCcw className="h-6 w-6" aria-hidden />
            Tarihi Tekrar Oku
          </button>
        </div>
      )}

      {step === "done" && (
        <div className="flex flex-col items-center gap-3 rounded-3xl bg-green-700 p-8 text-white" role="status">
          <Check className="h-20 w-20" aria-hidden />
          <p className="text-3xl font-extrabold">Kaydedildi</p>
          <p className="text-lg">Sıradaki ürüne geçiliyor...</p>
        </div>
      )}
      {step === "done" && product && (
        <button
          type="button"
          onClick={sameProductAnotherDate}
          className="flex h-20 items-center justify-center gap-3 rounded-3xl border-4 border-blue-700 bg-white text-xl font-extrabold text-blue-800 active:bg-blue-50"
        >
          <CalendarSearch className="h-8 w-8" aria-hidden />
          Aynı ürün, başka SKT
        </button>
      )}

      {step !== "idle" && (
        <button
          type="button"
          onClick={finish}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-slate-300 text-lg font-bold text-slate-900 active:bg-slate-400"
        >
          <X className="h-6 w-6" aria-hidden />
          Taramayı Bitir
        </button>
      )}
    </div>
  );
}

function ScanOverlay({ step }: { step: Step }) {
  if (step === "barcode" || step === "lookup") {
    return (
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="relative h-[34%] w-[86%] rounded-2xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]">
          <div className="absolute inset-x-3 top-1/2 h-0.5 animate-pulse bg-red-500" />
        </div>
      </div>
    );
  }
  if (step === "expiry" || step === "label") {
    return (
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className={`rounded-2xl border-4 border-dashed border-amber-300 shadow-[0_0_0_9999px_rgba(0,0,0,0.3)] ${
            step === "expiry" ? "h-[30%] w-[86%]" : "h-[70%] w-[86%]"
          }`}
        />
      </div>
    );
  }
  return null;
}

function StepHint({ number, title, text }: { number: number; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-white p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xl font-black text-white">
        {number}
      </span>
      <div>
        <p className="text-xl font-extrabold text-slate-900">{title}</p>
        <p className="text-base text-slate-700">{text}</p>
      </div>
    </div>
  );
}

function ProductCard({ product, categoryName }: { product: ProductDraft; categoryName: string | null }) {
  const sourceLabel =
    product.source === "local" ? "Kayıtlı ürün" : product.source === "openfoodfacts" ? "Open Food Facts" : "Yeni ürün";
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white p-3">
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-xl bg-slate-100 object-contain" />
      ) : (
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-200">
          <Tag className="h-8 w-8 text-slate-500" aria-hidden />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-xl font-extrabold text-slate-900">{product.name ?? "Ad okunacak"}</p>
        <p className="font-mono text-base text-slate-600">{product.barcode}</p>
        <p className="text-sm font-semibold text-slate-700">
          {categoryName ?? "Kategori seçilmedi"} · {sourceLabel}
        </p>
      </div>
    </div>
  );
}

function CategoryPicker({ categories, onPick }: { categories: Category[]; onPick: (id: string) => void }) {
  return (
    <div className="rounded-3xl border-4 border-amber-500 bg-amber-50 p-4">
      <p className="mb-3 text-lg font-extrabold text-amber-950">Kategori seçin (bir kez sorulur)</p>
      <div className="grid grid-cols-2 gap-2">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onPick(c.id)}
            className="min-h-14 rounded-xl bg-white px-2 py-2 text-base font-bold text-slate-900 shadow active:bg-amber-200"
          >
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function BigButton({
  children,
  onClick,
  disabled,
  color,
  icon: Icon,
  spin,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  color: "blue" | "green";
  icon: React.ComponentType<{ className?: string }>;
  spin?: boolean;
}) {
  const colors =
    color === "green" ? "bg-green-700 active:bg-green-800" : "bg-blue-700 active:bg-blue-800";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex h-24 w-full items-center justify-center gap-3 rounded-3xl text-3xl font-extrabold text-white shadow-lg disabled:opacity-50 ${colors}`}
    >
      <Icon className={`h-10 w-10 ${spin ? "animate-spin" : ""}`} />
      {children}
    </button>
  );
}
