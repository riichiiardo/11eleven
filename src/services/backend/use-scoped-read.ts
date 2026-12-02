import { useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "./auth-context";
import { scopedQueries } from "./query-client";
import { resolveRead } from "./react";

export function useScopedRead<T>(
  ref: string,
  universe: string | undefined,
  args?: Record<string, unknown>,
  enabled = true,
) {
  const userId = useContext(AuthContext)?.cacheUserId;
  return useQuery(
    {
      queryKey: [ref, userId, universe, args],
      queryFn: () => resolveRead(ref, args) as Promise<T>,
      enabled: Boolean(userId && universe && enabled),
      // Keep the visible result while a new filter or page loads in the same scope.
      placeholderData: (previous, query) =>
        query?.queryKey[1] === userId && query?.queryKey[2] === universe
          ? previous
          : undefined,
    },
    scopedQueries,
  );
}
