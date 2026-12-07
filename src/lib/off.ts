import "server-only";

/**
 * Open Food Facts entegrasyonu ve OFF kategori etiketlerinin yerel Türk
 * market kategorilerine eşlenmesi.
 */

export interface OffProduct {
  name: string | null;
  brand: string | null;
  image_url: string | null;
  categories_tags: string[];
}

const OFF_FIELDS = [
  "product_name_tr",
  "product_name",
  "generic_name_tr",
  "brands",
  "quantity",
  "image_front_url",
  "image_url",
  "categories_tags",
].join(",");

export async function fetchOpenFoodFacts(barcode: string): Promise<OffProduct | null> {
  const ua = process.env.OFF_USER_AGENT || "SKTKontrol/1.0 (market-ici-kullanim)";
  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${OFF_FIELDS}&lc=tr`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": ua, Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
  } catch {
    return null; // ağ hatası: tarama akışı Vision ile devam eder
  }
  if (!res.ok) return null;

  const data = (await res.json()) as {
    status?: number;
    product?: {
      product_name_tr?: string;
      product_name?: string;
      generic_name_tr?: string;
      brands?: string;
      quantity?: string;
      image_front_url?: string;
      image_url?: string;
      categories_tags?: string[];
    };
  };
  if (data.status !== 1 || !data.product) return null;

  const p = data.product;
  const baseName = (p.product_name_tr || p.product_name || p.generic_name_tr || "").trim();
  const brand = (p.brands || "").split(",")[0]?.trim() || null;
  let name: string | null = baseName || null;
  if (name && brand && !name.toLocaleLowerCase("tr").includes(brand.toLocaleLowerCase("tr"))) {
    name = `${brand} ${name}`;
  }
  // Gramaj adda zaten yazıyorsa ("0.5 L." ve "0.5L" gibi) tekrar ekleme
  const squash = (v: string) => v.toLocaleLowerCase("tr").replace(/[\s.,]/g, "");
  if (name && p.quantity && !squash(name).includes(squash(p.quantity))) {
    name = `${name} ${p.quantity.trim()}`;
  }

  return {
    name,
    brand,
    image_url: p.image_front_url || p.image_url || null,
    categories_tags: Array.isArray(p.categories_tags) ? p.categories_tags : [],
  };
}

/**
 * OFF kategori etiketi -> yerel kategori adı. Sıra önemlidir: daha özel
 * eşleşmeler önce gelir. Yerel adlar seed.sql ile birebir aynıdır; yönetici
 * bir kategoriyi yeniden adlandırırsa eşleşme yapılmaz ve çalışan kategoriyi
 * tek dokunuşla seçer.
 */
const OFF_CATEGORY_RULES: Array<[RegExp, string]> = [
  [/^en:(baby-foods|baby-milks|infant)/, "Bebek Gıdası"],
  [/^en:(frozen-foods|frozen|ice-creams)/, "Dondurulmuş Gıda"],
  [/^en:(fresh-milks|pasteurized-milks|breads|fresh-breads|white-breads|flatbreads)/, "Günlük Süt ve Ekmek"],
  [/^en:(sausages|hams|salamis|cured-meats|prepared-meats|sucuk|pastirma|deli)/, "Şarküteri"],
  [/^en:(meats|poultries|poultry|fishes|seafood|fresh-meats|chickens)/, "Et, Tavuk ve Balık"],
  [/^en:(prepared-meals|meals|salads|sandwiches|ready-meals)/, "Hazır Yemek ve Salata"],
  [/^en:(yogurts|cheeses|dairies|milks|fermented-milk-products|ayran|kefir|butters|creams)/, "Süt ve Süt Ürünleri"],
  [/^en:(pastries|cakes|viennoiseries|croissants|buns|muffins)/, "Unlu Mamul"],
  [/^en:(beverages|drinks|waters|juices|sodas|teas|coffees|carbonated-drinks)/, "İçecek"],
  [/^en:(breakfasts|spreads|honeys|jams|olives|tahini|pekmez|breakfast-cereals|eggs)/, "Kahvaltılık"],
  [/^en:(snacks|biscuits|chips|crisps|chocolates|confectioneries|candies|nuts|crackers|wafers)/, "Atıştırmalık"],
  [/^en:(fruits|vegetables|fresh-fruits|fresh-vegetables)/, "Meyve ve Sebze (Paketli)"],
  [/^en:(pastas|legumes|cereals-and-potatoes|canned-foods|condiments|sauces|flours|rices|oils|groceries|plant-based-foods)/, "Paketli Gıda"],
];

export function mapOffCategory(tags: string[]): string | null {
  for (const [re, local] of OFF_CATEGORY_RULES) {
    if (tags.some((t) => re.test(t))) return local;
  }
  return null;
}
