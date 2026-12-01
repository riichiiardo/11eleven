import type { ReactNode } from "react";
import type { AppStateView } from "@/domain/appTypes";
import { DashboardStateContext } from "./use-dashboard-state";

export function DashboardStateProvider({ state, children }: { state: AppStateView; children: ReactNode }) {
  return <DashboardStateContext.Provider value={state}>{children}</DashboardStateContext.Provider>;
}
