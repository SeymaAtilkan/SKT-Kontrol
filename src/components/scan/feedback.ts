"use client";

/**
 * Okuma anında sesli ve titreşimli geri bildirim.
 * iOS Safari'de ses yalnızca bir kullanıcı dokunuşundan sonra açılabildiği için
 * unlockAudio() "Ürün Tara" butonunda çağrılır.
 */
let ctx: AudioContext | null = null;

export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  try {
    const Ctor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    // Sessiz kısa ton: iOS'ta ses hattını gerçekten açar
    tone(1, 0.01, 0);
  } catch {
    ctx = null;
  }
}

function tone(freq: number, seconds: number, volume = 0.25, delay = 0): void {
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
}

function vibrate(pattern: number | number[]): void {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      /* bazı tarayıcılar izin vermez */
    }
  }
}

/** Barkod / tarih başarıyla okundu */
export function feedbackSuccess(): void {
  tone(1760, 0.09);
  vibrate(80);
}

/** Kayıt tamamlandı */
export function feedbackSaved(): void {
  tone(1320, 0.08);
  tone(1760, 0.12, 0.25, 0.1);
  vibrate([60, 40, 60]);
}

/** Hata */
export function feedbackError(): void {
  tone(220, 0.25, 0.3);
  vibrate([200, 80, 200]);
}
