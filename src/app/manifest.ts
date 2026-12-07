import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SKT Kontrol",
    short_name: "SKT Kontrol",
    description: "Son kullanma tarihi yaklaşan ürünleri zamanında raftan çekin.",
    lang: "tr",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Ürün Tara", short_name: "Tara", url: "/tara", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Bugün Toplanacaklar", short_name: "Görevler", url: "/" },
    ],
  };
}
