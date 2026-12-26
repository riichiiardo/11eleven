import { useEffect, useState } from "react";

type Option = { id: string; name: string; ruleId?: string | null };

export function useCompetitionChoice<T extends Option>(
  options: T[] | undefined | null,
  clubId?: string,
  tournamentId?: string,
  requested?: string | null,
) {
  const key = clubId && tournamentId ? `11eleven:competition:${tournamentId}:${clubId}` : "";
  const [choice, setChoice] = useState({ key: "", id: "" });
  let preferred = choice.key === key ? choice.id : "";
  try {
    if (!preferred && key) preferred = sessionStorage.getItem(key) ?? "";
  } catch {
    // Private browsing can restrict storage.
  }
  const selected = options?.find(item => item.id === requested)
    ?? options?.find(item => item.id === preferred)
    ?? options?.find(item => item.ruleId === "champions" || /\bchampions\b/i.test(item.name))
    ?? options?.[0];

  useEffect(() => {
    if (!key || !selected) return;
    try {
      sessionStorage.setItem(key, selected.id);
    } catch {
      // The selector still works within this view.
    }
  }, [key, selected]);

  return [selected, (id: string) => setChoice({ key, id })] as const;
}
