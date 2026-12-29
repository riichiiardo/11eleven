import { withSaleStatus } from "@/domain/sale-status";
/**
 * 11Eleven — adaptadores de las RPCs de lectura.
 *
 * Las RPCs de supabase/views.sql ya devuelven jsonb con claves camelCase, así
 * que aquí solo se normalizan timestamps (timestamptz → ms) y se tipan las
 * respuestas para la capa de compatibilidad.
 */

import {
  AVAILABILITIES,
  autoLineup,
  evaluateLineup,
  evaluateSquadRules,
  isFormationCode,
  type Lineup,
} from "@/domain/rulesEngine";
import type { AppStateView, DraftPoolPlayerView } from "@/domain/appTypes";
import {
  effectiveRules,
  additionalChecks,
  type ConfiguredRules,
} from "@/lib/rule-configuration";

type Json = Record<string, unknown>;

const ts = (v: unknown): number | null => (typeof v === "number" ? v : null);

export function adaptTournamentState(raw: Json | null): Json | null {
  if (!raw) return raw;
  const rawUser = raw.user as { name?: string | null } | undefined;
  const normalized = rawUser
    ? { ...raw, user: { ...rawUser, name: rawUser.name ?? "" } }
    : raw;
  if (raw.needsLeague || raw.needsClub) return normalized;
  const state = normalized as unknown as AppStateView;
  if (!state.rules || !state.club) return normalized;
  const rules = effectiveRules(state.rules as ConfiguredRules);
  const squad = (state.squad ?? []).map(withSaleStatus);
  const saved = state.lineup;
  const formation =
    saved && isFormationCode(saved.formation)
      ? saved.formation
      : isFormationCode(state.rules.fc27FormationCode)
        ? state.rules.fc27FormationCode
        : "4-2-3-1";
  // Preserve a saved XI; propose one only when none has been saved yet.
  const lineup: Lineup =
    saved && Array.isArray(saved.slots) && saved.slots.length > 0
      ? { formation, slots: saved.slots }
      : autoLineup(squad, formation);
  const evaluation = evaluateSquadRules(
    rules,
    squad,
    state.budget?.available ?? 0,
    state.club.name,
  );
  evaluation.checks.push(
    ...additionalChecks(rules, squad, [], "squad", state.club.name),
  );
  evaluation.violations = evaluation.checks.filter((check) => !check.passed);
  evaluation.passed = evaluation.violations.length === 0;
  const lineupEvaluation = evaluateLineup(
    rules,
    squad,
    lineup,
    evaluation,
    state.club.country,
  );
  if (rules.configuration)
    lineupEvaluation.checks = lineupEvaluation.checks.filter(
      (check) => check.id !== "lineup-u20" && check.id !== "lineup-club-nation",
    );
  lineupEvaluation.checks.push(
    ...additionalChecks(
      rules,
      squad,
      lineupEvaluation.starters,
      "xi",
      state.club.name,
      state.club.country,
    ),
  );
  lineupEvaluation.valid = lineupEvaluation.checks.every(
    (check) => check.passed,
  );
  return {
    ...normalized,
    rules,
    squad,
    availability: Object.fromEntries(
      AVAILABILITIES.map((status) => [
        status,
        squad.filter((player) => player.availability === status).length,
      ]),
    ),
    lineup,
    evaluation,
    actions:
      state.actions ??
      (evaluation.passed
        ? []
        : [
            {
              id: "squad-rules",
              tone: "warning",
              title: "Revisa tu plantilla",
              description:
                "Hay requisitos del reglamento pendientes de cumplir.",
              action: {
                label: "Ver plantilla",
                to: "/dashboard/club/plantilla",
              },
            },
          ]),
    lineupEvaluation,
  };
}

export function adaptOffer(o: Json): Json {
  return {
    ...o,
    createdAt: ts(o.createdAt),
    updatedAt: ts(o.updatedAt),
    agreedAt: ts(o.agreedAt),
    executedAt: ts(o.executedAt),
  };
}

export function adaptOfferList(rows: Json[] | null): Json[] {
  return (rows ?? []).map(adaptOffer);
}

export function adaptMarketOverview(raw: Json | null) {
  if (!raw) return null;
  return {
    ...raw,
    received: adaptOfferList(raw.received as Json[] | null),
    sent: adaptOfferList(raw.sent as Json[] | null),
    reserved: adaptOfferList(raw.reserved as Json[] | null),
    history: adaptOfferList(raw.history as Json[] | null),
  };
}

export function adaptDraft(raw: Json | null) {
  if (!raw) return null;
  // Historical joins can return null after a president or player leaves.
  const records = (rows: unknown) => Array.isArray(rows)
    ? rows.filter(row => row !== null && typeof row === "object")
    : [];
  return {
    ...raw,
    turnOrder: records(raw.turnOrder),
    picks: records(raw.picks),
  };
}

/** The SQL RPC returns an envelope; the draft UI consumes its player list. */
export function adaptDraftPool(raw: unknown): DraftPoolPlayerView[] {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as Json).players))
    throw new Error("El catálogo del draft devolvió una respuesta no válida.");
  return (raw as { players: DraftPoolPlayerView[] }).players;
}

/** No prepared draft is a valid state, not a rendering failure. */
export function adaptAdminOverview(raw: Json | null): Json | null {
  if (!raw) return null;
  const object = (v: unknown): Json =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {};
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const draft = object(raw.draft);
  const market = object(raw.market);
  const competition = object(raw.competition);
  const normalized: Json = {
    ...raw,
    presidents: list(raw.presidents).map((item) => {
      const president = object(item);
      const isPlaceholder = (name: unknown) =>
        typeof name !== "string" || !name.trim() || name.trim().toLowerCase() === "presidente";
      if (!isPlaceholder(president.displayName)) return president;
      if (!isPlaceholder(president.nickname)) return { ...president, displayName: president.nickname };
      const clubName = typeof president.clubName === "string" ? president.clubName.trim() : "";
      return {
        ...president,
        displayName: clubName ? `Presidente de ${clubName}` : president.email || "Presidente sin nombre",
      };
    }),
    draft: {
      status: null,
      statusLabel: "Sin preparar",
      statusHint: "Todavía no se ha preparado un orden de turnos.",
      round: 0,
      totalRounds: 0,
      pickSeconds: 300,
      snake: true,
      currentDeadline: null,
      currentPresidentId: null,
      currentNickname: null,
      currentClubName: null,
      orderSize: 0,
      totalSteps: 0,
      totalPicks: 0,
      poolSize: 0,
      reservedPending: 0,
      executedReserved: 0,
      invalidatedReserved: 0,
      ...draft,
      turnOrder: list(draft.turnOrder),
      picks: list(draft.picks),
      unsignedPresidents: list(draft.unsignedPresidents),
    },
    market: {
      ...market,
      reserved: adaptOfferList(list(market.reserved) as Json[]),
      recent: adaptOfferList(list(market.recent) as Json[]),
      pending: market.pending ?? 0,
      open: market.open ?? false,
    },
    competition: {
      available: false,
      currentMatchday: 0,
      totalMatchdays: 0,
      calendarMatchdays: 0,
      myMatch: null,
      previousMatch: null,
      playedCount: 0,
      totalCount: 0,
      leader: null,
      ...competition,
      matchdays: list(competition.matchdays),
      standings: list(competition.standings),
    },
    totals: {
      squads: 0,
      players: 0,
      committedBudget: 0,
      freeClubs: 0,
      ...object(raw.totals),
    },
  };
  for (const key of [
    "admins",
    "clubs",
    "activity",
    "prizes",
    "availableTeams",
    "grants",
  ])
    normalized[key] = list(raw[key]);
  return normalized;
}
