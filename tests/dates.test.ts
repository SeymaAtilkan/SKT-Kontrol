import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, diffDays, startOfWeekTR, todayTR, isValidISODate, formatTR } from "../src/lib/dates";
import { parseExpiryText } from "../src/lib/expiry-parser";
import { isValidGTIN, normalizeBarcode } from "../src/lib/barcode";

test("todayTR İstanbul gününü verir (UTC 22:30 = TR ertesi gün 01:30)", () => {
  assert.equal(todayTR(new Date("2026-12-06T22:30:00Z")), "2026-12-07");
  assert.equal(todayTR(new Date("2026-12-06T20:59:00Z")), "2026-12-06");
});

test("addDays / diffDays ay ve yıl geçişleri", () => {
  assert.equal(addDays("2026-12-30", 3), "2027-01-02");
  assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  assert.equal(diffDays("2026-12-07", "2027-01-06"), 30);
  assert.equal(diffDays("2026-12-07", "2026-12-05"), -2);
  assert.equal(addDays("2026-03-29", 1), "2026-03-30");
});

test("startOfWeekTR pazartesi döner", () => {
  assert.equal(startOfWeekTR("2026-12-07"), "2026-12-07"); // pazartesi
  assert.equal(startOfWeekTR("2026-12-13"), "2026-12-07"); // pazar
});

test("isValidISODate / formatTR", () => {
  assert.ok(isValidISODate("2027-02-28"));
  assert.ok(!isValidISODate("2027-02-29"));
  assert.ok(!isValidISODate("2027-2-28"));
  assert.equal(formatTR("2027-05-12"), "12.05.2027");
});

const ref = new Date("2026-12-07T09:00:00Z");
const cases: Array<[string, string, string]> = [
  ["SKT: 12.05.2027", "2027-05-12", "day"],
  ["TETT 12/05/27", "2027-05-12", "day"],
  ["EXP 2027-05-12", "2027-05-12", "day"],
  ["12 05 2027", "2027-05-12", "day"],
  ["05.2027", "2027-05-31", "month"],
  ["TETT: 02/28", "2028-02-29", "month"],
  ["12 MAY 2027", "2027-05-12", "day"],
  ["S.K.T. 3 Şubat 2027", "2027-02-03", "day"],
  ["120527 L123", "2027-05-12", "day"],
  ["12052027", "2027-05-12", "day"],
  ["ÜT: 01.12.2026 SKT: 01.03.2027", "2027-03-01", "day"],
  ["SKT 01.03.2027 ÜT 01.12.2026", "2027-03-01", "day"],
  ["P.D 01.12.2026 L:4521 15.06.2027", "2027-06-15", "day"],
  ["E.T.T. 1O.O4.2027", "2027-04-10", "day"],
];
for (const [raw, iso, precision] of cases) {
  test(`parseExpiryText: ${raw}`, () => {
    const r = parseExpiryText(raw, ref);
    assert.ok(r, "sonuç bekleniyordu");
    assert.equal(r!.iso, iso);
    assert.equal(r!.precision, precision);
  });
}

test("parseExpiryText geçersiz metinlerde null döner", () => {
  assert.equal(parseExpiryText("LOT 4521", ref), null);
  assert.equal(parseExpiryText("31.02.2027", ref), null);
  assert.equal(parseExpiryText("12/05", ref), null);
  assert.equal(parseExpiryText("", ref), null);
});

test("GTIN doğrulama", () => {
  assert.ok(isValidGTIN("4006381333931"));
  assert.ok(isValidGTIN("96385074"));
  assert.ok(!isValidGTIN("4006381333932"));
  assert.equal(normalizeBarcode("036000291452"), "0036000291452");
  assert.ok(isValidGTIN("0036000291452"));
});
