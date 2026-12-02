import { api } from "@/services/backend/api";
import type { AppStateView, NeedsLeagueState } from "@/domain/appTypes";
import { useMutation } from "@/services/backend/react";
import { useScopedRead } from "@/services/backend/use-scoped-read";
import { useEffect, useRef, useState } from "react";

/** Ticking clock for the deadline center (lineup lock, next matchday). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export type DashboardState = AppStateView | NeedsLeagueState;

/**
 * The control-room query. `undefined` means loading, `null` means the
 * bootstrap has not run yet (see useEnsureTournament).
 */
export function useTournamentState(): {
  state: DashboardState | undefined | null;
  isLoading: boolean;
  isFullState: boolean;
  queryError: Error | null;
  retry: () => void;
} {
  const query = useScopedRead<DashboardState | null>("tournament.state", "active");
  const state = query.data;
  return {
    state,
    isLoading: state === undefined,
    queryError: query.error,
    retry: () => { void query.refetch(); },
    isFullState: state !== undefined && state !== null && !state.needsLeague,
  };
}

/**
 * Idempotent bootstrap: migrates pre-multi-league deployments (membership +
 * active pointer) and returns `needsLeague` for brand new users, whose UI is
 * the create/join gate.
 */
export function useEnsureTournament(ready: boolean) {
  const ensureSetup = useMutation(api.tournament.ensureSetup);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    ensureSetup().catch((cause: unknown) => {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo inicializar la aplicación.",
      );
    });
  }, [ready, ensureSetup]);

  return { error };
}
