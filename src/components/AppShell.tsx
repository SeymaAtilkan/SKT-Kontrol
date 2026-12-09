"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ClipboardList, Loader2, LogOut, ScanLine, Settings } from "lucide-react";
import { useAuth } from "./AuthProvider";
import { PendingApproval } from "./PendingApproval";

/** Oturum gerektiren sayfaların ortak çerçevesi: üst başlık + alt gezinme. */
export function AppShell({ title, children, adminOnly = false }: { title: string; children: ReactNode; adminOnly?: boolean }) {
  const { loading, session, profile, configError, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !configError && !session) router.replace("/login");
  }, [loading, session, configError, router]);

  if (configError) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="rounded-2xl border-2 border-red-600 bg-red-50 p-6 text-red-900">
          <h1 className="mb-2 text-xl font-bold">Kurulum eksik</h1>
          <p>{configError}</p>
        </div>
      </main>
    );
  }

  if (loading || !session) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-slate-500" aria-label="Yükleniyor" />
      </main>
    );
  }

  if (profile && !profile.approved) {
    return <PendingApproval name={profile.full_name} onSignOut={() => void signOut()} />;
  }

  const isAdmin = profile?.role === "admin";
  const nav = [
    { href: "/", label: "Görevler", icon: ClipboardList },
    { href: "/tara", label: "Ürün Tara", icon: ScanLine },
    ...(isAdmin ? [{ href: "/yonetim", label: "Yönetim", icon: Settings }] : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-slate-900 px-4 py-3 text-white pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h1 className="text-xl font-extrabold tracking-tight">{title}</h1>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-200 active:bg-slate-700"
        >
          <LogOut className="h-5 w-5" aria-hidden />
          Çıkış
        </button>
      </header>

      <main className="flex-1 pb-28">
        {adminOnly && !isAdmin ? (
          <div className="m-4 rounded-2xl bg-white p-6 text-lg font-semibold text-slate-800">
            Bu ekran yalnızca yöneticilere açıktır.
          </div>
        ) : (
          children
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-slate-300 bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="flex">
          {nav.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <li key={href} className="flex-1">
                <Link
                  href={href}
                  className={`flex h-20 flex-col items-center justify-center gap-1 text-sm font-bold ${
                    active ? "bg-slate-900 text-white" : "text-slate-700 active:bg-slate-200"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="h-7 w-7" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
