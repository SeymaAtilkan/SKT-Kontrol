/**
 * Ambalaj üzerinden okunan ham SKT metnini YYYY-MM-DD'ye çeviren
 * deterministik ayrıştırıcı. Vision modelinin döndürdüğü tarih bu
 * ayrıştırıcıyla doğrulanır; model hatalı bir dönüşüm yapsa bile ham
 * metin üzerinden tutarlı sonuç alınır.
 *
 * Desteklenen örnekler:
 *   SKT: 12.05.2027 | TETT 12/05/27 | EXP 2027-05-12 | 12 05 2027
 *   05.2027 | 05/27 (ay/yıl -> ayın son günü) | 12 MAY 2027 | 12 MAYIS 27
 *   120527 / 12052027 (ayırıcısız nokta vuruşlu baskılar)
 */
import { daysInMonth, isRealDate, toISO, type ISODate } from "./dates";

export type ExpiryPrecision = "day" | "month";

export interface ParsedExpiry {
  iso: ISODate;
  precision: ExpiryPrecision;
  matched: string;
}

const W = (alts: string) => new RegExp(`(?<!\\p{L})(${alts})(?!\\p{L})`, "gu");
const MONTH_WORDS: Array<[RegExp, number]> = [
  [W("OCAK|OCA|JANUARY|JAN"), 1],
  [W("ŞUBAT|SUBAT|ŞUB|SUB|FEBRUARY|FEB"), 2],
  [W("MART|MARCH|MAR"), 3],
  [W("NİSAN|NISAN|NİS|NIS|APRIL|APR"), 4],
  [W("MAYIS|MAY"), 5],
  [W("HAZİRAN|HAZIRAN|HAZ|JUNE|JUN"), 6],
  [W("TEMMUZ|TEM|JULY|JUL"), 7],
  [W("AĞUSTOS|AGUSTOS|AĞU|AGU|AUGUST|AUG"), 8],
  [W("EYLÜL|EYLUL|EYL|SEPTEMBER|SEPT|SEP"), 9],
  [W("EKİM|EKIM|EKİ|EKI|OCTOBER|OCT"), 10],
  [W("KASIM|KAS|NOVEMBER|NOV"), 11],
  [W("ARALIK|ARA|DECEMBER|DEC"), 12],
];

const EXPIRY_KEYWORDS =
  /(S\.?\s?K\.?\s?T|SON\s+KULLANMA|T\.?\s?E\.?\s?T\.?\s?T|TAVSİYE\s+EDİLEN|EXP(IRY|\.)?|BEST\s+BEFORE|BBE|USE\s+BY|E\.?\s?T\.?\s?T)/;
const PRODUCTION_KEYWORDS = /(Ü\.?\s?T\b|U\.?\s?T\b|ÜRETİM|URETIM|PROD|MFG|MFD|P\.?\s?D\b)/;

interface Candidate extends ParsedExpiry {
  index: number;
}

function normalizeYear(y: string): number {
  const n = Number(y);
  return y.length === 2 ? 2000 + n : n;
}

function plausibleYear(y: number, refYear: number): boolean {
  return y >= refYear - 3 && y <= refYear + 15;
}

function normalizeText(raw: string): string {
  let text = raw.toLocaleUpperCase("tr-TR");
  // OCR'da sık karışan karakterler (yalnızca rakamlar arasında)
  text = text
    .replace(/(?<=[\d./-])O(?=[\d./-])/g, "0")
    .replace(/(?<=[\d./-])[IL](?=[\d./-])/g, "1");
  for (const [re, month] of MONTH_WORDS) {
    text = text.replace(re, ` ${String(month).padStart(2, "0")} `);
  }
  return text.replace(/\s+/g, " ");
}

function collectCandidates(text: string, refYear: number): Candidate[] {
  const out: Candidate[] = [];
  const taken: Array<[number, number]> = [];
  const overlaps = (s: number, e: number) => taken.some(([a, b]) => s < b && e > a);
  const SEP = "[\\s./\\-]{1,3}";

  const push = (
    re: RegExp,
    build: (m: RegExpExecArray) => { y: number; mo: number; d: number | null } | null,
  ) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const start = m.index;
      const end = start + m[0].length;
      if (overlaps(start, end)) continue;
      const parts = build(m);
      if (!parts) continue;
      const { y, mo, d } = parts;
      if (!plausibleYear(y, refYear)) continue;
      // Yılı makul olan bölge, takvimde geçersiz olsa bile daha zayıf kalıplara
      // bırakılmaz (ör. "31.02.2027" -> "02.2027" olarak yanlış okunmasın).
      taken.push([start, end]);
      if (d === null) {
        if (mo < 1 || mo > 12) continue;
        out.push({ iso: toISO(y, mo, daysInMonth(y, mo)), precision: "month", matched: m[0].trim(), index: start });
      } else {
        if (!isRealDate(y, mo, d)) continue;
        out.push({ iso: toISO(y, mo, d), precision: "day", matched: m[0].trim(), index: start });
      }
    }
  };

  // 1) YYYY-MM-DD
  push(new RegExp(`(?<!\\d)(\\d{4})${SEP}(\\d{1,2})${SEP}(\\d{1,2})(?!\\d)`, "g"), (m) => ({
    y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]),
  }));
  // 2) GG.AA.YYYY
  push(new RegExp(`(?<!\\d)(\\d{1,2})${SEP}(\\d{1,2})${SEP}(\\d{4})(?!\\d)`, "g"), (m) => ({
    y: Number(m[3]), mo: Number(m[2]), d: Number(m[1]),
  }));
  // 3) GG.AA.YY
  push(new RegExp(`(?<!\\d)(\\d{1,2})${SEP}(\\d{1,2})${SEP}(\\d{2})(?!\\d)`, "g"), (m) => ({
    y: normalizeYear(m[3]), mo: Number(m[2]), d: Number(m[1]),
  }));
  // 4) Ayırıcısız GGAAYYYY / YYYYAAGG / GGAAYY
  push(/(?<!\d)(\d{8})(?!\d)/g, (m) => {
    const s = m[1];
    const ddmmyyyy = { d: Number(s.slice(0, 2)), mo: Number(s.slice(2, 4)), y: Number(s.slice(4)) };
    if (isRealDate(ddmmyyyy.y, ddmmyyyy.mo, ddmmyyyy.d) && plausibleYear(ddmmyyyy.y, refYear)) return ddmmyyyy;
    return { y: Number(s.slice(0, 4)), mo: Number(s.slice(4, 6)), d: Number(s.slice(6)) };
  });
  push(/(?<!\d)(\d{6})(?!\d)/g, (m) => ({
    d: Number(m[1].slice(0, 2)), mo: Number(m[1].slice(2, 4)), y: 2000 + Number(m[1].slice(4)),
  }));
  // 5) AA.YYYY
  push(new RegExp(`(?<!\\d)(\\d{1,2})${SEP}(\\d{4})(?!\\d)`, "g"), (m) => ({
    y: Number(m[2]), mo: Number(m[1]), d: null,
  }));
  // 6) AA/YY (yalnızca gün/ay ile karışmayacak durumlar: ikinci parça 12'den büyükse yıl kabul edilir)
  push(new RegExp(`(?<!\\d)(\\d{1,2})${SEP}(\\d{2})(?![\\d])`, "g"), (m) => {
    const yy = Number(m[2]);
    if (yy <= 12) return null; // "12/05" gibi ifadeler gün/ay olabilir, belirsiz
    return { y: 2000 + yy, mo: Number(m[1]), d: null };
  });

  return out.sort((a, b) => a.index - b.index);
}

/**
 * Ham metinden SKT'yi çıkarır. Birden fazla tarih varsa:
 *  1) SKT/TETT/EXP anahtar kelimesinden hemen sonra gelen tarih,
 *  2) üretim tarihi (ÜT/PROD) anahtar kelimesini izlemeyen en ileri tarih seçilir.
 */
export function parseExpiryText(raw: string, refDate: Date = new Date()): ParsedExpiry | null {
  if (!raw || !raw.trim()) return null;
  const text = normalizeText(raw);
  const refYear = refDate.getUTCFullYear();
  const candidates = collectCandidates(text, refYear);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return strip(candidates[0]);

  const keywordRe = new RegExp(EXPIRY_KEYWORDS.source, "g");
  let km: RegExpExecArray | null;
  while ((km = keywordRe.exec(text))) {
    const after = km.index + km[0].length;
    const next = candidates.find((c) => c.index >= after && c.index - after <= 12);
    if (next) return strip(next);
  }

  const notProduction = candidates.filter((c) => {
    const before = text.slice(Math.max(0, c.index - 12), c.index);
    return !PRODUCTION_KEYWORDS.test(before);
  });
  const pool = notProduction.length ? notProduction : candidates;
  return strip(pool.reduce((best, c) => (c.iso > best.iso ? c : best)));
}

function strip(c: Candidate): ParsedExpiry {
  return { iso: c.iso, precision: c.precision, matched: c.matched };
}
