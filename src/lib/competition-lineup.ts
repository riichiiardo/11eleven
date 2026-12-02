import type { AppStateView } from "@/domain/appTypes";
import { evaluateLineup, type Lineup } from "@/domain/rulesEngine";
import { additionalChecks, type ConfiguredRules } from "@/lib/rule-configuration";

export type CompetitionFormation = {
  id: string;
  name: string;
  ruleId: string | null;
  lineup: Lineup | null;
  bench?: string[];
};

export function evaluateCompetitionLineup(
  state: AppStateView,
  lineup: Lineup,
  competition?: CompetitionFormation,
) {
  const base = state.rules as ConfiguredRules | null;
  if (!base) return null;
  const rules = competition && base.configuration
    ? { ...base, configuration: { ...base.configuration, activeCompetitionId: competition.ruleId ?? "" } }
    : base;
  const result = evaluateLineup(rules, state.squad, lineup, state.evaluation ?? undefined);
  if (rules.configuration) {
    result.checks = result.checks.filter(
      ({ id }) => id !== "lineup-u20" && id !== "lineup-club-nation",
    );
  }
  result.checks.push(
    ...additionalChecks(rules, state.squad, result.starters, "xi", state.club?.name, state.club?.country),
  );
  result.valid = result.checks.every(({ passed }) => passed);
  return result;
}
