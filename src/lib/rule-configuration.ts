import { z } from "zod";
import type {
  TournamentRules,
  SquadPlayerView,
  RuleCheck,
} from "@/domain/rulesEngine";

const count = z.number().int().min(0).max(1000);
const range = z
  .object({ enabled: z.boolean(), min: count, max: count })
  .refine((v) => v.min <= v.max, "El mínimo no puede superar el máximo.");
export const customRuleSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().trim().min(1).max(100),
    enabled: z.boolean(),
    scope: z.enum(["squad", "xi"]),
    metric: z.enum([
      "players",
      "underAge",
      "nationality",
      "position",
      "averageOvr",
      "totalValue",
    ]),
    parameter: z.string().max(100),
    min: z.number().min(0),
    max: z.number().min(0),
  })
  .refine((v) => v.min <= v.max, "El mínimo no puede superar el máximo.");
export const defaultSeasonLineup = {
  under20Min: 0,
  clubNationMin: 0,
  oneUnder20ClubNationMin: 0,
  distinctKeeperFrom: [] as string[],
  americaMin: 0,
  americaDistinct: false,
};

export const DEFAULT_YOUTH_AGE_LIMIT = 20;

export const competitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(100),
  kind: z.enum(["league", "cup", "league_playoffs"]),
  rounds: z.number().int().min(1).max(10),
  playoffTeams: count,
  promotions: count,
  relegations: count,
  promotionTarget: z.string(),
  relegationTarget: z.string(),
  u20: range,
  youthAgeLimit: z.number().int().min(1).max(100).optional(),
  nationals: range,
  nationality: z.string().trim().max(240),
  extraNationals: range.optional(),
  seasonLineup: z.object({
    under20Min: z.number().int().min(0).max(11),
    clubNationMin: z.number().int().min(0).max(11),
    oneUnder20ClubNationMin: z.number().int().min(0).max(11),
    distinctKeeperFrom: z.array(z.string().min(1)),
    americaMin: z.number().int().min(0).max(11).default(0),
    americaDistinct: z.boolean().default(false),
  }).optional(),
  customRules: z.array(customRuleSchema),
});
export const ruleConfigurationSchema = z
  .object({
    draft: z
      .object({
        maxTransfers: z.number().int().min(0).max(100),
        extraPlayer: z.boolean(),
      })
      .default({ maxTransfers: 6, extraPlayer: false }),
    budget: z.number().min(0).max(2000000000),
    squadSize: z.number().int().min(11).max(1000),
    groups: z.object({ GK: range, DEF: range, MID: range, FWD: range }),
    realClub: range,
    lineupLockHours: z.number().int().min(0).max(72),
    activeCompetitionId: z.string(),
    competitions: z.array(competitionSchema),
    customRules: z.array(customRuleSchema),
  })
  .superRefine((v, ctx) => {
    if (new Set(v.competitions.map((c) => c.id)).size !== v.competitions.length)
      ctx.addIssue({ code: "custom", message: "Hay competiciones repetidas." });
    if (
      v.activeCompetitionId &&
      !v.competitions.some((c) => c.id === v.activeCompetitionId)
    )
      ctx.addIssue({
        code: "custom",
        message: "Selecciona una competición existente.",
      });
    for (const c of v.competitions) {
      if (c.u20.max > 11 || c.nationals.max > 11)
        ctx.addIssue({
          code: "custom",
          message: "Los límites del XI no pueden superar 11.",
        });
      if (
        c.extraNationals?.enabled &&
        (!c.nationality.split(",").some((x) => x.trim()) ||
          c.extraNationals.max > 11)
      )
        ctx.addIssue({
          code: "custom",
          message: `Indica la nacionalidad para ${c.name}.`,
        });
      for (const target of [c.promotionTarget, c.relegationTarget])
        if (
          target &&
          (target === c.id ||
            !v.competitions.some(
              (other) => other.id === target && other.kind !== "cup",
            ))
        )
          ctx.addIssue({
            code: "custom",
            message:
              "El destino de ascenso/descenso debe ser otra liga del Universo.",
          });
    }
  });
export type RuleConfiguration = z.infer<typeof ruleConfigurationSchema>;
export type CompetitionConfiguration = z.infer<typeof competitionSchema>;
export type CustomRule = z.infer<typeof customRuleSchema>;
export type ConfiguredRules = TournamentRules & {
  configuration?: RuleConfiguration;
};

export function configurationFor(rules: ConfiguredRules): RuleConfiguration {
  if (rules.configuration)
    return {
      ...rules.configuration,
      draft: rules.configuration.draft ?? {
        maxTransfers: 6,
        extraPlayer: false,
      },
    };
  return {
    draft: { maxTransfers: 6, extraPlayer: false },
    budget: rules.budget,
    squadSize: rules.squadSize,
    lineupLockHours: rules.lineupLockHours,
    groups: {
      GK: { enabled: true, min: rules.gkMin, max: rules.gkMax },
      DEF: { enabled: true, min: rules.defMin, max: rules.defMax },
      MID: { enabled: true, min: rules.midMin, max: rules.midMax },
      FWD: { enabled: true, min: rules.fwdMin, max: rules.fwdMax },
    },
    realClub: { enabled: true, min: 0, max: rules.maxPerRealClub },
    activeCompetitionId: "",
    competitions: [],
    customRules: [],
  };
}

export function effectiveRules(rules: ConfiguredRules): ConfiguredRules {
  const c = rules.configuration;
  if (!c) return { ...rules, minOvr: 0, maxU21: 1000 };
  const active = c.competitions.find((x) => x.id === c.activeCompetitionId);
  const bounds = (group: keyof RuleConfiguration["groups"]) =>
    c.groups[group].enabled ? c.groups[group] : { min: 0, max: c.squadSize };
  return {
    ...rules,
    budget: c.budget,
    squadSize: c.squadSize,
    gkMin: bounds("GK").min,
    gkMax: bounds("GK").max,
    defMin: bounds("DEF").min,
    defMax: bounds("DEF").max,
    midMin: bounds("MID").min,
    midMax: bounds("MID").max,
    fwdMin: bounds("FWD").min,
    fwdMax: bounds("FWD").max,
    maxPerRealClub: c.realClub.enabled ? c.realClub.max : c.squadSize,
    minOvr: 0,
    maxU21: 1000,
    lineupLockHours: c.lineupLockHours,
    u20Min: active?.u20.enabled ? active.u20.min : 0,
    clubNationalityMin: 0,
    sameNationalityMin: active?.nationals.enabled ? active.nationals.min : 0,
  };
}

export function additionalChecks(
  rules: ConfiguredRules,
  squad: SquadPlayerView[],
  xi: SquadPlayerView[],
  scope: "squad" | "xi",
  ownClubName?: string,
  clubCountry?: string,
): RuleCheck[] {
  const c = rules.configuration;
  if (!c) return [];
  const active = c.competitions.find((x) => x.id === c.activeCompetitionId);
  const checks: RuleCheck[] = [];
  const check = (
    id: string,
    title: string,
    value: number,
    min: number,
    max: number,
    ref: string,
  ) =>
    checks.push({
      id,
      ruleRef: ref,
      label: title,
      value: `${value} / ${min}–${max}`,
      passed: value >= min && value <= max,
      detail: `${title}: ${value}. Rango permitido: ${min}–${max}.`,
      action: { label: "Ver reglas", to: "/dashboard/reglas" },
    });
  void ownClubName;
  void squad;
  if (scope === "xi" && active) {
    const ageLimit = active.youthAgeLimit ?? DEFAULT_YOUTH_AGE_LIMIT;
    if (active.u20.enabled)
      check(
        "competition-u20",
        `Sub-${ageLimit} en el XI`,
        xi.filter((p) => p.age < ageLimit).length,
        active.u20.min,
        active.u20.max,
        `R-11 · Sub-${ageLimit} por competición`,
      );
    const normalize = (country: string) =>
      country
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
    if (active.nationals.enabled) {
      const country = normalize(clubCountry ?? "");
      check(
        "competition-club-nationals",
        `País del club (${clubCountry || "sin configurar"})`,
        xi.filter((p) => country && normalize(p.nationality) === country)
          .length,
        country ? active.nationals.min : 12,
        active.nationals.max,
        "R-12 · País del club",
      );
    }
    const extra =
      active.extraNationals ??
      (active.nationality ? active.nationals : undefined);
    if (extra?.enabled) {
      const countries = new Set(
        active.nationality.split(",").map(normalize).filter(Boolean),
      );
      check(
        "competition-nationals",
        `Nacionalidades de la competición (${active.nationality})`,
        xi.filter((p) => countries.has(normalize(p.nationality))).length,
        extra.min,
        extra.max,
        "Cuota adicional de nacionalidad",
      );
    }
  }
  for (const r of [...c.customRules, ...(active?.customRules ?? [])].filter(
    (r) => r.enabled && r.scope === scope,
  )) {
    const players = scope === "xi" ? xi : squad;
    const value =
      r.metric === "players"
        ? players.length
        : r.metric === "underAge"
          ? players.filter((p) => p.age < Number(r.parameter)).length
          : r.metric === "nationality"
            ? players.filter(
                (p) =>
                  p.nationality.toLowerCase() === r.parameter.toLowerCase(),
              ).length
            : r.metric === "position"
              ? players.filter((p) => p.position === r.parameter).length
              : r.metric === "totalValue"
                ? players.reduce((sum, p) => sum + p.value, 0)
                : players.length
                  ? players.reduce((sum, p) => sum + p.ovr, 0) / players.length
                  : 0;
    check(r.id, r.title, value, r.min, r.max, "Regla personalizada");
  }
  return checks;
}
