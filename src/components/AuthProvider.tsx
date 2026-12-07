"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";

interface AuthState {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  configError: string | null;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function missingConfigMessage(): string | null {
  return isSupabaseConfigured()
    ? null
    : "Supabase ayarları eksik: NEXT_PUBLIC_SUPABASE_URL ve NEXT_PUBLIC_SUPABASE_ANON_KEY tanımlayın (.env.example).";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [configError] = useState<string | null>(missingConfigMessage);
  const [loading, setLoading] = useState(configError === null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    if (configError) return;
    const supabase = getSupabase();

    let cancelled = false;
    const loadProfile = async (s: Session | null) => {
      if (!s) {
        setProfile(null);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, role")
        .eq("id", s.user.id)
        .maybeSingle();
      if (!cancelled) setProfile((data as Profile | null) ?? { id: s.user.id, full_name: null, role: "staff" });
    };

    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (!cancelled) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      // onAuthStateChange içinde doğrudan await önerilmez; sırayı bozmadan ertele
      setTimeout(() => void loadProfile(s), 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [configError]);

  const value = useMemo<AuthState>(
    () => ({
      loading,
      session,
      profile,
      configError,
      signOut: async () => {
        await getSupabase().auth.signOut();
      },
    }),
    [loading, session, profile, configError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth, AuthProvider içinde kullanılmalı");
  return ctx;
}
