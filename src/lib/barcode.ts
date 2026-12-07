/** EAN-8 / EAN-13 / UPC-A / UPC-E (GTIN) kontrol basamağı doğrulaması. */
export function isValidGTIN(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits
    .reverse()
    .reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** UPC-A (12 hane) kodlarını EAN-13'e (başına 0) normalize eder. */
export function normalizeBarcode(code: string): string {
  const clean = code.replace(/\D/g, "");
  return clean.length === 12 ? `0${clean}` : clean;
}
