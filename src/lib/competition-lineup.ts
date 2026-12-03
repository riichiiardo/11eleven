import type { AppStateView } from "@/domain/appTypes";
import { evaluateLineup, FORMATIONS, isFormationCode, type Lineup } from "@/domain/rulesEngine";
import { additionalChecks, DEFAULT_YOUTH_AGE_LIMIT, type ConfiguredRules } from "@/lib/rule-configuration";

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

function normalizeCountry(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const americanNationalities = new Set([
  "Anguila", "Antigua y Barbuda", "Argentina", "Aruba", "Bahamas", "Barbados", "Belice",
  "Bermudas", "Bolivia", "Bonaire", "Brasil", "Canadá", "Chile", "Colombia", "Costa Rica",
  "Cuba", "Curasao", "Dominica", "Ecuador", "EE.UU.", "Estados Unidos", "El Salvador",
  "French Guiana", "Guayana Francesa", "Granada", "Guadeloupe", "Guadalupe", "Guatemala",
  "Guyana", "Haití", "Honduras", "I. Vírgenes EEUU", "Islas Caimán", "Islas Turcas y Caicos",
  "Islas Vírgenes Británicas", "Islas Vírgenes de los Estados Unidos", "Jamaica", "Martinique",
  "Martinica", "México", "Montserrat", "Nicaragua", "Panamá", "Paraguay", "Perú", "Puerto Rico",
  "R. Dominicana", "República Dominicana", "San Cristóbal y Nieves", "Santa Lucía",
  "San Vicente y las Granadinas", "Sint Maarten (Dutch part)", "Surinam", "Trinidad y Tobago",
  "Uruguay", "Venezuela",
].map(normalizeCountry));

export function seasonLineupWarnings(
  state: AppStateView,
  lineup: Lineup,
  options: CompetitionFormation[],
  competition?: CompetitionFormation,
) {
  const configuration = (state.rules as ConfiguredRules | null)?.configuration;
  const rules = configuration?.competitions.find((item) => item.id === competition?.ruleId);
  const policy = rules?.seasonLineup;
  const ageLimit = rules?.youthAgeLimit ?? DEFAULT_YOUTH_AGE_LIMIT;
  if (!policy || !state.club) return [];

  const country = normalizeCountry(state.club.country ?? "");
  const starters = new Set(lineup.slots.map((slot) => slot.playerId));
  const xi = state.squad.filter((player) => starters.has(player.playerId));
  const countries = xi.map((player) => normalizeCountry(player.nationality ?? ""));
  const availableYouth = state.squad.filter((player) => player.age < ageLimit).length;
  const exception = availableYouth === 1 && policy.oneUnder20ClubNationMin > 0;
  const minimumYoung = exception ? 1 : policy.under20Min;
  const minimumNational = exception ? policy.oneUnder20ClubNationMin : policy.clubNationMin;
  const young = xi.filter((player) => player.age < ageLimit).length;
  const nationals = countries.filter((nationality) => country && nationality === country).length;
  const warnings: string[] = [];
  if (young < minimumYoung) warnings.push(`Sub-${ageLimit} titulares: ${young} de ${minimumYoung} requeridos.`);
  if (nationals < minimumNational) warnings.push(`Nacionales del club titulares: ${nationals} de ${minimumNational} requeridos.`);

  const fromAmerica = countries.filter((nationality) => americanNationalities.has(nationality)).length;
  const americans = policy.americaDistinct && americanNationalities.has(country)
    ? fromAmerica - Math.min(nationals, minimumNational) : fromAmerica;
  if (americans < policy.americaMin) {
    warnings.push(`Titulares de América${policy.americaDistinct ? " adicionales a la cuota nacional" : ""}: ${americans} de ${policy.americaMin} requeridos.`);
  }

  const goalkeeper = (xi: Lineup) => {
    if (!isFormationCode(xi.formation)) return null;
    const slot = FORMATIONS[xi.formation].slots.find((position) => position.group === "GK");
    return xi.slots.find(({ slotId }) => slotId === slot?.id)?.playerId;
  };
  const keeper = goalkeeper(lineup);
  if (keeper) {
    for (const other of options) {
      if (other.id !== competition?.id && other.ruleId && policy.distinctKeeperFrom.includes(other.ruleId) &&
        other.lineup && goalkeeper(other.lineup) === keeper) {
        warnings.push(`El portero titular también está guardado como titular en ${other.name}.`);
      }
    }
  }
  return warnings;
}
