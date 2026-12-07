import "server-only";
import { HttpError } from "../supabase/server";

/**
 * Sağlayıcıdan bağımsız multimodal Vision çağrısı.
 * VISION_PROVIDER=gemini  -> Google Gemini generateContent (REST)
 * VISION_PROVIDER=openai  -> OpenAI uyumlu /chat/completions (image_url)
 * Her iki durumda da model yalnızca JSON döndürmeye zorlanır.
 */

export interface VisionImage {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

const TIMEOUT_MS = 20_000;

export async function runVisionJSON(prompt: string, image: VisionImage): Promise<unknown> {
  const provider = (process.env.VISION_PROVIDER ?? "gemini").toLowerCase();
  const text = provider === "openai" ? await callOpenAI(prompt, image) : await callGemini(prompt, image);
  return parseJSONLoose(text);
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Gemini çağrısı. Model yoğunluk (503) ya da kota (429) hatası verirse kısa
 * bir beklemeyle bir kez daha dener, yine olmazsa yedek modellere geçer
 * (GEMINI_FALLBACK_MODELS, virgülle ayrılmış).
 */
async function callGemini(prompt: string, image: VisionImage): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(503, "Vision servisi yapılandırılmamış (GEMINI_API_KEY eksik).");
  const primary = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const fallbacks = (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-flash-lite-latest")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  const models = [primary, ...fallbacks.filter((m) => m !== primary)];

  const body = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [{ inline_data: { mime_type: image.mimeType, data: image.base64 } }, { text: prompt }],
      },
    ],
    generationConfig: { responseMimeType: "application/json", temperature: 0 },
  });

  let lastStatus = 0;
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const out = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        if (out) return out;
        lastStatus = 502;
        break; // boş yanıt: sonraki modeli dene
      }
      lastStatus = res.status;
      console.error("Gemini hata", model, res.status, await safeText(res));
      if (!RETRYABLE.has(res.status)) break; // 400/403/404: bu modelde tekrar deneme anlamsız
      if (attempt === 0) await sleep(800);
    }
  }
  if (lastStatus === 429 || lastStatus === 503) {
    throw new HttpError(503, "Yapay zekâ servisi şu an yoğun. Birkaç saniye sonra tekrar deneyin ya da takvimden seçin.");
  }
  throw new HttpError(502, "Vision servisi yanıt vermedi. Tekrar deneyin ya da takvimden seçin.");
}

async function callOpenAI(prompt: string, image: VisionImage): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new HttpError(503, "Vision servisi yapılandırılmamış (OPENAI_API_KEY eksik).");
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_MODEL || "gpt-5.4-mini";

  const res = await fetchWithTimeout(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.base64}`, detail: "high" } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    console.error("OpenAI hata", res.status, await safeText(res));
    throw new HttpError(502, "Vision servisi yanıt vermedi. Tekrar deneyin.");
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const out = data.choices?.[0]?.message?.content ?? "";
  if (!out) throw new HttpError(502, "Vision servisi boş yanıt döndürdü.");
  return out;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch {
    throw new HttpError(504, "Vision servisi zaman aşımına uğradı. Tekrar deneyin.");
  }
}

async function safeText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return "";
  }
}

/** Model JSON'u kod bloğu içinde döndürse bile ayrıştırır. */
export function parseJSONLoose(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        /* aşağıda hata */
      }
    }
    throw new HttpError(502, "Vision yanıtı okunamadı. Tekrar deneyin.");
  }
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** İstek gövdesindeki data URL'i doğrular ve VisionImage'a çevirir. */
export function parseDataUrl(value: unknown): VisionImage {
  if (typeof value !== "string") throw new HttpError(400, "Görsel gönderilmedi.");
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!m) throw new HttpError(400, "Görsel biçimi desteklenmiyor (JPEG/PNG/WebP).");
  const approxBytes = Math.floor((m[2].length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) throw new HttpError(413, "Görsel çok büyük (en fazla 4 MB).");
  return { mimeType: m[1] as VisionImage["mimeType"], base64: m[2] };
}
