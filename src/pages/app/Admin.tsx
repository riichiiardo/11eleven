import { draftHeader } from "@/domain/draftEngine";
import { visibleAdminAreas } from "./admin/navigation";
import { lazy, Suspense } from "react";
import type { AppStateView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import { useQuery } from "@/services/backend/react";
import { Link, useNavigate, useOutletContext, useSearchParams } from "react-router";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ArrowRight, CalendarDays, Crown, Database, Gavel, LayoutList, Loader2,
  ScrollText, Settings2, ShieldAlert, ShieldCheck, ShoppingBag, Trophy, UsersRound, Zap,
} from "lucide-react";

const AREA_ICONS = {
  jornadas: CalendarDays,
  mercado: ShoppingBag,
  draft: Zap,
  plantillas: LayoutList,
  torneo: Settings2,
  reglas: Gavel,
  premios: Trophy,
  catalogo: Database,
  presidentes: UsersRound,
  auditoria: ScrollText,
  riesgo: ShieldAlert,
};

// The Rules route and Administration share the same parametrizable editor.

const TournamentPanel = lazy(() =>
  import("./admin/Tournament").then((module) => ({
    default: module.TournamentPanel,
  })),
);
const MarketPanel = lazy(() =>
  import("./admin/Market").then((module) => ({ default: module.MarketPanel })),
);
const DraftPanel = lazy(() =>
  import("./admin/Draft").then((module) => ({ default: module.DraftPanel })),
);
const CompetitionPanel = lazy(() =>
  import("./admin/Competition").then((module) => ({
    default: module.CompetitionPanel,
  })),
);
const PresidentsPanel = lazy(() =>
  import("./admin/Presidents").then((module) => ({
    default: module.PresidentsPanel,
  })),
);
const RiskPanel = lazy(() =>
  import("./admin/Risk").then((module) => ({ default: module.RiskPanel })),
);
const AuditList = lazy(() =>
  import("./admin/Audit").then((module) => ({ default: module.AuditList })),
);

const CompetitionReportForm = lazy(() =>
  import("@/components/eleven/admin/CompetitionReportForm").then((module) => ({
    default: module.CompetitionReportForm,
  })),
);
const RulesEditor = lazy(() =>
  import("./Rules").then((module) => ({ default: module.RulesEditor })),
);
const DraftReviews = lazy(() =>
  import("@/components/eleven/DraftReviews").then((module) => ({
    default: module.DraftReviews,
  })),
);
const PrizesPanel = lazy(() =>
  import("@/components/eleven/admin/PrizesPanel").then((module) => ({
    default: module.PrizesPanel,
  })),
);
const CompetitionEnrollment = lazy(() =>
  import("@/components/eleven/admin/CompetitionEnrollment").then((module) => ({
    default: module.CompetitionEnrollment,
  })),
);
const ClubRosters = lazy(() =>
  import("@/components/eleven/admin/ClubRosters").then((module) => ({
    default: module.ClubRosters,
  })),
);
const SigningEligibility = lazy(() =>
  import("@/components/eleven/admin/SigningEligibility").then((module) => ({
    default: module.SigningEligibility,
  })),
);
const CatalogPanel = lazy(() =>
  import("@/components/eleven/admin/CatalogPanel").then((module) => ({
    default: module.CatalogPanel,
  })),
);
const CompetitionCard = lazy(() =>
  import("@/components/eleven/admin/LeagueControls").then((module) => ({
    default: module.CompetitionCard,
  })),
);

const ChatModerationQueue = lazy(() =>
  import("@/components/eleven/admin/ChatModerationQueue").then((module) => ({
    default: module.ChatModerationQueue,
  })),
);

const PHASES = [
  { label: "Configuración", tab: "torneo", action: "Configurar torneo" },
  {
    label: "Inscripción",
    tab: "presidentes",
    action: "Gestionar inscripciones",
  },
  { label: "Draft", tab: "draft", action: "Gestionar draft" },
  { label: "Competición", tab: "jornadas", action: "Registrar actas" },
  { label: "Cierre", tab: "jornadas", action: "Revisar jornada" },
];

function phaseIndex(status: string) {
  if (status === "configuracion") return 0;
  if (status === "inscripciones" || status === "seleccion_clubes") return 1;
  if (
    status === "pre_draft" ||
    status === "negociaciones" ||
    status === "draft_abierto" ||
    status === "draft_en_curso"
  )
    return 2;
  if (
    status === "draft_cerrado" ||
    status === "plantillas_bloqueadas" ||
    status === "competicion"
  )
    return 3;
  return status === "cierre_jornada" ? 4 : null;
}

export default function Admin() {
  const state = useOutletContext<AppStateView>();
  const navigate = useNavigate();
  const overview = useQuery(
    api.tournament.adminOverview,
    state.isAdmin ? undefined : "skip",
  );
  const [params, setParams] = useSearchParams();

  if (!state.isAdmin) {
    return (
      <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center gap-3 text-center">
        <ShieldCheck
          aria-hidden="true"
          className="size-8 text-muted-foreground"
        />
        <h1 className="display text-xl">Solo para Administradores</h1>
        <p className="text-sm text-muted-foreground">
          Administrar el torneo es un rol, no una cuenta distinta. Si necesitas
          acceso, pide al Administrador principal que asigne tu correo con los
          permisos correspondientes.
        </p>
        <Button onClick={() => navigate("/dashboard")} className="min-h-11">
          Volver al inicio
        </Button>
      </div>
    );
  }

  if (overview === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
        <span className="sr-only">Cargando administración</span>
      </div>
    );
  }

  if (overview === null || !overview.tournament || !overview.rules) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        No se pudo cargar la información administrativa del torneo.
      </p>
    );
  }

  const isPrincipal = state.adminRole === "principal";
  const permissions =
    overview.admins.find((admin) => admin.userId === state.user?.id)
      ?.permissions ?? [];
  const can = (permission: string) =>
    isPrincipal || permissions.includes(permission);
  const areas = visibleAdminAreas(isPrincipal, permissions);
  const tabs = areas.flatMap((area) => area.tabs);
  const selected = params.get("tab");
  const activeTab =
    tabs.find((tab) => tab.id === selected)?.id ??
    (can("configuracion") ? "torneo" : tabs[0]?.id);
  const activeArea = areas.find((area) => area.tabs.some((tab) => tab.id === activeTab));
  const activeLabel = tabs.find((tab) => tab.id === activeTab)?.label;
  const draftMeta = draftHeader(overview.tournament.status, overview.draft.status);
  const phase = phaseIndex(draftMeta && overview.draft.status === "cerrado" ? "draft_cerrado" : overview.tournament.status);
  const recommendation = phase === null ? null : PHASES[phase];

  function paramsForTab(tab: string) {
    const next = new URLSearchParams(params);
    next.set("tab", tab);
    return next;
  }

  function selectTab(tab: string) {
    setParams(paramsForTab(tab));
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h1 className="display text-2xl">Administración del torneo</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Control de reglas, presidentes y trazabilidad. Cada cambio que hagas
          aquí se aplica de inmediato al motor de reglas y queda registrado con
          tu nombre en la auditoría.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="border-gold/40 bg-gold/15 text-amber-800 dark:text-amber-300"
          >
            <Crown className="size-3" aria-hidden="true" />
            {state.adminRole === "principal"
              ? "Administrador principal"
              : "Co-Administrador"}
          </Badge>
          <Badge variant="outline">
            {overview.tournament.name} · {overview.tournament.season}
          </Badge>
        </div>
      </header>

      <section className="card-soft space-y-3 p-4">
        <p className="font-semibold">
          Fase actual · {draftMeta?.label ?? overview.tournament.statusLabel}
        </p>
        <ol
          aria-label="Fases de la temporada"
          className="flex flex-wrap gap-2 text-sm"
        >
          {PHASES.map(({ label }, index) => (
            <li
              key={label}
              aria-current={index === phase ? "step" : undefined}
              className={
                index === phase
                  ? "rounded-md bg-primary px-2.5 py-1 font-semibold text-primary-foreground"
                  : "rounded-md border px-2.5 py-1 text-muted-foreground"
              }
            >
              {label}
            </li>
          ))}
        </ol>
        {recommendation &&
          tabs.some((tab) => tab.id === recommendation.tab) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => selectTab(recommendation.tab)}
            >
              {recommendation.action}
            </Button>
          )}
      </section>

      {activeTab ? (
        <div className="flex flex-col gap-4">
          <label className="grid gap-1 text-sm font-semibold md:hidden">
            Sección administrativa
            <select
              value={activeTab}
              onChange={(event) => selectTab(event.target.value)}
              className="min-h-11 rounded-md border bg-card px-3"
            >
              {areas.map((area) => (
                <optgroup key={area.label} label={area.label}>
                  {area.tabs.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <nav
            aria-label="Secciones administrativas"
            className="hidden h-auto w-full items-start justify-start gap-3 bg-transparent p-0 md:grid md:grid-cols-2 xl:grid-cols-3"
          >
            {areas.map((area) => (
              <div
                key={area.label}
                role="group"
                aria-label={area.label}
                className="rounded-xl border bg-card p-3"
              >
                <h2 className="mb-2 px-1 text-sm font-semibold text-foreground">
                  {area.label}
                </h2>
                <div className="grid gap-1.5">
                  {area.tabs.map((tab) => {
                    const Icon = AREA_ICONS[tab.id as keyof typeof AREA_ICONS];
                    return (
                      <Link
                        key={tab.id}
                        to={{ search: `?${paramsForTab(tab.id)}` }}
                        aria-current={activeTab === tab.id ? "page" : undefined}
                        className={cn(
                          "flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          activeTab === tab.id
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-accent",
                        )}
                      >
                        <Icon aria-hidden="true" className="size-4 shrink-0" />
                        <span className="min-w-0 flex-1">{tab.label}</span>
                        <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="border-b pb-3">
            <p className="text-sm font-medium text-muted-foreground">{activeArea?.label}</p>
            <h2 className="display text-xl">{activeLabel}</h2>
          </div>
          <Suspense fallback={<p role="status">Cargando sección…</p>}>
            {activeTab === "torneo" && (
              <div className="flex flex-col gap-5">
                <TournamentPanel overview={overview} />
                {overview.tournament ? (
                  <CompetitionCard tournament={overview.tournament} />
                ) : null}
              </div>
            )}

            {activeTab === "reglas" && (
              <div className="flex flex-col gap-5">
                <RulesEditor
                  rules={overview.rules}
                  isAdmin={true}
                  universe={overview.tournament?.name ?? "Universo"}
                />
              </div>
            )}

            {activeTab === "premios" && (
              <div className="flex flex-col gap-5">
                <PrizesPanel overview={overview} />
              </div>
            )}

            {activeTab === "presidentes" && (
              <div className="flex flex-col gap-5">
                <PresidentsPanel
                  overview={overview}
                  isPrincipal={state.adminRole === "principal"}
                />
              </div>
            )}

            {activeTab === "plantillas" && (
              <div>
                {can("calendario") && <CompetitionEnrollment clubs={overview.clubs} canRemoveClub={can("configuracion")} />}
                {can("jugadores") && <ClubRosters clubs={overview.clubs} canRemoveClub={can("configuracion")} />}
              </div>
            )}
            {activeTab === "mercado" && (
              <div className="flex flex-col gap-5">
                <MarketPanel overview={overview} isPrincipal={isPrincipal} />
              </div>
            )}

            {activeTab === "draft" && (
              <div className="flex flex-col gap-5">
                <Link to="/dashboard/draft" className="text-sm font-semibold underline">Consultar sala e historial</Link>
                <DraftPanel overview={overview} isPrincipal={isPrincipal} />
                <DraftReviews presidentId={state.president?.id ?? null} />
              </div>
            )}

            {activeTab === "jornadas" && (
              <div className="flex flex-col gap-5">
                <CompetitionReportForm key={overview.tournament.id} />
                <CompetitionPanel overview={overview} />
              </div>
            )}

            {activeTab === "auditoria" && (
              <div className="flex flex-col gap-5">
                <ChatModerationQueue
                  key={overview.tournament.id}
                  tournamentId={overview.tournament.id}
                />
                <SectionCard
                  title="Registro de auditoría"
                  icon={ScrollText}
                  bodyClassName="p-0"
                >
                  <AuditList entries={overview.activity} />
                </SectionCard>
              </div>
            )}

            {activeTab === "catalogo" && (
              <div className="flex flex-col gap-5">
                {can("mercado") && <SigningEligibility />}
                {can("jugadores") && <CatalogPanel />}
              </div>
            )}
            {activeTab === "riesgo" && (
              <div className="flex flex-col gap-5">
                <RiskPanel
                  overview={overview}
                  isPrincipal={isPrincipal}
                  userId={state.user?.id}
                />
              </div>
            )}
          </Suspense>
        </div>
      ) : (
        <p role="status">
          Tu rol es de solo lectura y no tiene secciones operativas asignadas.
        </p>
      )}
    </div>
  );
}
