import { useUniverseRealtime } from "@/hooks/use-universe-realtime";
import { getCompetitionArchive } from "@/services/backend/competition-records";
import type { RecordedCompetition } from "@/domain/competition-records";
import { errorMessage } from "@/lib/errors";
import { useEffect, useState, type ReactNode } from "react";
import type { AppStateView } from "@/domain/appTypes";
import { CompetitionArchiveContext, DashboardStateContext } from "./use-dashboard-state";

export function DashboardStateProvider({ state, children }: { state: AppStateView; children: ReactNode }) {
  const universe = state.tournament?.id;
  const userId = state.user?.id;
  useUniverseRealtime(universe, userId);
  return (
    <DashboardStateContext.Provider value={state}>
      {universe && userId ? (
        <ArchiveProvider key={`${userId}:${universe}`} universe={universe}>{children}</ArchiveProvider>
      ) : children}
    </DashboardStateContext.Provider>
  );
}


function ArchiveProvider({ universe, children }: { universe: string; children: ReactNode }) {
  const [data, setData] = useState<RecordedCompetition[] | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const archive = await getCompetitionArchive(universe);
        if (active) {
          setData(archive);
          setError("");
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        pending = false;
      }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 60_000);
    window.addEventListener("focus", load);
    window.addEventListener("eleven:competition", load);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("eleven:competition", load);
    };
  }, [universe, revision]);

  return (
    <CompetitionArchiveContext.Provider value={{ data, error, reload: () => setRevision((value) => value + 1) }}>
      {children}
    </CompetitionArchiveContext.Provider>
  );
}
