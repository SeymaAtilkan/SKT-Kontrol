import { parseExpiryText } from "@/lib/expiry-parser";
import { isValidISODate } from "@/lib/dates";
import { errorResponse, HttpError, requireUser } from "@/lib/supabase/server";
import { parseDataUrl, runVisionJSON } from "@/lib/vision/provider";
import { expiryPrompt } from "@/lib/vision/prompts";
import type { ExpiryReadResult } from "@/lib/types";

/**
 * POST /api/vision/expiry
 * Gövde: { image: "data:image/jpeg;base64,..." }
 * Yanıt: ExpiryReadResult
 *
 * Model hem ham metni hem de kendi dönüşümünü verir. Ham metin yerel
 * ayrıştırıcıyla çözülebiliyorsa o sonuç esas alınır; çözülemezse modelin
 * YYYY-MM-DD değeri doğrulanarak kullanılır.
 */
export async function POST(request: Request) {
  try {
    await requireUser(request);
    const body = (await request.json().catch(() => null)) as { image?: unknown } | null;
    const image = parseDataUrl(body?.image);

    const out = (await runVisionJSON(expiryPrompt(), image)) as {
      found?: unknown;
      raw_text?: unknown;
      expiry_date?: unknown;
      confidence?: unknown;
    };

    const raw = typeof out.raw_text === "string" ? out.raw_text.slice(0, 200) : "";
    const confidence = typeof out.confidence === "number" ? Math.max(0, Math.min(1, out.confidence)) : 0;
    const parsed = parseExpiryText(raw);

    let result: ExpiryReadResult;
    if (parsed) {
      result = { expiry_date: parsed.iso, precision: parsed.precision, raw_text: raw, confidence };
    } else if (out.found !== false && isValidISODate(out.expiry_date)) {
      result = { expiry_date: out.expiry_date, precision: "day", raw_text: raw, confidence };
    } else {
      result = { expiry_date: null, precision: null, raw_text: raw, confidence };
    }

    if (!result.expiry_date) {
      throw new HttpError(422, "Tarih okunamadı. Kamerayı tarihe yaklaştırıp tekrar deneyin.");
    }
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
