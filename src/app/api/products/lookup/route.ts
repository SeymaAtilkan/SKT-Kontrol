import { isValidGTIN, normalizeBarcode } from "@/lib/barcode";
import { fetchOpenFoodFacts, mapOffCategory } from "@/lib/off";
import { errorResponse, HttpError, requireUser } from "@/lib/supabase/server";
import type { ProductLookupResult } from "@/lib/types";

/**
 * GET /api/products/lookup?barcode=8690000000000
 * 1) Yerel products tablosu  2) Open Food Facts  3) bulunamadı ("none")
 */
export async function GET(request: Request) {
  try {
    const { supabase } = await requireUser(request);
    const barcode = normalizeBarcode(new URL(request.url).searchParams.get("barcode") ?? "");
    if (!isValidGTIN(barcode)) throw new HttpError(400, "Geçersiz barkod.");

    const { data: local, error } = await supabase
      .from("products")
      .select("id, name, image_url, category_id, category:categories(name)")
      .eq("barcode", barcode)
      .maybeSingle();
    if (error) throw new HttpError(500, "Ürün sorgulanamadı.");

    if (local) {
      const cat = local.category as unknown as { name: string } | null;
      const result: ProductLookupResult = {
        barcode,
        source: "local",
        product: {
          id: local.id,
          name: local.name,
          brand: null,
          image_url: local.image_url,
          category_id: local.category_id,
          category_name: cat?.name ?? null,
        },
      };
      return Response.json(result);
    }

    const off = await fetchOpenFoodFacts(barcode);
    if (off?.name) {
      const mappedName = mapOffCategory(off.categories_tags);
      let category: { id: string; name: string } | null = null;
      if (mappedName) {
        const { data } = await supabase.from("categories").select("id, name").eq("name", mappedName).maybeSingle();
        category = data ?? null;
      }
      const result: ProductLookupResult = {
        barcode,
        source: "openfoodfacts",
        product: {
          id: null,
          name: off.name,
          brand: off.brand,
          image_url: off.image_url,
          category_id: category?.id ?? null,
          category_name: category?.name ?? null,
        },
      };
      return Response.json(result);
    }

    const result: ProductLookupResult = { barcode, source: "none", product: null };
    return Response.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
