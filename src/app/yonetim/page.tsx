import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { CategoryRules } from "@/components/admin/CategoryRules";
import { ProductEditor } from "@/components/admin/ProductEditor";
import { StaffManager } from "@/components/admin/StaffManager";
import { PendingApprovals } from "@/components/admin/PendingApprovals";
import { SummaryPanel } from "@/components/admin/SummaryPanel";

export const metadata: Metadata = { title: "Yönetim · SKT Kontrol" };

export default function AdminPage() {
  return (
    <AppShell title="Yönetici Paneli" adminOnly>
      <div className="flex flex-col gap-8 p-4">
        <PendingApprovals />
        <SummaryPanel />
        <StaffManager />
        <ProductEditor />
        <CategoryRules />
      </div>
    </AppShell>
  );
}
