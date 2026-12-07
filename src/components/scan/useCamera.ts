"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Arka kamerayı açan ve tek bir MediaStream'i tarama adımları boyunca
 * (barkod -> etiket -> SKT) açık tutan kanca. iOS Safari için video
 * elemanı playsInline + muted + autoPlay ile kullanılmalıdır.
 */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
    setTorchOn(false);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (streamRef.current) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Bu tarayıcı kamerayı desteklemiyor. Uygulamayı HTTPS üzerinden, güncel Chrome veya Safari ile açın.");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        video.setAttribute("playsinline", "true"); // eski iOS sürümleri
        video.muted = true;
        await video.play().catch(() => undefined);
      }
      const track = stream.getVideoTracks()[0];
      const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
        torch?: boolean;
        focusMode?: string[];
      };
      setTorchAvailable(Boolean(caps.torch));
      if (caps.focusMode?.includes("continuous")) {
        await track
          .applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
          .catch(() => undefined);
      }
      setActive(true);
      return true;
    } catch (e) {
      const name = (e as DOMException).name;
      setError(
        name === "NotAllowedError"
          ? "Kamera izni verilmedi. Tarayıcı ayarlarından bu siteye kamera izni verin."
          : name === "NotFoundError"
            ? "Cihazda kamera bulunamadı."
            : "Kamera açılamadı. Başka bir uygulama kamerayı kullanıyor olabilir.",
      );
      return false;
    }
  }, []);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  }, [torchOn]);

  useEffect(() => stop, [stop]);

  return { videoRef, active, error, start, stop, torchAvailable, torchOn, toggleTorch };
}
