import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/services/backend/api";
import type { AppStateView, ClubView } from "@/domain/appTypes";
import type { Id } from "@/domain/ids";
import { formatMoney } from "@/domain/rulesEngine";
import { errorMessage } from "@/lib/errors";
import { useMutation } from "@/services/backend/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Crest } from "@/components/eleven/Crest";
import { BrandLockup } from "@/components/eleven/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CheckCircle2,
  Info,
  Loader2,
  Search,
  ShieldCheck,
  Globe,
  Flag,
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function ClubSelection({ state }: { state: AppStateView }) {
  const navigate = useNavigate();
  const chooseTeam = useMutation(api.tournament.chooseCatalogTeam);
  const ensureCatalog = useMutation(api.tournament.ensureTeamCatalog);
  const [query, setQuery] = useState("");
  const [healingCatalog, setHealingCatalog] = useState(false);
  const catalogRepair = useRef(false);

  // Self-heal: if the global catalogue is empty (fresh deployment or stale
  // test data), seed it once so the picker always has teams to show. The
  // mutation is idempotent and the state query refreshes reactively.
  useEffect(() => {
    if (catalogRepair.current || state.teamCatalog.length > 0) return;
    catalogRepair.current = true;
    setHealingCatalog(true);
    ensureCatalog()
      .then((result) => {
        if (result.inserted > 0) {
          toast.success("Catálogo de equipos cargado", {
            description: `${result.inserted} equipos disponibles para elegir.`,
          });
        }
      })
      .catch((cause: unknown) => {
        catalogRepair.current = false;
        toast.error("No se pudo cargar el catálogo de equipos", {
          description: errorMessage(cause),
        });
      })
      .finally(() => setHealingCatalog(false));
  }, [state.teamCatalog.length, ensureCatalog]);
  const [country, setCountry] = useState<string>("Todos");
  const [league, setLeague] = useState<string>("Todas");
  const [candidate, setCandidate] = useState<ClubView | null>(null);
  const [saving, setSaving] = useState(false);

  const leagueOptions = useMemo(() => {
    const term = country.trim().toLowerCase();
    const leagues = state.teamCatalog
      .filter((club) => !term || club.country.toLowerCase().includes(term))
      .map((club) => club.league);
    return ["Todas", ...new Set(leagues)];
  }, [state.teamCatalog, country]);

  const visible = state.teamCatalog.filter((club) => {
    const countryTerm = country.trim().toLowerCase();
    const leagueTerm = league.trim().toLowerCase();
    const matchesCountry =
      country === "Todos" || !countryTerm || club.country.toLowerCase().includes(countryTerm);
    const matchesLeague =
      league === "Todas" || !leagueTerm || club.league.toLowerCase().includes(leagueTerm);
    const term = query.trim().toLowerCase();
    const matchesQuery =
      !term ||
      club.name.toLowerCase().includes(term) ||
      club.league.toLowerCase().includes(term) ||
      club.country.toLowerCase().includes(term);
    return matchesCountry && matchesLeague && matchesQuery;
  });

  const rules = state.rules;
  const isSkipable = state.isAdmin;
  const skipToRules = () => navigate("/dashboard/admin");

  const confirm = async () => {
    if (!candidate?.catalogTeamId) return;
    setSaving(true);
    try {
      await chooseTeam({ catalogTeamId: candidate.catalogTeamId });
      toast.success(`¡Bienvenido a ${candidate.name}!`, {
        description: candidate.rosterSize ? "Tu plantilla preseleccionada está disponible." : "Puedes consultar tu plantilla en Mi Club.",
      });
      setCandidate(null);
    } catch (cause) {
      toast.error("No se pudo confirmar el equipo", { description: errorMessage(cause) });
    } finally {
      setSaving(false);
    }
  };

  const buildClubView = (entry: (typeof state.teamCatalog)[0]): ClubView => ({
    id: entry.id as Id<"clubs">,
    name: entry.name,
    league: entry.league,
    country: entry.country,
    colorPrimary: entry.colors[0],
    colorSecondary: entry.colors[1],
    shortName: entry.name.slice(0, 3).toUpperCase(),
    catalogTeamId: entry.id as Id<"teamCatalog">,
    crestUrl: entry.crestUrl,
    presidentNickname: entry.takenByMe ? (state.president?.nickname ?? "Tú") : null,
    rosterSize: entry.playerCount,
    averageOvr: 0,
    totalValue: 0,
    presidentName: entry.takenByMe ? state.president?.nickname ?? null : null,
  });

  return (
    <div className="rail-surface min-h-screen px-4 py-8 text-white sm:px-6 lg:py-12">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <BrandLockup />
            <h1 className="display mt-6 text-3xl leading-tight sm:text-4xl">
              Elige el equipo que vas a presidir
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-white/70">
              Hola {state.user.name}, dentro de{" "}
              <strong className="font-semibold text-white">
                {state.tournament?.name}
              </strong>{" "}
              ({state.tournament?.season}). Explora el catálogo global de equipos
              por país y liga. Recibirás la plantilla preseleccionada del equipo, si está disponible
              y podrás gestionarla desde el primer ingreso.
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            {state.isAdmin ? (
              <Badge className="border-0 bg-gold/20 text-amber-100">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Administrador de la liga
              </Badge>
            ) : null}
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/75">
              {state.teamCatalog.length} equipos ·{" "}
              {new Set(state.teamCatalog.map((t) => t.country)).size} países ·{" "}
              {new Set(state.teamCatalog.map((t) => t.league)).size} ligas
            </p>
          </div>
        </header>

        {isSkipable ? (
          <button
            type="button"
            onClick={skipToRules}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2.5 text-sm font-semibold text-amber-200 transition-colors hover:bg-gold/20"
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            Omitir elección y configurar reglas primero
          </button>
        ) : null}

        {rules ? (
          <section
            aria-label="Reglas clave de la liga"
            className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <RuleChip label="Presupuesto" value={formatMoney(rules.budget)} />
            <RuleChip
              label="Plantilla"
              value={`${rules.squadSize} jugadores`}
              hint={`POR ${rules.gkMin}-${rules.gkMax} · DEF ${rules.defMin}-${rules.defMax}`}
            />
            <RuleChip
              label="OVR mínimo"
              value={`${rules.minOvr}`}
              hint={`Máx. sub-21 · ${rules.maxU21}`}
            />
            <RuleChip
              label="Cierre de alineación"
              value={`${rules.lineupLockHours} h antes`}
              hint="Se fija en cada jornada"
            />
          </section>
        ) : null}

        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1">
              <Globe className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/75" aria-hidden="true" />
              <Input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="País…"
                aria-label="Filtrar por país"
                className="h-11 border-white/15 bg-white/10 pl-9 text-white placeholder:text-white/75"
              />
            </div>
            <div className="relative flex-1">
              <Flag className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/75" aria-hidden="true" />
              <Input
                value={league}
                onChange={(e) => setLeague(e.target.value)}
                placeholder="Liga…"
                aria-label="Filtrar por liga"
                className="h-11 border-white/15 bg-white/10 pl-9 text-white placeholder:text-white/75"
              />
            </div>
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/75" aria-hidden="true" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar equipo…"
                aria-label="Buscar equipo"
                className="h-11 border-white/15 bg-white/10 pl-9 text-white placeholder:text-white/75"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {leagueOptions.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setLeague(option)}
                aria-pressed={league === option}
                className={cn(
                  "min-h-11 rounded-lg border px-3 text-xs font-semibold transition-colors",
                  league === option
                    ? "border-brand-bright bg-brand/25 text-white"
                    : "border-white/15 bg-white/5 text-white/70 hover:bg-white/10",
                )}
              >
                {option}
              </button>
            ))}
          </div>

          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((entry) => {
              const taken = entry.takenByMe || entry.takenByOther;
              return (
                <li
                  key={entry.id}
                  className={cn(
                    "flex flex-col gap-3 rounded-2xl border p-4 transition-colors",
                    taken
                      ? "border-white/10 bg-white/[0.03] opacity-70"
                      : "border-white/12 bg-white/[0.06] hover:border-brand-bright/60",
                  )}
                >
                  <div className="flex items-center gap-3">
                    <Crest
                      name={entry.name}
                      shortName={entry.name.slice(0, 3).toUpperCase()}
                      colors={entry.colors}
                      crestUrl={entry.crestUrl}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="display truncate text-sm text-white">{entry.name}</p>
                      <p className="truncate text-xs text-white/75">
                        {entry.league} · {entry.country}
                      </p>
                    </div>
                  </div>

                  <dl className="num grid grid-cols-2 gap-2 text-xs text-white/70">
                    <div>
                      <dt className="uppercase tracking-wide text-white/75">Presupuesto</dt>
                      <dd className="text-sm font-semibold text-white">
                        {formatMoney(rules?.budget ?? 0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="uppercase tracking-wide text-white/75">Jugadores</dt>
                      <dd className="text-sm font-semibold text-white">
                        {rules?.squadSize ?? "—"}
                      </dd>
                    </div>
                  </dl>

                  {taken ? (
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/75">
                      <Info className="size-3.5" aria-hidden="true" />
                      {entry.takenByMe ? "Tu equipo seleccionado" : "Ya presidido por otro Presidente"}
                    </p>
                  ) : (
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      Disponible
                    </p>
                  )}

                  <Button
                    type="button"
                    disabled={taken}
                    onClick={() => setCandidate(buildClubView(entry))}
                    className="min-h-11"
                    variant={taken ? "secondary" : "default"}
                  >
                    {taken ? "No disponible" : "Seleccionar equipo"}
                  </Button>
                </li>
              );
            })}
          </ul>

          {visible.length === 0 ? (
            <p className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-white/70">
              {healingCatalog
                ? "Cargando el catálogo global de equipos…"
                : "No hay equipos que coincidan con los filtros. Cambia de país, liga o término de búsqueda."}
            </p>
          ) : null}
        </section>
      </div>

      <Dialog open={Boolean(candidate)} onOpenChange={(open) => !open && setCandidate(null)}>
        <DialogContent className="sm:max-w-md">
          {candidate ? (
            <>
              <DialogHeader>
                <DialogTitle className="display">¿Quieres representar este equipo?</DialogTitle>
                <DialogDescription>
                  Esta decisión te asigna la presidencia dentro de {state.tournament?.name}.
                </DialogDescription>
              </DialogHeader>

              <div className="flex items-center gap-3 rounded-xl border bg-muted/40 p-3">
                <Crest
                  name={candidate.name}
                  shortName={candidate.shortName}
                  colors={[candidate.colorPrimary, candidate.colorSecondary]}
                  crestUrl={candidate.crestUrl}
                  size="xl"
                />
                <div>
                  <p className="display text-sm">{candidate.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {candidate.league} · {candidate.country}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border p-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Presupuesto
                  </dt>
                  <dd className="num mt-0.5 font-bold">{formatMoney(rules?.budget ?? 0)}</dd>
                </div>
                <div className="rounded-lg border p-3">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Plantilla inicial
                  </dt>
                  <dd className="num mt-0.5 font-bold">
                    0 / {rules?.squadSize ?? 0}
                  </dd>
                </div>
              </dl>

              <p className="text-xs leading-relaxed text-muted-foreground">
                Arrancas con la plantilla vacía: construirás tu equipo en el primer draft
                fichando del catálogo FC 27 con este presupuesto. El motor de reglas
                validará cada ficha contra el reglamento de la liga (cupos por posición,
                OVR y sub-21).
              </p>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setCandidate(null)}
                  disabled={saving}
                >
                  Elegir otro
                </Button>
                <Button type="button" className="min-h-11" onClick={confirm} disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Confirmando…
                    </>
                  ) : (
                    "Confirmar equipo"
                  )}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RuleChip({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-bold uppercase tracking-[0.18em] text-white/75">
        {label}
      </span>
      <span className="num display text-base text-white">{value}</span>
      {hint ? <span className="text-xs text-white/75">{hint}</span> : null}
    </div>
  );
}
