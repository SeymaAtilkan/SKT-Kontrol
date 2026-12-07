import { todayTR } from "../dates";

export function expiryPrompt(): string {
  return `Sen bir süpermarket ambalaj okuyucususun. Görseldeki ürün ambalajında yazan SON KULLANMA TARİHİNİ bul.
Bugünün tarihi (Europe/Istanbul): ${todayTR()}.

Kurallar:
- Aranacak ifadeler: "SKT", "S.K.T.", "Son Kullanma Tarihi", "TETT", "Tavsiye Edilen Tüketim Tarihi", "EXP", "Best Before", "BBE", "Use By".
- Tarihler nokta vuruşlu (dot-matrix), lazer baskı veya kabartma olabilir. Biçimler: GG.AA.YYYY, GG/AA/YY, GG AA YY, AA.YYYY, AA/YY, GG AY YYYY (ör. 12 MAY 2027), ayırıcısız GGAAYY.
- Üretim tarihini ("ÜT", "Üretim", "PROD", "MFG", "P.D") ve parti/lot numarasını SKT ile karıştırma.
- Etikette birden fazla tarih varsa ve anahtar kelime yoksa en ileri tarihi SKT kabul et.
- Sadece ay ve yıl yazıyorsa expiry_date olarak o ayın SON gününü ver.
- Emin değilsen tahmin etme: found=false döndür.

Yalnızca şu JSON'u döndür:
{"found": boolean, "raw_text": "etikette tarihin yazdığı satır, olduğu gibi", "expiry_date": "YYYY-MM-DD" veya null, "confidence": 0 ile 1 arası sayı}`;
}

export function labelPrompt(categoryNames: string[]): string {
  return `Sen bir Türk süpermarketinde ürün tanıma asistanısın. Görseldeki ürünün ambalajını oku.

Görevler:
1. Rafta görüneceği şekilde kısa, anlaşılır Türkçe ürün adı üret: Marka + ürün + gramaj/hacim (ör. "Sütaş Ayran 200 ml", "Ülker Çikolatalı Gofret 36 g").
2. Markayı ayrıca ver.
3. Ürünü AŞAĞIDAKİ kategorilerden TAM OLARAK birine ata (adı birebir yaz):
${categoryNames.map((n) => `- ${n}`).join("\n")}

Okuyamıyorsan alanları null bırak, uydurma.

Yalnızca şu JSON'u döndür:
{"name": string veya null, "brand": string veya null, "category_name": string veya null, "confidence": 0 ile 1 arası sayı}`;
}
