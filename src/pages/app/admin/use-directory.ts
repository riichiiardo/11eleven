import { useState } from "react";
import { searchKey } from "@/lib/club-search";

export function useDirectory<T>(
  items: T[],
  fields: (item: T) => (string | null | undefined)[],
  category: (item: T) => string,
) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const term = searchKey(query);
  const rows = items.filter(item =>
    (!filter || category(item) === filter) &&
    (!term || fields(item).some(field => searchKey(field ?? "").includes(term))),
  );
  return {
    rows, total: items.length, query, setQuery, filter, setFilter,
    reset: () => { setQuery(""); setFilter(""); },
  };
}
