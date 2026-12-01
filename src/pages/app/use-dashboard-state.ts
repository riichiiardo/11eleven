import { createContext, useContext } from "react";
import { useOutletContext } from "react-router";
import type { AppStateView } from "@/domain/appTypes";

export const DashboardStateContext = createContext<AppStateView | null>(null);
export function useDashboardState() {
  const provided = useContext(DashboardStateContext);
  const outletState = useOutletContext<AppStateView>();
  return provided ?? outletState ?? null;
}
