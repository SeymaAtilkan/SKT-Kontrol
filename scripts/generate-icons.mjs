// PWA ikonlarını SVG kaynağından üretir:  node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const svg = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${pad ? 0 : 96}" fill="#0f172a"/>
  <g transform="translate(${pad ? 76 : 56} ${pad ? 76 : 56}) scale(${pad ? 0.703 : 0.781})">
    <rect x="32" y="72" width="448" height="408" rx="48" fill="#ffffff"/>
    <rect x="32" y="72" width="448" height="120" rx="48" fill="#dc2626"/>
    <rect x="32" y="150" width="448" height="42" fill="#dc2626"/>
    <rect x="120" y="24" width="56" height="104" rx="28" fill="#ffffff" stroke="#0f172a" stroke-width="16"/>
    <rect x="336" y="24" width="56" height="104" rx="28" fill="#ffffff" stroke="#0f172a" stroke-width="16"/>
    <g fill="#0f172a">
      <rect x="96" y="236" width="16" height="200"/><rect x="128" y="236" width="8" height="200"/>
      <rect x="150" y="236" width="24" height="200"/><rect x="188" y="236" width="8" height="200"/>
      <rect x="210" y="236" width="16" height="200"/><rect x="240" y="236" width="8" height="200"/>
      <rect x="262" y="236" width="24" height="200"/><rect x="300" y="236" width="12" height="200"/>
      <rect x="326" y="236" width="8" height="200"/><rect x="348" y="236" width="20" height="200"/>
      <rect x="382" y="236" width="8" height="200"/><rect x="400" y="236" width="16" height="200"/>
    </g>
  </g>
</svg>`;

const out = new URL("../public/icons/", import.meta.url);
await mkdir(out, { recursive: true });
const jobs = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["icon-maskable-512.png", 512, true],
  ["apple-touch-icon.png", 180, true],
];
for (const [name, size, pad] of jobs) {
  await sharp(Buffer.from(svg(pad))).resize(size, size).png().toFile(new URL(name, out).pathname);
}
await sharp(Buffer.from(svg(false))).resize(48, 48).png().toFile(new URL("../src/app/icon.png", import.meta.url).pathname);
console.log("İkonlar üretildi");
