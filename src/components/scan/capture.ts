"use client";

/**
 * Canlı video karesini JPEG data URL'e çevirir. Vision API'ye gönderilen
 * görsel boyutu sınırlandırılır (en uzun kenar maxSide piksel).
 */
export function captureFrame(video: HTMLVideoElement, maxSide = 1600, quality = 0.85): string {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error("Kamera görüntüsü henüz hazır değil.");
  const scale = Math.min(1, maxSide / Math.max(vw, vh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Görüntü işlenemedi.");
  g.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", quality);
}
