import {
  type CompetitionConfiguration,
  DEFAULT_YOUTH_AGE_LIMIT,
  type RuleConfiguration,
} from "@/lib/rule-configuration";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/domain/rulesEngine";

const formats = {
  league: "Liga",
  league_playoffs: "Liga con liguilla",
  cup: "Copa",
};

function quota(range?: CompetitionConfiguration["u20"]) {
  if (!range?.enabled) return "Sin restricción";
  if (range.min === range.max) return `Exactamente ${range.min}`;
  return `De ${range.min} a ${range.max}`;
}

export function CompetitionRuleSummary({
  rules,
  onInspect,
}: {
  rules: RuleConfiguration;
  onInspect: (id: string) => void;
}) {
  const limits = [
    ["Presupuesto inicial general", formatMoney(rules.budget)],
    ["Plantilla", `${rules.squadSize} jugadores`],
    ["Cierre antes del partido", `${rules.lineupLockHours} h`],
    [
      "Draft por presidente",
      `${rules.draft.maxTransfers + Number(rules.draft.extraPlayer)} altas y bajas`,
    ],
  ];
  return (
    <section aria-label="Resumen del reglamento" className="min-w-0 space-y-4">
      <dl className="grid grid-cols-2 gap-3 rounded-xl border bg-card p-4 lg:grid-cols-4">
        {limits.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-base font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {rules.competitions.length > 0 && (
        <>
          <h2 className="display text-lg">
            Requisitos del once por competición
          </h2>
          <p className="text-sm text-muted-foreground">
            Compara los cupos de titulares. Consultar otra competición conserva
            la regla activa del torneo.
          </p>
          <div className="grid min-w-0 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {rules.competitions.map((c) => {
              const extra =
                c.extraNationals ?? (c.nationality ? c.nationals : undefined);
              const active = c.id === rules.activeCompetitionId;
              return (
                <article
                  key={c.id}
                  aria-label={c.name}
                  className={`flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 ${active ? "border-primary bg-primary/5" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 break-words text-base font-bold">
                      {c.name}
                    </h3>
                    {active && (
                      <span className="rounded-md bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground">
                        Regla activa del XI
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {formats[c.kind]} ·{" "}
                    {c.kind === "cup" ? "Partidos por eliminatoria" : "Vueltas"}
                    : {c.rounds}
                  </p>
                  <dl className="mb-auto divide-y text-sm">
                    {[
                      [
                        `Sub-${c.youthAgeLimit ?? DEFAULT_YOUTH_AGE_LIMIT}`,
                        quota(c.u20),
                      ],
                      ["País del club", quota(c.nationals)],
                      [
                        c.nationality || "Nacionalidades adicionales",
                        quota(extra),
                      ],
                    ].map(([label, value], index) => (
                      <div
                        key={index}
                        className="flex flex-wrap justify-between gap-2 py-2"
                      >
                        <dt className="min-w-0 break-words text-muted-foreground">
                          {label}
                        </dt>
                        <dd className="font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full"
                    aria-label={`Consultar reglas de ${c.name}`}
                    onClick={() => onInspect(c.id)}
                  >
                    Ver reglas completas
                  </Button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
