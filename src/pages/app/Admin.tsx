import { CompetitionReportForm } from "@/components/eleven/admin/CompetitionReportForm";
import { useVerifiedSeason } from "./use-dashboard-state";
import { UniverseSettings } from "@/components/eleven/admin/UniverseSettings";
import { DraftReservedPlayers } from "@/components/eleven/admin/DraftReservedPlayers";
import { PresidentAccountDialog } from "@/components/eleven/admin/PresidentAccountDialog";
import { useState } from "react";
import type { AdminOverviewView, AppStateView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import {
  TOURNAMENT_STATUSES,
  TOURNAMENT_STATUS_META,
  formatMoney,
} from "@/domain/rulesEngine";
import { errorMessage, relativeTime } from "@/lib/errors";
import { RulesEditor } from "./Rules";
import { useNow } from "@/hooks/use-tournament";
import { useMutation, useQuery } from "@/services/backend/react";
import { toast } from "sonner";
import { useNavigate, useOutletContext } from "react-router";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Countdown } from "@/components/eleven/SectionCard";
import { Crest } from "@/components/eleven/Crest";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  Crown,
  Database,
  Gauge,
  Handshake,
  Hourglass,
  Loader2,
  PauseCircle,
  PlayCircle,
  ScrollText,
  ShieldCheck,
  SkipForward,
  StopCircle,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { useMarketActions } from "@/hooks/use-market-actions";
import { useDraftActions } from "@/hooks/use-draft-actions";
import { DraftReviews } from "@/components/eleven/DraftReviews";
import { useCompetitionActions } from "@/hooks/use-competition-actions";
import { OfferCard } from "@/components/eleven/OfferCard";
import { OfferStatusPill } from "@/components/eleven/OfferBits";
import { TurnStrip, DraftStatusPill } from "@/components/eleven/DraftBits";
import { MatchCard, StandingsTable } from "@/components/eleven/MatchBits";
import { Award, RefreshCw, Swords, Trophy } from "lucide-react";
import { FieldLabel, Tip } from "@/components/eleven/admin/AdminBits";
import { PrizesPanel } from "@/components/eleven/admin/PrizesPanel";
import { CompetitionEnrollment } from "@/components/eleven/admin/CompetitionEnrollment";
import { ClubRosters } from "@/components/eleven/admin/ClubRosters";
import { SigningEligibility } from "@/components/eleven/admin/SigningEligibility";
import { CatalogPanel } from "@/components/eleven/admin/CatalogPanel";
import {
  ChangeClubDialog,
  GrantBudgetDialog,
  InviteCard,
  RemovePresidentDialog,
} from "@/components/eleven/admin/PresidentTools";
import { ResultReportButton } from "@/components/eleven/admin/ResultReportDialog";
import {
  CompetitionCard,
  ResetLeagueCard,
} from "@/components/eleven/admin/LeagueControls";

const PERMISSION_LABELS: Record<string, string> = {
  configuracion: "Configuración",
  presidentes: "Presidentes",
  jugadores: "Jugadores",
  mercado: "Mercado",
  draft: "Draft",
  calendario: "Calendario",
  auditoria: "Auditoría",
};

// The Rules route and Administration share the same parametrizable editor.

export default function Admin() {
  const state = useOutletContext<AppStateView>();
  const navigate = useNavigate();
  const overview = useQuery(api.tournament.adminOverview);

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
            className="border-gold/40 bg-gold/15 text-amber-700 dark:text-amber-300"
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

      <Tabs defaultValue="torneo" className="flex flex-col gap-4">
        <TabsList className="self-start">
          <TabsTrigger value="torneo" className="min-h-10">
            <Gauge className="size-4" aria-hidden="true" />
            Torneo
          </TabsTrigger>
          <TabsTrigger value="reglas" className="min-h-10">
            <ScrollText className="size-4" aria-hidden="true" />
            Reglas
          </TabsTrigger>
          <TabsTrigger value="premios" className="min-h-10">
            <Award className="size-4" aria-hidden="true" />
            Premios
          </TabsTrigger>
          <TabsTrigger value="presidentes" className="min-h-10">
            <Users className="size-4" aria-hidden="true" />
            Presidentes
          </TabsTrigger>
          <TabsTrigger value="plantillas" className="min-h-10">
            <Users className="size-4" />
            Plantillas
          </TabsTrigger>
          <TabsTrigger value="mercado" className="min-h-10">
            <Handshake className="size-4" aria-hidden="true" />
            Mercado
          </TabsTrigger>
          <TabsTrigger value="draft" className="min-h-10">
            <Zap className="size-4" aria-hidden="true" />
            Draft
          </TabsTrigger>
          <TabsTrigger value="jornadas" className="min-h-10">
            <Swords className="size-4" aria-hidden="true" />
            Jornadas
          </TabsTrigger>
          <TabsTrigger value="auditoria" className="min-h-10">
            <ScrollText className="size-4" aria-hidden="true" />
            Auditoría
          </TabsTrigger>
          <TabsTrigger value="catalogo" className="min-h-10">
            <Database className="size-4" aria-hidden="true" />
            Catálogo
          </TabsTrigger>
        </TabsList>

        <TabsContent value="torneo" className="flex flex-col gap-5">
          <TournamentPanel overview={overview} />
          {overview.tournament ? (
            <CompetitionCard tournament={overview.tournament} />
          ) : null}
          <ResetLeagueCard overview={overview} />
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
          <CompetitionEnrollment />
          <ClubRosters />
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

        <TabsContent value="auditoria">
          <SectionCard
            title="Registro de auditoría"
            icon={ScrollText}
            bodyClassName="p-0"
          >
            <AuditList entries={overview.activity} />
          </SectionCard>
        </TabsContent>

        <TabsContent value="catalogo" className="flex flex-col gap-5">
          <SigningEligibility />
          <CatalogPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function TournamentPanel({ overview }: { overview: AdminOverviewView }) {
  const setStatus = useMutation(api.tournament.setTournamentStatus);
  const [busy, setBusy] = useState(false);
  const tournament = overview.tournament!;

  const update = async (status: string, marketOpen?: boolean) => {
    setBusy(true);
    try {
      await setStatus({
        status: status as (typeof TOURNAMENT_STATUSES)[number],
        marketOpen,
      });
      toast.success("Estado del torneo actualizado", {
        description: `Ahora el torneo está en fase «${TOURNAMENT_STATUS_META[status as (typeof TOURNAMENT_STATUSES)[number]].label}».`,
      });
    } catch (cause) {
      toast.error("No se pudo cambiar el estado", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Clubes del torneo"
          value={`${overview.clubs.length}`}
          hint={`${overview.totals.freeClubs} sin presidente`}
        />
        <MetricCard
          label="Plantillas registradas"
          value={`${overview.totals.squads}`}
          hint={`${overview.totals.players} jugadores asignados`}
        />
        <MetricCard
          label="Presupuesto asignado"
          value={formatMoney(overview.totals.committedBudget)}
          hint={`${overview.presidents.length} presidentes`}
        />
        <MetricCard
          label="Jornada actual"
          value={`${tournament.currentMatchday} / ${tournament.totalMatchdays}`}
          hint={tournament.statusLabel}
        />
      </div>

      <UniverseSettings key={tournament.name} name={tournament.name} />

      <SectionCard title="Máquina de estados del torneo" icon={Gauge}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="tournamentStatus">Fase actual</Label>
            <Select
              value={tournament.status}
              disabled={busy}
              onValueChange={(value) => update(value)}
            >
              <SelectTrigger id="tournamentStatus" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TOURNAMENT_STATUSES.map((status) => (
                  <SelectItem key={status} value={status} className="min-h-11">
                    {TOURNAMENT_STATUS_META[status].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {TOURNAMENT_STATUS_META[tournament.status].hint}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <Switch
              id="marketOpen"
              checked={tournament.marketOpen}
              disabled={busy}
              onCheckedChange={(checked) => update(tournament.status, checked)}
            />
            <Label htmlFor="marketOpen" className="text-sm">
              Ventana de mercado {tournament.marketOpen ? "abierta" : "cerrada"}
            </Label>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Clubes y presidencias"
        icon={Users}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto scroll-thin">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Club</TableHead>
                <TableHead>Universo</TableHead>
                <TableHead className="text-center">Plantilla base</TableHead>
                <TableHead className="text-center">OVR medio</TableHead>
                <TableHead>Presidente</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.clubs.map((club) => (
                <TableRow key={club.id}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Crest
                        name={club.name}
                        shortName={club.shortName}
                        colors={[club.colorPrimary, club.colorSecondary]}
                        crestUrl={club.crestUrl}
                        size="sm"
                      />
                      <span className="text-sm font-semibold">{club.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {tournament.name}
                  </TableCell>
                  <TableCell className="num text-center">
                    {club.rosterSize}
                  </TableCell>
                  <TableCell className="num text-center">
                    {club.averageOvr}
                  </TableCell>
                  <TableCell>
                    {club.presidentNickname ? (
                      <span className="text-sm font-semibold">
                        {club.presidentNickname}
                      </span>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-muted-foreground"
                      >
                        Disponible
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
    </>
  );
}

/**
 * "Modo árbitro" (prompt §40): Administración opens the draft moment and every
 * reserved agreement is validated one last time against the live state before
 * it is applied. Failures keep their human explanation in the audit log.
 */
function MarketPanel({ overview }: { overview: AdminOverviewView }) {
  const { executeReserved, busyKey } = useMarketActions();
  const { market } = overview;
  const busy = busyKey === "ejecutar";

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Ventana de mercado"
          value={market.open ? "Abierta" : "Cerrada"}
          hint={
            market.open
              ? "Las operaciones se ejecutan al aceptarse"
              : "Los acuerdos se reservan hasta que la abras"
          }
        />
        <MetricCard
          label="Operaciones abiertas"
          value={`${market.pending}`}
          hint="Ofertas esperando respuesta"
        />
        <MetricCard
          label="Acuerdos reservados"
          value={`${market.reserved.length}`}
          hint="Listos para validación final"
        />
        <MetricCard
          label="Ejecutadas recientemente"
          value={`${market.recent.filter((offer) => offer.status === "ejecutada").length}`}
          hint={`${market.recent.length} en el historial completo`}
        />
      </div>

      <SectionCard title="Centro de control del mercado" icon={Handshake}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            Al ejecutar, cada acuerdo vuelve a comprobarse contra el estado
            actual de ambas plantillas, los cupos por posición, el límite de 200
            M€ entre presidentes y los presupuestos. Si algo cambió desde el
            acuerdo, la operación queda invalidada con el motivo registrado y
            los jugadores vuelven a estar disponibles.
          </p>
          <Button
            type="button"
            className="min-h-11 shrink-0"
            disabled={busy || market.reserved.length === 0}
            onClick={() => executeReserved()}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <PlayCircle className="size-4" aria-hidden="true" />
            )}
            Validar y ejecutar reservadas
          </Button>
        </div>
      </SectionCard>

      <SectionCard
        title="Acuerdos reservados"
        icon={ScrollText}
        bodyClassName={market.reserved.length === 0 ? undefined : "p-4"}
      >
        {market.reserved.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay acuerdos reservados. Cuando dos Presidentes lleguen a un
            acuerdo aparecerá aquí con su validación final antes de aplicarse.
          </p>
        ) : (
          <ul className="grid gap-4 xl:grid-cols-2">
            {market.reserved.map((offer) => (
              <li key={offer.id} className="flex flex-col gap-2">
                <OfferCard offer={offer} />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => executeReserved(offer.id)}
                >
                  <PlayCircle className="size-4" aria-hidden="true" />
                  Validar y ejecutar esta operación
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard
        title="Últimas operaciones del torneo"
        icon={Users}
        bodyClassName="p-0"
      >
        {market.recent.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Todavía no se ha registrado ninguna operación en el torneo.
          </p>
        ) : (
          <ul className="divide-y">
            {market.recent.slice(0, 10).map((offer) => (
              <li
                key={offer.id}
                className="flex flex-wrap items-center gap-2 p-3"
              >
                <OfferStatusPill status={offer.status} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {offer.bidderClubName} →{" "}
                  {offer.sellerClubName ?? "Agente libre"}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {offer.requested.map((player) => player.name).join(", ") ||
                    "—"}
                </span>
                <span className="num text-xs font-bold">
                  {formatMoney(offer.cash)}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {relativeTime(offer.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

/**
 * Draft tab — the "modo árbitro" control centre (prompt §40). Prepare the
 * order, open the window (which executes reserved agreements), pause/resume
 * the clock, skip a stuck turn and close the draft.
 */
function shuffleDraftOrder<T>(order: T[]) {
  for (let index = order.length - 1; index > 0; index--) {
    const drawn = Math.floor(Math.random() * (index + 1));
    [order[index], order[drawn]] = [order[drawn], order[index]];
  }
  return order;
}

export function DraftPanel({ overview }: { overview: AdminOverviewView }) {
  const { prepare, open, pause, resume, skipTurn, close, busyKey } =
    useDraftActions();
  const { draft } = overview;
  const busy = busyKey !== null;
  const [form, setForm] = useState({
    totalRounds: 4,
    pickSeconds: 300,
    snake: true,
    orderMode: "manual" as "inscripcion" | "sorteo" | "manual",
  });

  const [positions, setPositions] = useState<Record<string, number>>({});
  const [orderError, setOrderError] = useState("");
  const eligible = overview.clubs.map(club => {
    const president = overview.presidents.find(member => member.clubId === club.id);
    return { id: president?.id ?? club.id, clubName: club.name, nickname: president?.nickname ?? "Bot", joinedAt: president?.joinedAt ?? Number.MAX_SAFE_INTEGER };
  });
  const positionOf = (id: string, index: number) => positions[id] ?? index + 1;
  const status = draft.status;
  const canPrepare = status === null || status === "borrador";
  const canOpen = status === "borrador";
  const canPause = status === "en_curso";
  const canResume = status === "pausado";
  const canSkip = status === "en_curso" || status === "pausado";
  const canClose = status === "en_curso" || status === "pausado";

  return (
    <>
      <DraftReservedPlayers enabled={status === "en_curso" || status === "pausado"} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Estado del draft"
          value={draft.statusLabel ?? "Sin preparar"}
          hint={
            draft.statusHint ?? "Todavía no se ha preparado un orden de turnos"
          }
        />
        <MetricCard
          label="Turno actual"
          value={draft.currentNickname ?? "—"}
          hint={
            draft.currentClubName
              ? `Preside ${draft.currentClubName}`
              : "Nadie tiene el turno"
          }
        />
        <MetricCard
          label="Adquisiciones"
          value={`${draft.totalPicks}`}
          hint={`Ronda ${draft.round} de ${draft.totalRounds} · orden de ${draft.orderSize}`}
        />
        <MetricCard
          label="Acuerdos reservados"
          value={`${draft.reservedPending}`}
          hint={
            draft.reservedPending > 0
              ? "Se validarán al abrir el draft"
              : "Nada pendiente de ejecución"
          }
        />
      </div>

      <SectionCard title="Control del draft" icon={Zap}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <DraftStatusPill status={draft.status} />
          </div>
          <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
            Abrir el draft cierra la ventana de mercado y ejecuta los acuerdos
            reservados con validación final. Cada turno tiene reloj; pausar lo
            detiene para todos. Cerrar el draft fija las plantillas y devuelve
            el torneo a la fase previa a la competición.
          </p>

          <div className="flex flex-wrap gap-2">
            {canOpen ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={busy}
                onClick={() => open()}
              >
                <PlayCircle className="size-4" aria-hidden="true" />
                Abrir draft
              </Button>
            ) : null}
            {canPause ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => pause()}
              >
                <PauseCircle className="size-4" aria-hidden="true" />
                Pausar
              </Button>
            ) : null}
            {canResume ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={busy}
                onClick={() => resume()}
              >
                <PlayCircle className="size-4" aria-hidden="true" />
                Reanudar
              </Button>
            ) : null}
            {canSkip ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => skipTurn()}
              >
                <SkipForward className="size-4" aria-hidden="true" />
                Saltar turno
              </Button>
            ) : null}
            {canClose ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                disabled={busy}
                onClick={() => close()}
              >
                <StopCircle className="size-4" aria-hidden="true" />
                Cerrar draft
              </Button>
            ) : null}
          </div>

          {draft.currentDeadline !== null && draft.status === "en_curso" ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Hourglass className="size-3.5" aria-hidden="true" />
              Turno de {draft.currentNickname}: cierra en{" "}
              <Countdown target={draft.currentDeadline} label="" compact />
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard title="Orden de turnos" icon={Users}>
        <TurnStrip order={draft.turnOrder} />
        {draft.unsignedPresidents.length > 0 ? (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.06] p-3 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            {draft.unsignedPresidents.length} Presidente(s) se unieron después
            de preparar el orden: {draft.unsignedPresidents.join(", ")}. Vuelve
            a preparar el draft para incluirlos.
          </p>
        ) : null}
      </SectionCard>

      {canPrepare ? (
        <SectionCard title="Preparar draft" icon={Zap}>
          <p className="mb-4 text-xs text-muted-foreground">
            Configura rondas, reloj por turno y el orden antes de abrir. Puedes
            volver a preparar el draft mientras siga cerrado.
          </p>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (form.orderMode !== "manual") {
                const ordered = [...eligible].sort((a,b)=>a.joinedAt-b.joinedAt);
                const draftOrder = form.orderMode === "sorteo" ? shuffleDraftOrder(ordered) : ordered;
                void prepare({ ...form, presidentOrder: draftOrder.map(p => p.id) });
                return;
              }
              const ranked = eligible.map((p,index)=>({id:p.id,position:positionOf(p.id,index)}));
              if (!ranked.length || new Set(ranked.map(p=>p.position)).size!==ranked.length || ranked.some(p=>!Number.isInteger(p.position)||p.position<1||p.position>ranked.length)) {
                setOrderError("Usa una posición única de 1 a "+ranked.length+" para cada equipo."); return;
              }
              setOrderError("");
              void prepare({...form,presidentOrder:ranked.sort((a,b)=>a.position-b.position).map(p=>p.id)});
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draftRounds" className="text-xs">
                Rondas
              </Label>
              <Input
                id="draftRounds"
                type="number"
                min={1}
                max={30}
                className="h-11"
                value={form.totalRounds}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    totalRounds: Math.max(1, Number(event.target.value) || 1),
                  }))
                }
              />
              <p className="text-[11px] text-muted-foreground">
                Con {draft.orderSize} Presidente(s) serán{" "}
                {draft.orderSize * form.totalRounds} turnos en total.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draftSeconds" className="text-xs">
                Segundos por turno
              </Label>
              <Input
                id="draftSeconds"
                type="number"
                min={30}
                step={30}
                className="h-11"
                value={form.pickSeconds}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    pickSeconds: Math.max(30, Number(event.target.value) || 30),
                  }))
                }
              />
              <p className="text-[11px] text-muted-foreground">
                Si el reloj llega a cero, Administración puede saltar el turno.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <Label htmlFor="draftSnake" className="text-xs font-semibold">
                  Orden serpiente
                </Label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Las rondas pares invierten el orden, como en un draft real.
                </p>
              </div>
              <Switch
                id="draftSnake"
                checked={form.snake}
                onCheckedChange={(checked) =>
                  setForm((prev) => ({ ...prev, snake: checked }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draftOrder" className="text-xs">
                Orden de turnos
              </Label>
              <Select
                value={form.orderMode}
                onValueChange={(value) =>
                  setForm((prev) => ({
                    ...prev,
                    orderMode: value as "inscripcion" | "sorteo" | "manual",
                  }))
                }
              >
                <SelectTrigger id="draftOrder" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Orden numérico</SelectItem>
                  <SelectItem value="inscripcion">
                    Por orden de inscripción
                  </SelectItem>
                  <SelectItem value="sorteo">Sorteo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.orderMode==="manual" && <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
              {eligible.map((p,index)=><label key={p.id} className="flex items-center justify-between gap-2 rounded border p-2">
                <span>{p.nickname} · {p.clubName}</span>
                <Input className="w-20" type="number" min={1} max={eligible.length} value={positionOf(p.id,index)} onChange={e=>setPositions({...positions,[p.id]:Number(e.target.value)})}/>
              </label>)}
            </div>}
            {orderError && <p role="alert" className="sm:col-span-2">{orderError}</p>}
            <div className="sm:col-span-2">
              <Button type="submit" className="min-h-11" disabled={busy}>
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="size-4" aria-hidden="true" />
                )}
                {status === "borrador" ? "Repreparar draft" : "Preparar draft"}
              </Button>
            </div>
          </form>
        </SectionCard>
      ) : null}

      <SectionCard
        title="Historial de adquisiciones"
        icon={ScrollText}
        bodyClassName={draft.picks.length === 0 ? undefined : "p-0"}
      >
        {draft.picks.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Cada adquisición del draft quedará registrada aquí con su
            Presidente, su precio y su ronda.
          </p>
        ) : (
          <ul className="divide-y">
            {draft.picks
              .slice()
              .reverse()
              .slice(0, 20)
              .map((pickRow) => (
                <li
                  key={pickRow.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                >
                  <span className="num flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold">
                    {pickRow.pickNumber}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {pickRow.playerName}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {pickRow.position}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      Ronda {pickRow.round} · {pickRow.nickname} (
                      {pickRow.clubName})
                      {pickRow.mode === "reserva" ? " · acuerdo reservado" : ""}
                    </p>
                  </div>
                  <span className="num text-sm font-bold">
                    {formatMoney(pickRow.price)}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="card-soft p-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="num display mt-1 text-xl">{value}</p>
      {hint ? (
        <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/**
 * Competition control: the "modo árbitro" for the calendar. The admin sees
 * the current matchday, its fixtures and closes it — the engine resolves
 * every match from the saved lineups and advances the tournament.
 */
function CompetitionPanel({ overview }: { overview: AdminOverviewView }) {
  const { sync, closeMatchday, busy } = useCompetitionActions();
  const competition = overview.competition;
  const current = competition.matchdays.find(
    (group) => group.status === "en_curso",
  );
  const leader = competition.leader;
  const verifiedSeason = useVerifiedSeason();
  const [reportMatchday, setReportMatchday] = useState(
    String(competition.currentMatchday),
  );
  const reportGroup =
    competition.matchdays.find(
      (group) => String(group.matchday) === reportMatchday,
    ) ?? current;

  return (
    <>
      {verifiedSeason ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Competición" value={verifiedSeason.name} hint={verifiedSeason.season} />
          <MetricCard label="Última jornada verificada" value={String(verifiedSeason.round ?? "—")} />
          <MetricCard label="Partidos verificados" value={String(verifiedSeason.matches)} />
          <MetricCard label="Líder" value={verifiedSeason.leader?.team ?? "—"}
            hint={verifiedSeason.leader ? `${verifiedSeason.leader.points} pts` : undefined} />
        </div>
      ) : (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Jornada en curso"
          value={
            competition.available ? `J${competition.currentMatchday}` : "—"
          }
          hint={
            competition.available
              ? `${competition.calendarMatchdays} jornadas en el calendario`
              : "Calendario sin generar"
          }
        />
        <MetricCard
          label="Partidos jugados"
          value={`${competition.playedCount}/${competition.totalCount}`}
          hint={`${competition.playedCount} resueltos de ${competition.totalCount} programados`}
        />
        <MetricCard
          label="Líder"
          value={leader ? leader.clubShortName : "—"}
          hint={
            leader
              ? `${leader.points} pts · ${leader.won}V ${leader.drawn}E ${leader.lost}D`
              : "Sin partidos jugados todavía"
          }
        />
        <MetricCard
          label="Temporada"
          value={`${competition.currentMatchday}/${competition.totalMatchdays}`}
          hint={`${overview.tournament?.season ?? "—"} · cierre de jornada manual`}
        />
      </div>
      )}

      {verifiedSeason && !competition.available ? null : (
        <div className="flex flex-col gap-5">
      <SectionCard
        title={`Cerrar jornada ${competition.currentMatchday}`}
        icon={Swords}
        accent="gold"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Al cerrar la jornada, cada partido se resuelve con los 11 titulares
            guardados en la Formación de cada club (snapshot auditable: los
            fichajes posteriores no reescriben resultados). La tabla se
            recalcula y la siguiente jornada pasa a estar en curso.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void sync()}
              disabled={busy}
              className="min-h-10"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Sincronizar calendario
            </Button>
            <Button
              onClick={() => void closeMatchday(competition.currentMatchday)}
              disabled={busy || !competition.available}
              className="min-h-10"
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Swords className="size-4" aria-hidden="true" />
              )}
              Cerrar jornada {competition.currentMatchday}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {current
              ? `${current.playedCount}/${current.fixtures.length} partido(s) ya resueltos en esta jornada; el resto se resuelve al cerrar.`
              : "No hay jornada en curso: cierra una para activar la siguiente."}
          </p>
        </div>
      </SectionCard>

      <SectionCard
        title="Resultados detallados (modo árbitro)"
        icon={ScrollText}
        bodyClassName="flex flex-col gap-3"
      >
        <p className="max-w-3xl text-sm text-muted-foreground">
          Indica el resultado de cada partido a mano: marcador, goles por
          jugador, tarjetas amarillas y rojas por jugador, y los lesionados con
          el número de jornadas que estarán de baja. La tabla del torneo se
          actualiza al instante y todo queda en la auditoría.
        </p>

        <div className="flex flex-col gap-1.5 sm:max-w-xs">
          <Label htmlFor="reportMatchday" className="text-xs">
            Jornada a registrar
          </Label>
          <Select value={reportMatchday} onValueChange={setReportMatchday}>
            <SelectTrigger id="reportMatchday" className="min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {competition.matchdays.map((group) => (
                <SelectItem
                  key={group.matchday}
                  value={String(group.matchday)}
                  className="min-h-10"
                >
                  Jornada {group.matchday}
                  <span className="text-muted-foreground">
                    {" "}
                    · {group.playedCount}/{group.fixtures.length} jugados ·{" "}
                    {group.statusLabel}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {reportGroup && reportGroup.fixtures.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {reportGroup.fixtures.map((fixture) => (
              <li
                key={fixture.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  <span className="truncate font-semibold">
                    {fixture.home.name}
                  </span>
                  {fixture.homeGoals !== null && fixture.awayGoals !== null ? (
                    <span className="num shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-bold">
                      {fixture.homeGoals} – {fixture.awayGoals}
                    </span>
                  ) : (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      vs
                    </span>
                  )}
                  <span className="truncate font-semibold">
                    {fixture.away.name}
                  </span>
                  {fixture.status === "jugado" ? (
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      Jugado
                    </span>
                  ) : null}
                </div>
                <ResultReportButton fixture={fixture} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Esta jornada todavía no tiene partidos: genera el calendario desde
            «Sincronizar calendario».
          </p>
        )}
      </SectionCard>

      <SectionCard title="Partido destacado de la jornada" icon={Swords}>
        {current && current.fixtures.length > 0 ? (
          <div className="flex flex-col gap-2">
            {current.fixtures.map((fixture) => (
              <MatchCard key={fixture.id} fixture={fixture} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Sin partidos programados en la jornada en curso.
          </p>
        )}
      </SectionCard>

      <SectionCard title="Tabla del torneo" icon={Trophy}>
        {competition.available ? (
          <StandingsTable rows={competition.standings} />
        ) : (
          <p className="text-sm text-muted-foreground">
            La tabla aparece en cuanto exista el calendario.
          </p>
        )}
      </SectionCard>
        </div>
      )}
    </>
  );
}

function PresidentsPanel({
  overview,
  isPrincipal,
}: {
  overview: AdminOverviewView;
  isPrincipal: boolean;
}) {
  const grantAdmin = useMutation(api.tournament.grantAdmin);
  const revokeAdmin = useMutation(api.tournament.revokeAdmin);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"principal" | "coAdmin">("coAdmin");
  const [permissions, setPermissions] = useState<string[]>([
    "mercado",
    "jugadores",
  ]);
  const [busy, setBusy] = useState(false);
  const now = useNow(60000);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await grantAdmin({ email, role, permissions });
      toast.success("Rol administrativo asignado", {
        description: role === "principal" ? `${email} tiene acceso administrativo completo.` : `${email} ahora tiene ${result.granted} permiso(s) en el torneo.`,
      });
      setEmail("");
    } catch (cause) {
      toast.error("No se pudo asignar el rol", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {overview.tournament ? (
        <InviteCard />
      ) : null}

      {isPrincipal && overview.tournament ? (
        <div className="flex flex-wrap items-center gap-3">
          <PresidentAccountDialog tournamentId={overview.tournament.id} />
          <p className="text-xs text-muted-foreground">
            Solo el administrador principal puede crear cuentas o cambiar su
            acceso.
          </p>
        </div>
      ) : null}
      <SectionCard
        title="Presidentes del torneo"
        icon={Users}
        bodyClassName="p-0"
      >
        <div className="overflow-x-auto scroll-thin">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Presidente</TableHead>
                <TableHead>Club</TableHead>
                <TableHead className="text-center">Plantilla</TableHead>
                <TableHead className="text-right">Presupuesto</TableHead>
                <TableHead>Rol administrativo</TableHead>
                <TableHead>Acciones</TableHead>
                <TableHead>Se unió</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {overview.presidents.map((president) => (
                <TableRow key={president.id}>
                  <TableCell>
                    <p className="text-sm font-semibold">
                      {president.displayName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {president.nickname} · {president.email}
                    </p>
                  </TableCell>
                  <TableCell className="text-sm">
                    {president.clubName ?? "Pendiente de elegir equipo"}
                  </TableCell>
                  <TableCell className="num text-center">
                    {president.squadSize}
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="num block font-semibold">
                      {formatMoney(president.budget)}
                    </span>
                    {president.budgetExtra > 0 ? (
                      <span className="num block text-[11px] text-emerald-700 dark:text-emerald-300">
                        +{formatMoney(president.budgetExtra)} extra
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {president.adminRole ? (
                      <span className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="border-gold/40 bg-gold/15 text-amber-700 dark:text-amber-300"
                        >
                          {president.adminRole === "principal"
                            ? "Administrador principal"
                            : "Co-Administrador"}
                        </Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-9"
                          onClick={() =>
                            revokeAdmin({ userId: president.userId })
                          }
                        >
                          Retirar
                        </Button>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Presidencia
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {isPrincipal &&
                      !president.adminRole &&
                      overview.tournament ? (
                        <PresidentAccountDialog
                          tournamentId={overview.tournament.id}
                          target={president}
                        />
                      ) : null}
                      <ChangeClubDialog
                        president={president}
                        teams={overview.availableTeams}
                      />
                      <GrantBudgetDialog president={president} />
                      <RemovePresidentDialog president={president} />
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {relativeTime(president.joinedAt, now)}
                  </TableCell>
                </TableRow>
              ))}
              {overview.presidents.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-sm text-muted-foreground"
                  >
                    Todavía no hay Presidentes registrados en el torneo.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      {isPrincipal && <SectionCard title="Invitar a un Administrador" icon={UserPlus}>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            El rol administrativo se asigna a una cuenta existente: la persona
            debe registrarse primero con ese correo. Puede seguir siendo
            Presidente de su club. Para invitar a nuevos{" "}
            <strong>Presidentes</strong> usa el link compartible de arriba.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="adminEmail"
                tip="Correo con el que esa persona YA tiene cuenta en 11Eleven. Si aún no está registrada, pídele que cree la cuenta con este correo y vuelve a asignarle el rol. Este campo no invita Presidentes: para eso comparte el link."
              >
                Correo electrónico de la cuenta
              </FieldLabel>
              <Input
                id="adminEmail"
                type="email"
                className="h-11"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="presidente@correo.com"
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="adminRole"
                tip="Administrador principal: control total (reglas, presidentes, resultados, premios y reinicio) y todos los permisos. Co-Administrador: solo los permisos que marques abajo. Ambos roles conviven con la presidencia de un club."
              >
                Rol administrativo
              </FieldLabel>
              <Select
                value={role}
                onValueChange={(value) =>
                  setRole(value as "principal" | "coAdmin")
                }
              >
                <SelectTrigger id="adminRole" className="min-h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="coAdmin" className="min-h-11">
                    Co-Administrador (permisos configurables)
                  </SelectItem>
                  <SelectItem value="principal" className="min-h-11">
                    Administrador principal (todos los permisos)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {role === "coAdmin" ? (
            <fieldset>
              <legend className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                Permisos del Co-Administrador
                <Tip
                  side="right"
                  text="Marca lo que podrá hacer: «Calendario» = cerrar jornadas y registrar resultados detallados; «Presidentes» = cambiar equipos, eliminar presidencias y asignar presupuesto extra; «Configuración» = reglas, competición FC 27, y premios. Déjalo vacío para un rol de solo lectura."
                />
              </legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {Object.entries(PERMISSION_LABELS).map(([key, label]) => {
                  const checked = permissions.includes(key);
                  return (
                    <label
                      key={key}
                      className="flex min-h-11 items-center gap-2 rounded-lg border p-2.5 text-sm"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) =>
                          setPermissions((previous) =>
                            value
                              ? [...previous, key]
                              : previous.filter((item) => item !== key),
                          )
                        }
                      />
                      {label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <Button type="submit" className="min-h-11 self-start" disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Asignando…
              </>
            ) : (
              "Asignar rol"
            )}
          </Button>
        </form>
      </SectionCard>

      }
      <SectionCard
        title="Administradores actuales"
        icon={ShieldCheck}
        bodyClassName="p-0"
      >
        <ul className="divide-y">
          {overview.admins.map((admin) => (
            <li
              key={admin.id}
              className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{admin.displayName}</p>
                <p className="text-[11px] text-muted-foreground">
                  {admin.email}
                </p>
              </div>
              <Badge variant="outline">
                {admin.role === "principal"
                  ? "Administrador principal"
                  : "Co-Administrador"}
              </Badge>
              <p className="text-[11px] text-muted-foreground">
                {admin.role === "principal" ? "Acceso completo" : `${admin.permissions.length} permiso(s)`}
              </p>
            </li>
          ))}
        </ul>
      </SectionCard>
    </>
  );
}

function AuditList({ entries }: { entries: AdminOverviewView["activity"] }) {
  const now = useNow(60000);
  return (
    <ul className="divide-y">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4"
        >
          <span className="num shrink-0 text-[11px] text-muted-foreground sm:w-32">
            {new Date(entry.createdAt).toLocaleString("es-ES", {
              day: "2-digit",
              month: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{entry.action}</p>
            <p className="text-xs leading-snug text-muted-foreground">
              {entry.detail}
            </p>
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground">
            {entry.actorName} · {relativeTime(entry.createdAt, now)}
          </span>
        </li>
      ))}
      {entries.length === 0 ? (
        <li className="p-4 text-sm text-muted-foreground">
          Todavía no hay operaciones registradas.
        </li>
      ) : null}
    </ul>
  );
}
