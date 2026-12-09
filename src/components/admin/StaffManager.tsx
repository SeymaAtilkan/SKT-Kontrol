"use client";

import { useEffect, useState } from "react";
import { Copy, KeyRound, Loader2, ShieldCheck, UserPlus, UserX, UserCheck, X } from "lucide-react";
import { createStaff, listStaff, updateStaff } from "@/lib/api";
import { formatTR, toTRDate } from "@/lib/dates";
import type { StaffMember } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

/** Okunması ve söylenmesi kolay, karışan karakterleri (0/O, 1/l/I) içermeyen şifre. */
function generatePassword(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  const raw = Array.from(bytes, (b) => chars[b % chars.length]).join("");
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

interface Credentials {
  email: string;
  password: string;
}

export function StaffManager() {
  const { session } = useAuth();
  const [items, setItems] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shown, setShown] = useState<Credentials | null>(null);

  const refresh = () =>
    listStaff()
      .then((rows) => {
        setItems(rows);
        setError(null);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));

  useEffect(() => {
    void refresh();
  }, []);

  const act = async (m: StaffMember, patch: Parameters<typeof updateStaff>[0], creds?: Credentials) => {
    setBusyId(m.id);
    setError(null);
    try {
      await updateStaff(patch);
      if (creds) setShown(creds);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const myId = session?.user.id;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="staff-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="staff-title" className="text-2xl font-extrabold text-slate-900">
          Çalışanlar
        </h2>
        {!adding && (
          <button
            type="button"
            onClick={() => {
              setShown(null);
              setAdding(true);
            }}
            className="flex h-12 items-center gap-2 rounded-xl bg-slate-900 px-4 font-extrabold text-white active:bg-black"
          >
            <UserPlus className="h-5 w-5" aria-hidden />
            Çalışan Ekle
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-700 bg-red-50 p-3 font-semibold text-red-900">
          {error}
        </div>
      )}

      {shown && <CredentialsCard creds={shown} onClose={() => setShown(null)} />}

      {adding && (
        <AddStaffForm
          onCancel={() => setAdding(false)}
          onCreated={async (creds) => {
            setAdding(false);
            setShown(creds);
            await refresh();
          }}
        />
      )}

      {loading && items.length === 0 && (
        <Loader2 className="mx-auto h-10 w-10 animate-spin text-slate-500" aria-label="Yükleniyor" />
      )}

      <ul className="flex flex-col gap-2">
        {items.filter((m) => m.approved).map((m) => {
          const isMe = m.id === myId;
          const busy = busyId === m.id;
          return (
            <li key={m.id} className={`flex flex-col gap-2 rounded-2xl bg-white p-3 ${m.disabled ? "opacity-60" : ""}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold leading-tight text-slate-900">
                    {m.full_name || m.email.split("@")[0]} {isMe && <span className="text-sm font-semibold text-slate-500">(siz)</span>}
                  </p>
                  <p className="truncate text-sm text-slate-600">{m.email}</p>
                  {m.reset_requested && (
                    <p className="mt-1 inline-block rounded-lg bg-amber-200 px-2 py-0.5 text-sm font-extrabold text-amber-950">
                      Şifre talebi var: &quot;Yeni şifre&quot;ye basın
                    </p>
                  )}
                  <p className="text-sm text-slate-600">
                    {m.last_sign_in_at ? `Son giriş: ${formatTR(toTRDate(m.last_sign_in_at))}` : "Henüz giriş yapmadı"}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2 py-1 text-sm font-extrabold ${
                    m.disabled ? "bg-slate-300 text-slate-800" : m.role === "admin" ? "bg-blue-700 text-white" : "bg-slate-200 text-slate-900"
                  }`}
                >
                  {m.disabled ? "Kapalı" : m.role === "admin" ? "Yönetici" : "Çalışan"}
                </span>
              </div>
              {!isMe && (
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const password = generatePassword();
                      void act(m, { id: m.id, password }, { email: m.email, password });
                    }}
                    className="flex h-14 flex-col items-center justify-center rounded-xl bg-slate-200 text-xs font-bold text-slate-900 active:bg-slate-300 disabled:opacity-50"
                  >
                    <KeyRound className="h-5 w-5" aria-hidden />
                    Yeni şifre
                  </button>
                  <button
                    type="button"
                    disabled={busy || m.disabled}
                    onClick={() => void act(m, { id: m.id, role: m.role === "admin" ? "staff" : "admin" })}
                    className="flex h-14 flex-col items-center justify-center rounded-xl bg-slate-200 text-xs font-bold text-slate-900 active:bg-slate-300 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-5 w-5" aria-hidden />
                    {m.role === "admin" ? "Çalışan yap" : "Yönetici yap"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(m, { id: m.id, disabled: !m.disabled })}
                    className={`flex h-14 flex-col items-center justify-center rounded-xl text-xs font-bold disabled:opacity-50 ${
                      m.disabled ? "bg-green-700 text-white active:bg-green-800" : "bg-red-700 text-white active:bg-red-800"
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : m.disabled ? (
                      <UserCheck className="h-5 w-5" aria-hidden />
                    ) : (
                      <UserX className="h-5 w-5" aria-hidden />
                    )}
                    {m.disabled ? "Aç" : "Kapat"}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-slate-600">
        Kapatılan hesap yeni giriş yapamaz. Açık oturumu en geç bir saat içinde sona erer.
      </p>
    </section>
  );
}

function AddStaffForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (c: Credentials) => void | Promise<void> }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(generatePassword);
  const [role, setRole] = useState<"staff" | "admin">("staff");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createStaff({ email, password, full_name: fullName, role });
      await onCreated({ email: email.trim().toLowerCase(), password });
    } catch (ex) {
      setError((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border-4 border-blue-700 bg-white p-3">
      <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
        Ad Soyad
        <input
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
          autoComplete="off"
          required
        />
      </label>
      <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
        E-posta
        <input
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-14 rounded-xl border-2 border-slate-400 px-3 text-lg font-normal"
          autoComplete="off"
          required
        />
      </label>
      <label className="flex flex-col gap-1 text-base font-bold text-slate-800">
        Şifre
        <div className="flex gap-2">
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={8}
            className="h-14 min-w-0 flex-1 rounded-xl border-2 border-slate-400 px-3 font-mono text-lg font-normal"
            autoComplete="off"
            required
          />
          <button
            type="button"
            onClick={() => setPassword(generatePassword())}
            className="h-14 rounded-xl bg-slate-200 px-3 text-sm font-bold active:bg-slate-300"
          >
            Yeni üret
          </button>
        </div>
      </label>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Rol">
        {(["staff", "admin"] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={role === r}
            onClick={() => setRole(r)}
            className={`h-14 rounded-xl text-lg font-extrabold ${role === r ? "bg-slate-900 text-white" : "bg-slate-200 text-slate-900"}`}
          >
            {r === "staff" ? "Çalışan" : "Yönetici"}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-2 font-semibold text-red-900">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className="h-14 rounded-xl bg-slate-200 text-lg font-bold">
          Vazgeç
        </button>
        <button
          type="submit"
          disabled={busy}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-green-700 text-lg font-extrabold text-white disabled:opacity-50"
        >
          {busy && <Loader2 className="h-5 w-5 animate-spin" />}
          Hesabı Aç
        </button>
      </div>
    </form>
  );
}

function CredentialsCard({ creds, onClose }: { creds: Credentials; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `SKT Kontrol girişi\nAdres: ${typeof window !== "undefined" ? window.location.origin : ""}\nE-posta: ${creds.email}\nŞifre: ${creds.password}`;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border-4 border-green-700 bg-green-50 p-3" role="status">
      <div className="flex items-start justify-between gap-2">
        <p className="text-lg font-extrabold text-green-900">Giriş bilgileri hazır</p>
        <button type="button" onClick={onClose} aria-label="Kapat" className="h-10 w-10 rounded-lg active:bg-green-100">
          <X className="mx-auto h-6 w-6" />
        </button>
      </div>
      <p className="text-base text-green-950">Bu şifre bir daha gösterilmez. Çalışana şimdi iletin.</p>
      <pre className="whitespace-pre-wrap rounded-xl bg-white p-3 font-mono text-base text-slate-900">{text}</pre>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => setCopied(true));
        }}
        className="flex h-14 items-center justify-center gap-2 rounded-xl bg-green-700 text-lg font-extrabold text-white active:bg-green-800"
      >
        <Copy className="h-5 w-5" aria-hidden />
        {copied ? "Kopyalandı" : "Kopyala"}
      </button>
    </div>
  );
}
