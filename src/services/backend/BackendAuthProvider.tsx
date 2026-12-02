import { useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase, supabaseConfigError } from "@/infrastructure/supabase/client";
import { AuthContext, type AuthValue } from "./auth-context";
import { throwNetwork } from "./network-error";
import { clearScopedQueries, scopedQueries } from "./query-client";
import { queryStore } from "./query-store";

export function BackendAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<{
    user?: { id: string; email?: string; needsPasswordRotation: boolean };
  } | null>(null);
  const [sessionDelayed, setSessionDelayed] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    scopedQueries.mount();
    let active = true;
    let receivedAuthEvent = false;
    const timeout = window.setTimeout(() => setSessionDelayed(true), 12_000);
    let previousUser: string | null | undefined;
    const applySession = (next: typeof session) => {
      if (!active) return;
      const userId = next?.user?.id ?? null;
      if (previousUser !== userId) {
        previousUser = userId;
        clearScopedQueries();
      }
      queryStore.setSessionUser(userId);
      // Auth refreshes tokens independently. React only needs the visible identity.
      setSession(previous =>
        previous?.user?.id === next?.user?.id && previous?.user?.email === next?.user?.email &&
          previous?.user?.needsPasswordRotation === next?.user?.needsPasswordRotation
          ? previous : next,
      );
      window.clearTimeout(timeout);
      setSessionDelayed(false);
      setIsLoading(false);
    };
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      receivedAuthEvent = true;
      applySession(next ? { user: { id: next.user.id, email: next.user.email, needsPasswordRotation: next.user.app_metadata.password_rotation_required === true } } : null);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (receivedAuthEvent) return;
      const user = data.session?.user;
      applySession(user ? { user: { id: user.id, email: user.email, needsPasswordRotation: user.app_metadata.password_rotation_required === true } } : null);
    });
    return () => {
      active = false;
      scopedQueries.unmount();
      window.clearTimeout(timeout);
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthValue>(() => {
    return {
      isLoading,
      isAuthenticated: Boolean(session),
      sessionDelayed,
      cacheUserId: session?.user?.id ?? null,
      needsPasswordRotation: session?.user?.needsPasswordRotation ?? false,
      signIn: async ({ email, password }) => {
        if (supabaseConfigError) throw new Error(supabaseConfigError);
        if (!password) throw new Error("Escribe tu contraseña para continuar.");
        const { error } = await supabase.auth
          .signInWithPassword({ email, password })
          .catch(throwNetwork);
        if (error) throw new Error(error.message);
      },
      signUp: async ({ email, password }) => {
        if (supabaseConfigError) throw new Error(supabaseConfigError);
        const { error } = await supabase.auth
          .signUp({ email, password })
          .catch(throwNetwork);
        if (error) throw new Error(error.message);
      },
      signOut: async () => {
        await supabase.auth.signOut();
      },
    };
  }, [session, sessionDelayed, isLoading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
