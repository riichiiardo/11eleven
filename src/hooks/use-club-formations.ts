import { useEffect, useState } from "react";
import { rpc } from "@/infrastructure/supabase/client";
import type { CompetitionFormation } from "@/lib/competition-lineup";
import { errorMessage } from "@/lib/errors";

export function useClubFormations(clubId: string | undefined, tournamentId: string | undefined) {
  const scope = clubId && tournamentId ? `${tournamentId}:${clubId}` : null;
  const [result, setResult] = useState<{
    scope: string;
    options?: CompetitionFormation[];
    error?: string;
  }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!scope) return;
    let active = true;
    void rpc<CompetitionFormation[]>("formation_competitions").then(
      (options) => { if (active) setResult({ scope, options }); },
      (cause) => { if (active) setResult({ scope, error: errorMessage(cause) }); },
    );
    return () => { active = false; };
  }, [scope, attempt]);

  const current = result?.scope === scope ? result : undefined;
  return {
    options: current?.options,
    error: current?.error,
    retry: () => {
      setResult(undefined);
      setAttempt((previous) => previous + 1);
    },
  };
}
