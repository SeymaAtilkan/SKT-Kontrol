import { errorResponse, HttpError, requireUser } from "@/lib/supabase/server";
import { parseDataUrl, runVisionJSON } from "@/lib/vision/provider";
import { labelPrompt } from "@/lib/vision/prompts";
import type { LabelReadResult } from "@/lib/types";

/**
 * POST /api/vision/label
 * Sistemde ve Open Food Facts'te bulunmayan (yerel) bir ürün ilk kez
 * okutulduğunda ambalaj ön yüzünden ad ve kategori çıkarır.
 * Gövde: { image: "data:image/jpeg;base64,..." }
 */
export async function POST(request: Request) {
  try {
    const { supabase } = await requireUser(request);
    const body = (await request.json().catch(() => null)) as { image?: unknown } | null;
    const image = parseDataUrl(body?.image);

    const { data: categories, error } = await supabase.from("categories").select("id, name").order("name");
    if (error) throw new HttpError(500, "Kategoriler okunamadı.");
    if (!categories?.length) throw new HttpError(500, "Kategori tanımlı değil. seed.sql dosyasını çalıştırın.");

    const out = (await runVisionJSON(
      labelPrompt(categories.map((c) => c.name)),
      image,
    )) as { name?: unknown; brand?: unknown; category_name?: unknown; confidence?: unknown };

    const name = typeof out.name === "string" && out.name.trim() ? out.name.trim().slice(0, 120) : null;
    const brand = typeof out.brand === "string" && out.brand.trim() ? out.brand.trim().slice(0, 60) : null;
    const wanted = typeof out.category_name === "string" ? out.category_name.trim().toLocaleLowerCase("tr") : "";
    const category = categories.find((c) => c.name.toLocaleLowerCase("tr") === wanted) ?? null;

    if (!name) throw new HttpError(422, "Ürün etiketi okunamadı. Ürünün ön yüzünü kameraya gösterin.");

    const result: LabelReadResult = {
      name,
      brand,
      category_id: category?.id ?? null,
      category_name: category?.name ?? null,
      confidence: typeof out.confidence === "number" ? Math.max(0, Math.min(1, out.confidence)) : 0,
    };
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
