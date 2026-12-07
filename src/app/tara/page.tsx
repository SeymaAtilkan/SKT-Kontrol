import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { ScanFlow } from "@/components/scan/ScanFlow";

export const metadata: Metadata = { title: "Ürün Tara · SKT Kontrol" };

export default function ScanPage() {
  return (
    <AppShell title="Ürün Tara">
      <ScanFlow />
    </AppShell>
  );
}
