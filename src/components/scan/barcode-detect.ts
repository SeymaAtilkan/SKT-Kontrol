"use client";

import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { isValidGTIN, normalizeBarcode } from "@/lib/barcode";

/**
 * Barkod çözücü. Destekleyen tarayıcılarda (Android Chrome) yerleşik
 * BarcodeDetector API'si, diğerlerinde (iOS Safari, Firefox) @zxing/browser
 * kullanılır. Yalnızca EAN-13 / EAN-8 / UPC-A kabul edilir.
 */

interface NativeDetector {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string; format: string }>>;
}
interface NativeDetectorCtor {
  new (opts: { formats: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
}

export interface BarcodeDecoder {
  decode(video: HTMLVideoElement): Promise<string | null>;
  engine: "native" | "zxing";
}

const WANTED = ["ean_13", "ean_8", "upc_a"];

export async function createBarcodeDecoder(): Promise<BarcodeDecoder> {
  const Native = (globalThis as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      const formats = WANTED.filter((f) => supported.includes(f));
      if (formats.includes("ean_13")) {
        const detector = new Native({ formats });
        return {
          engine: "native",
          async decode(video) {
            if (video.readyState < 2) return null;
            const found = await detector.detect(video);
            for (const f of found) {
              const code = normalizeBarcode(f.rawValue);
              if (isValidGTIN(code)) return code;
            }
            return null;
          },
        };
      }
    } catch {
      /* zxing'e düş */
    }
  }

  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new BrowserMultiFormatReader(hints);
  const canvas = document.createElement("canvas");

  return {
    engine: "zxing",
    async decode(video) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (video.readyState < 2 || !vw || !vh) return null;
      // Ortadaki yatay şeridi kırp: hız ve doğruluk için
      const cropW = Math.round(vw * 0.9);
      const cropH = Math.round(vh * 0.5);
      const scale = Math.min(1, 1000 / cropW);
      canvas.width = Math.round(cropW * scale);
      canvas.height = Math.round(cropH * scale);
      const g = canvas.getContext("2d", { willReadFrequently: true });
      if (!g) return null;
      g.drawImage(video, (vw - cropW) / 2, (vh - cropH) / 2, cropW, cropH, 0, 0, canvas.width, canvas.height);
      try {
        const result = reader.decodeFromCanvas(canvas);
        const code = normalizeBarcode(result.getText());
        return isValidGTIN(code) ? code : null;
      } catch {
        return null; // bu karede barkod yok
      }
    },
  };
}
