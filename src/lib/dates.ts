/**
 * Saat dilimi güvenli tarih yardımcıları.
 *
 * Tüm iş mantığı tarihleri "YYYY-MM-DD" (ISO takvim günü) metinleri olarak
 * taşınır. "Bugün" her zaman Europe/Istanbul saat dilimine göre hesaplanır;
 * gün farkları ve eklemeleri UTC gece yarısına sabitlenmiş Date nesneleri
 * üzerinden yapılır, böylece cihazın yerel saat dilimi ya da yaz saati
 * geçişleri sonucu değiştirmez.
 */

export const APP_TIME_ZONE = "Europe/Istanbul";

export type ISODate = string; // "YYYY-MM-DD"

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** Verilen andaki Europe/Istanbul takvim gününü YYYY-MM-DD olarak döndürür. */
export function todayTR(now: Date = new Date()): ISODate {
  // en-CA biçimi doğrudan YYYY-MM-DD üretir.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Bir zaman damgasının (timestamptz) İstanbul'daki takvim günü. */
export function toTRDate(value: string | Date): ISODate {
  return todayTR(typeof value === "string" ? new Date(value) : value);
}

export function isValidISODate(value: unknown): value is ISODate {
  if (typeof value !== "string") return false;
  const m = ISO_RE.exec(value);
  if (!m) return false;
  return isRealDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

export function isRealDate(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function toISO(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function toUTCms(iso: ISODate): number {
  const m = ISO_RE.exec(iso);
  if (!m) throw new Error(`Geçersiz tarih: ${iso}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** iso + n gün (n negatif olabilir). */
export function addDays(iso: ISODate, n: number): ISODate {
  const d = new Date(toUTCms(iso) + n * DAY_MS);
  return toISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** b - a gün sayısı (a ve b YYYY-MM-DD). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTCms(b) - toUTCms(a)) / DAY_MS);
}

/** YYYY-MM-DD karşılaştırması: metin karşılaştırması ISO için güvenlidir. */
export function compareISO(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Haftanın pazartesi günü (Türkiye'de hafta pazartesi başlar). */
export function startOfWeekTR(iso: ISODate): ISODate {
  const weekday = new Date(toUTCms(iso)).getUTCDay(); // 0 = pazar
  const offset = (weekday + 6) % 7;
  return addDays(iso, -offset);
}

const TR_MONTHS = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

/** "2027-05-12" -> "12.05.2027" */
export function formatTR(iso: ISODate): string {
  const m = ISO_RE.exec(iso);
  if (!m) return iso;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

/** "2027-05-12" -> "12 Mayıs 2027" */
export function formatTRLong(iso: ISODate): string {
  const m = ISO_RE.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${TR_MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** Kalan gün için kullanıcı dostu metin. */
export function remainingLabel(days: number): string {
  if (days === 0) return "Bugün";
  if (days === 1) return "Yarın";
  if (days === -1) return "Dün geçti";
  if (days < 0) return `${Math.abs(days)} gün geçti`;
  return `${days} gün kaldı`;
}
