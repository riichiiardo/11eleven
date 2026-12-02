import { summarizeVerifiedSeason } from "@/domain/competition-records";
import { createContext, useContext } from "react";
import { useOutletContext } from "react-router";
import type { AppStateView } from "@/domain/appTypes";

export const DashboardStateContext = createContext<AppStateView | null>(null);
export function useDashboardState() {
  const provided = useContext(DashboardStateContext);
  const outletState = useOutletContext<AppStateView>();
  return provided ?? outletState ?? null;
}


export const CompetitionArchiveContext = createContext<{
  data: import("@/domain/competition-records").RecordedCompetition[] | null;
  error: string;
  reload: () => void;
} | null>(null);

export function useCompetitionArchive() {
  return useContext(CompetitionArchiveContext);
}

export function useVerifiedSeason() {
  return summarizeVerifiedSeason(useCompetitionArchive()?.data);
}
