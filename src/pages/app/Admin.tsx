import { visibleAdminAreas } from "./admin/navigation";
import { lazy, Suspense } from "react";
import type { AppStateView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import { useQuery } from "@/services/backend/react";
import { useNavigate, useOutletContext, useSearchParams } from "react-router";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Crown, Loader2, ScrollText, ShieldCheck } from "lucide-react";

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
  const phase = phaseIndex(overview.tournament.status);
  const recommendation = phase === null ? null : PHASES[phase];

  function selectTab(tab: string) {
    const next = new URLSearchParams(params);
    next.set("tab", tab);
    setParams(next);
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
          Fase actual · {overview.tournament.statusLabel}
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

      <Suspense fallback={<p role="status">Cargando sección…</p>}>
        {activeTab ? (
          <Tabs
            value={activeTab}
            onValueChange={selectTab}
            className="flex flex-col gap-4"
          >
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
            <TabsList className="hidden h-auto w-full items-stretch gap-3 bg-transparent p-0 md:grid md:grid-cols-2 xl:grid-cols-3">
              {areas.map((area) => (
                <div
                  key={area.label}
                  className="card-soft flex min-w-0 flex-1 flex-col gap-2 p-3"
                >
                  <p className="text-xs font-semibold text-muted-foreground">
                    {area.label}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {area.tabs.map((tab) => (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        className="min-h-10 flex-none border"
                      >
                        {tab.label}
                      </TabsTrigger>
                    ))}
                  </div>
                </div>
              ))}
            </TabsList>

            <TabsContent value="torneo" className="flex flex-col gap-5">
              <TournamentPanel overview={overview} />
              {overview.tournament ? (
                <CompetitionCard tournament={overview.tournament} />
              ) : null}
            </TabsContent>

            <TabsContent value="reglas" className="flex flex-col gap-5">
              <RulesEditor
                rules={overview.rules}
                isAdmin={true}
                universe={overview.tournament?.name ?? "Universo"}
              />
            </TabsContent>

            <TabsContent value="premios" className="flex flex-col gap-5">
              <PrizesPanel overview={overview} />
            </TabsContent>

            <TabsContent value="presidentes" className="flex flex-col gap-5">
              <PresidentsPanel
                overview={overview}
                isPrincipal={state.adminRole === "principal"}
              />
            </TabsContent>

            <TabsContent value="plantillas">
              {can("calendario") && <CompetitionEnrollment />}
              {can("jugadores") && <ClubRosters />}
            </TabsContent>
            <TabsContent value="mercado" className="flex flex-col gap-5">
              <MarketPanel overview={overview} />
            </TabsContent>

            <TabsContent value="draft" className="flex flex-col gap-5">
              <DraftReviews />
              <DraftPanel overview={overview} />
            </TabsContent>

            <TabsContent value="jornadas" className="flex flex-col gap-5">
              <CompetitionReportForm key={overview.tournament.id} />
              <CompetitionPanel overview={overview} />
            </TabsContent>

            <TabsContent value="auditoria" className="flex flex-col gap-5">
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
            </TabsContent>

            <TabsContent value="catalogo" className="flex flex-col gap-5">
              {can("mercado") && <SigningEligibility />}
              {can("jugadores") && <CatalogPanel />}
            </TabsContent>
            <TabsContent value="riesgo" className="flex flex-col gap-5">
              <RiskPanel
                overview={overview}
                isPrincipal={isPrincipal}
                userId={state.user?.id}
              />
            </TabsContent>
          </Tabs>
        ) : (
          <p role="status">
            Tu rol es de solo lectura y no tiene secciones operativas asignadas.
          </p>
        )}
      </Suspense>
    </div>
  );
}
