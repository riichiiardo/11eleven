import { QueryClient } from "@tanstack/react-query";
import { queryStore } from "./query-store";

export const scopedQueries = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: typeof window === "undefined" ? Infinity : 180_000,
      retry: 1,
      refetchInterval: 60_000,
    },
  },
});

queryStore.onInvalidate((prefixes) => {
  if (!prefixes) {
    void scopedQueries.resetQueries();
    return;
  }
  void scopedQueries.invalidateQueries({
    predicate: (query) =>
      prefixes.some((prefix) => `${query.queryKey[0]}:`.startsWith(prefix)),
  });
});

export function clearScopedQueries() {
  scopedQueries.clear();
}
