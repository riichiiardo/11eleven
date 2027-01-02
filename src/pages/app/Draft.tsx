import { CycleBoard } from "@/components/eleven/CycleBoard";
import { ClubName } from "@/components/eleven/Crest";
import { rpc } from "@/infrastructure/supabase/client";
import type { Id } from "@/domain/ids";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/services/backend/api";
import type { AppStateView, DraftPoolPlayerView } from "@/domain/appTypes";
import {
  POSITION_LABEL,
  formatMoney,
  type Position,
} from "@/domain/rulesEngine";
import { Link, useOutletContext } from "react-router";
import { useMutation, useQuery } from "@/services/backend/react";
import { relativeTime } from "@/lib/errors";
import { useNow } from "@/hooks/use-tournament";
import { useDraftActions } from "@/hooks/use-draft-actions";
import { SectionCard, StatTile } from "@/components/eleven/SectionCard";
import { DraftStatusPill, TurnStrip } from "@/components/eleven/DraftBits";
import { PlayerAvatar, PositionPill } from "@/components/eleven/PlayerBits";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  Clock,
  Coins,
  Gavel,
  History,
  Info,
  Loader2,
  Search,
  ShieldCheck,
  ShoppingCart,
  Users,
  UserX,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Draft Control Center (prompt §11). The President sees whose turn it is, how
 * long that turn has left, what the pool offers and — only when it is their
 * turn — a picker with the same live checks the mutation will re-run.
 */
export default function Draft() {
  const state = useOutletContext<AppStateView>();
  const now = useNow(1000);
  const control = useQuery(api.draft.control);
  const [group, setGroup] = useState<Position | "todos">("todos");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"ovr" | "value" | "age" | "name">("ovr");
  const [target, setTarget] = useState<DraftPoolPlayerView | null>(null);
  const { pick, busyKey } = useDraftActions();

  const [historyQuery, setHistoryQuery] = useState("");
  const [historyLimit, setHistoryLimit] = useState(25);
  const archive = control?.archive;
  const total = archive?.entries.length ?? control?.summary?.totalPicks ?? 0;
  const history = useMemo(() => {
    const term = historyQuery.trim().toLocaleLowerCase("es");
    const rows = archive?.entries ?? control?.picks ?? [];
    return rows.filter(row =>
      [row.playerName, row.clubName, "nickname" in row ? row.nickname : row.source].some(value => value?.toLocaleLowerCase("es").includes(term))
    ).reverse();
  }, [archive, control?.picks, historyQuery]);
  const summary = control?.summary ?? null;
  const draftActive = summary?.status === "en_curso";
  const myTurn = Boolean(summary?.isMyTurn);
  const advanceExpired = useMutation();
  const deadline = summary?.currentDeadline;
  const botTurn = summary?.currentNickname === "Bot";
  useEffect(() => {
    if (!draftActive || deadline == null) return;
    const timer = window.setInterval(() => {
      if (botTurn || Date.now() >= deadline) void advanceExpired("draft.advanceExpired").catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [advanceExpired, draftActive, deadline, botTurn]);


  const turnKey = [summary?.id, summary?.round, summary?.currentPresidentId, deadline, summary?.status, summary?.totalPicks].join(":");
  const [priority,setPriority]=useState<{id:Id<"players">;name:string}|null>(null);
  const [checkedTurn, setCheckedTurn] = useState("");
  const [retry, setRetry] = useState(0);
  const [priorityError,setPriorityError]=useState("");
  useEffect(()=>{
    if (!myTurn || !draftActive) return;
    let active=true;
    rpc<typeof priority>("next_prelist_pick").then(row=>{if(active){setCheckedTurn(turnKey);setPriority(row);setPriorityError("");}}).catch(()=>{if(active)setPriorityError("No se pudo consultar la prioridad del turno.");});
    return ()=>{active=false;};
  },[draftActive,myTurn,turnKey,retry]);
  const results = useQuery(
    api.draft.pool,
    draftActive
      ? {
          search: search.trim() || undefined,
          position: group === "todos" ? undefined : group,
          limit: 60,
        }
      : "skip",
  );

  const pool = useMemo(() => results?.slice().sort((a,b) => {
    if (sort === "name") return a.name.localeCompare(b.name, "es");
    if (sort === "age") return a.age - b.age;
    return b[sort] - a[sort];
  }), [results, sort]);

  const [selectedTurn, setSelectedTurn] = useState("");
  const canPick = checkedTurn === turnKey && myTurn && draftActive && (deadline == null || deadline > now);
  const candidate = useQuery(api.draft.pool, canPick && priority ? { search: priority.name, limit: 100 } : "skip");
  const preferred = candidate?.find(row => row.playerId === priority?.id);
  function review(player: DraftPoolPlayerView) {
    setSelectedTurn(turnKey);
    setTarget(player);
  }

  const banner = useMemo(() => {
    if (!summary || summary.status === null) {
      return {
        tone: "muted" as const,
        icon: Info,
        title: "El draft no está preparado",
        detail:
          "Administración definirá el orden de turnos y lo abrirá cuando el mercado esté listo. Te avisaremos aquí mismo.",
      };
    }
    if (summary.status === "borrador") {
      return {
        tone: "muted" as const,
        icon: Info,
        title: "Draft preparado · esperando apertura",
        detail:
          "El orden de turnos ya está aprobado pero el draft sigue cerrado. Cuando Administración lo abra, el primer Presidente tendrá el turno.",
      };
    }
    if (summary.status === "pausado") {
      return {
        tone: "warning" as const,
        icon: Clock,
        title: "Draft en pausa",
        detail:
          "El reloj está detenido y nadie puede fichar hasta que Administración reanude los turnos.",
      };
    }
    if (summary.status === "cerrado") {
      return {
        tone: "muted" as const,
        icon: History,
        title: "Draft cerrado · plantillas bloqueadas",
        detail: `${total} adquisición(es) registradas. Ahora solo puedes ajustar tu once en Formación.`,
      };
    }
    if (myTurn) {
      return {
        tone: "positive" as const,
        icon: Gavel,
        title: "¡Es tu turno!",
        detail:
          "Elige un jugador del pool disponible. La operación se valida contra las reglas antes de aplicarse.",
      };
    }
    return {
      tone: "info" as const,
      icon: Clock,
      title: `Turno de ${summary.currentNickname ?? "otro Presidente"}`,
      detail:
        "El pool se actualiza al instante: si alguien ficha a un jugador, desaparece de tu lista en cuanto lo confirma.",
    };
  }, [summary, myTurn, total]);

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <CycleBoard mode="draft" />
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="display text-2xl">Draft</h1>
          <DraftStatusPill status={summary?.status ?? null} />
          {summary && (summary.status === "en_curso" || summary.status === "pausado") ? (
            <Badge variant="outline">
              Ronda {summary.round} de {summary.totalRounds}
            </Badge>
          ) : null}
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Turnos cronometrados: cada adquisición se refleja en tiempo real para
          todo el universo. El pago se hace al quedar Vendido. Los jugadores se incorporan al cerrar.
        </p>
      </header>

      <nav aria-label="Acciones del Draft" className="flex flex-wrap gap-3 text-sm font-semibold underline">
        {state.president && summary?.status !== "cerrado" && <Link to="/dashboard/club#prelista">Mi prelista y reemplazos</Link>}
        <Link to="#adquisiciones" onClick={() => document.getElementById("adquisiciones")?.scrollIntoView()}>Ver historial ({total})</Link>
        {state.isAdmin && <Link to="/dashboard/admin?tab=draft">Administración según permisos</Link>}
      </nav>
      {draftActive && <p role="status" className="text-sm font-medium">
        {botTurn ? "Turno automático. Espera la actualización." : !myTurn ? "Explora jugadores mientras esperas tu turno." :
          deadline != null && deadline <= now ? "Tiempo agotado. Actualizando turno…" :
          priorityError ? "Fichajes en espera hasta verificar la prelista." :
          !canPick ? "Consultando tu prelista…" : priority ? "Debes elegir la primera alta aprobada disponible." : "Selecciona un jugador para revisar su precio."}
      </p>}
      {myTurn && draftActive && (priorityError ? <div role="alert">{priorityError} <Button variant="outline" onClick={() => setRetry(n => n + 1)}>Reintentar consulta</Button></div> : canPick && priority && (
        <Button className="h-auto min-h-11 whitespace-normal" disabled={!preferred || busyKey !== null} onClick={() => preferred && review(preferred)}>
          Revisar primera alta de la prelista · {priority.name}
        </Button>
      ))}
      {/* Banner: the state machine speaking in one sentence (prompt §5/§31). */}
      <div
        role="status"
        className={cn(
          "flex items-start gap-3 rounded-xl border p-4",
          banner.tone === "positive" &&
            "border-emerald-500/40 bg-emerald-500/[0.07]",
          banner.tone === "warning" && "border-amber-500/40 bg-amber-500/[0.06]",
          banner.tone === "info" && "border-primary/30 bg-primary/[0.05]",
          banner.tone === "muted" && "border-border bg-card",
        )}
      >
        <banner.icon
          aria-hidden="true"
          className={cn(
            "mt-0.5 size-5 shrink-0",
            banner.tone === "positive" &&
              "text-emerald-600 dark:text-emerald-300",
            banner.tone === "warning" && "text-amber-600 dark:text-amber-300",
            banner.tone === "info" && "text-primary",
            banner.tone === "muted" && "text-muted-foreground",
          )}
        />
        <div className="min-w-0">
          <p className="text-sm font-bold">{banner.title}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{banner.detail}</p>
          {summary && summary.status === "en_curso" && summary.currentDeadline !== null ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Turno de {summary.currentNickname}
              <CountdownInline target={summary.currentDeadline} now={now} />
            </p>
          ) : null}
        </div>
      </div>

      {summary ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatTile
            icon={Users}
            label="Plantilla"
            value={`${summary.squadSize}/${summary.squadSizeLimit}`}
          />
          <StatTile
            icon={Coins}
            label="Presupuesto"
            value={formatMoney(summary.myBudget)}
          />
          <StatTile
            icon={Search}
            label="Pool libre"
            value={`${summary.poolSize}`}
          />
          <StatTile
            icon={ShoppingCart}
            label="Fichajes del draft"
            value={`${total}`}
          />
          <StatTile
            icon={ShieldCheck}
            label="Reservadas ejecutadas"
            value={`${archive?.agreements ?? summary.executedReserved}`}
          />
          <StatTile
            icon={UserX}
            label="Reservadas invalidadas"
            value={`${summary.invalidatedReserved}`}
          />
        </div>
      ) : null}

      <TurnStrip order={control?.turnOrder ?? []} />

      {draftActive ? (
        <SectionCard
          title={
            myTurn
              ? "Jugadores disponibles · elige tu fichaje"
              : "Jugadores disponibles"
          }
          icon={Gavel}
        >
          <div className="mb-4 grid gap-2 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draft-search" className="text-xs">
                Buscar
              </Label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="draft-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Nombre del jugador…"
                  className="h-11 pl-9"

                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draft-group" className="text-xs">
                Posición
              </Label>
              <Select
                value={group}
                onValueChange={(value) =>
                  setGroup(value as Position | "todos")
                }

              >
                <SelectTrigger id="draft-group" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todas</SelectItem>
                  {Object.entries(POSITION_LABEL).map(([code, label]) => (
                    <SelectItem key={code} value={code}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draft-sort" className="text-xs">
                Ordenar resultados visibles
              </Label>
              <Select
                value={sort}
                onValueChange={(value) => setSort(value as typeof sort)}

              >
                <SelectTrigger id="draft-sort" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ovr">Media OVR</SelectItem>
                  <SelectItem value="value">Valor</SelectItem>
                  <SelectItem value="age">Edad</SelectItem>
                  <SelectItem value="name">Nombre</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {pool === undefined ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Cargando jugadores disponibles…
            </div>
          ) : pool.length === 0 ? (
            <p className="py-8 text-sm text-muted-foreground">
              No hay jugadores que coincidan con la búsqueda.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {pool.map((player) => (
                <li key={player.playerId}>
                  <PoolCard
                    player={player}

                    disabled={!canPick || !!priority || !!priorityError}
                    onSelect={() => review(player)}
                  />
                </li>
              ))}
            </ul>
          )}
          {!myTurn ? (
            <p className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Los fichajes se habilitan cuando el turno sea tuyo. Mientras tanto
              puedes seguir el estado del draft y el historial de adquisiciones.
            </p>
          ) : null}
        </SectionCard>
      ) : null}

      <div id="adquisiciones" className="scroll-mt-20">
      <SectionCard
        title="Historial de adquisiciones"
        icon={History}
        bodyClassName={(control?.picks.length ?? 0) === 0 ? undefined : "p-0"}
      >
        {control === undefined ? (
          <p className="text-sm text-muted-foreground">Cargando historial…</p>
        ) : !control ? (
          <p className="text-sm text-muted-foreground">
            Todavía no hay adquisiciones en el draft. Cada fichaje quedará
            registrado aquí con su Presidente, su precio y su ronda.
          </p>
        ) : (
          <>
          <div className="space-y-2 p-4">
            {archive && <p className="text-sm">Altas administrativas durante el Draft y jugadores recibidos por acuerdos ejecutados de ese ciclo. Cada intercambio muestra ambos destinos.</p>}
            <Input aria-label="Buscar en adquisiciones" placeholder={archive ? "Jugador, club u origen" : "Jugador, club o presidente"} value={historyQuery} onChange={event => {
              setHistoryQuery(event.target.value);
              setHistoryLimit(25);
            }} />
            <p role="status" className="text-sm text-muted-foreground">
              {!history.length && !historyQuery.trim() ? "Todavía no hay adquisiciones en el draft." : history.length ? `Mostrando ${Math.min(historyLimit, history.length)} de ${history.length} adquisiciones` : "Sin coincidencias. Prueba con otro nombre."}
            </p>
          </div>
          <ul className="divide-y">
            {history.slice(0, historyLimit)
              .map((pickRow) => "source" in pickRow ? (
                <li key={pickRow.id} className="space-y-1 break-words px-4 py-3">
                  <p className="text-sm font-semibold">{pickRow.playerName} · <ClubName name={pickRow.clubName} /></p>
                  <p className="text-xs text-muted-foreground">
                    {pickRow.source} · {new Date(pickRow.pickedAt).toLocaleString("es-CO")}
                  </p>
                </li>
              ) : (
                <li
                  key={pickRow.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                >
                  <span className="num flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold">
                    {pickRow.pickNumber}
                  </span>
                  <PlayerAvatar
                    name={pickRow.playerName}
                    flag={pickRow.flag}
                    group={pickRow.group}
                    size="sm"
                    photo={pickRow.photo}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {pickRow.playerName}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {POSITION_LABEL[pickRow.position]}
                      </span>
                    </p>
                    <p className="break-words text-xs text-muted-foreground">
                      Ronda {pickRow.round} · {pickRow.nickname} (
                      <ClubName name={pickRow.clubName} />) · {relativeTime(pickRow.pickedAt, now)}
                      {pickRow.mode === "reserva"
                        ? " · acuerdo reservado del mercado"
                        : ""}
                    </p>
                  </div>
                  <span className="num text-sm font-bold text-brand">
                    {formatMoney(pickRow.price)}
                  </span>
                </li>
              ))}
          </ul>
          {history.length > historyLimit && (
            <Button variant="outline" className="m-3 min-h-11" onClick={() => setHistoryLimit(limit => limit + 25)}>Ver más adquisiciones</Button>
          )}
          </>
        )}
      </SectionCard>

      </div>
      <PickDialog
        player={canPick && selectedTurn === turnKey ? target : null}
        open={target !== null && canPick && selectedTurn === turnKey}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        onConfirm={async (player) => {
          const result = await pick(player.playerId);
          if (result) setTarget(null);
        }}
        busy={busyKey !== null}
      />
    </div>
  );
}

/** Small "mm:ss" inline countdown for the current turn. */
function CountdownInline({ target, now }: { target: number; now: number }) {
  const secondsLeft = Math.max(0, Math.ceil((target - now) / 1000));
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const urgent = secondsLeft <= 30;
  return (
    <span
      className={cn(
        "num rounded-md px-1.5 py-0.5 text-xs normal-case tracking-normal",
        urgent
          ? "bg-rose-500/15 font-bold text-rose-700 dark:text-rose-300"
          : "bg-muted font-semibold text-foreground",
      )}
    >
      {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
      <span className="sr-only"> restantes en el turno</span>
    </span>
  );
}

/** One candidate in the pool: identity, price and why it can/cannot be picked. */
function PoolCard({
  player,
  disabled,
  onSelect,
}: {
  player: DraftPoolPlayerView;
  disabled: boolean;
  onSelect: () => void;
}) {
  const blocked = !player.offerable;
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled || blocked}
      className={cn(
        "flex h-full w-full flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors",
        disabled
          ? "cursor-not-allowed opacity-60"
          : "hover:border-primary/50 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
      )}
    >
      <div className="flex items-center gap-2.5">
        <PlayerAvatar
          name={player.name}
          flag={player.flag}
          nationality={player.nationality}
          group={player.group}
          size="md"
          photo={player.photo}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{player.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {player.age} años
          </p>
        </div>
        <span className="num rounded-lg bg-navy px-2 py-1 text-xs font-bold text-white">
          {player.ovr}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PositionPill position={player.position} group={player.group} />
        <span className="num text-xs font-semibold text-muted-foreground">
          Precio {formatMoney(player.price)}
        </span>
      </div>
      {blocked && player.blockedReason ? (
        <p className="flex items-start gap-1.5 text-xs leading-snug text-amber-700 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
          {player.blockedReason}
        </p>
      ) : null}
    </button>
  );
}

/** Confirmation with the same checks the server will re-run at pick time. */
function PickDialog({
  player,
  open,
  onOpenChange,
  onConfirm,
  busy,
}: {
  player: DraftPoolPlayerView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (player: DraftPoolPlayerView) => Promise<void>;
  busy: boolean;
}) {
  const current = useQuery(api.draft.pool, player ? { search: player.name, limit: 100 } : "skip");
  const check = current?.find(row => row.playerId === player?.playerId);
  const canConfirm = !!check?.offerable && check.price === player?.price && !busy;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto scroll-thin sm:max-w-lg">
        {player ? (
          <>
            <DialogHeader>
              <DialogTitle className="display text-base">
                Fichar a {player.name}
              </DialogTitle>
              <DialogDescription>
                {POSITION_LABEL[player.position]} · OVR{" "}
                {player.ovr} · {player.age} años
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center justify-between gap-3 rounded-xl border bg-gradient-to-br from-navy to-navy-deep p-4 text-white">
              <PlayerAvatar
                name={player.name}
                flag={player.flag}
                nationality={player.nationality}
                group={player.group}
                size="lg"
                photo={player.photo}
              />
              <div className="text-right">
                <p className="text-xs font-semibold uppercase tracking-wide text-white/70">
                  Coste del fichaje
                </p>
                <p className="num text-2xl font-bold text-brand-bright">
                  {formatMoney(player.price)}
                </p>
              </div>
            </div>

            {current === undefined ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Consultando disponibilidad y precio…
              </p>
            ) : !check ? (
              <p className="text-sm text-muted-foreground">
                El jugador ya no aparece disponible. Vuelve a buscarlo.
              </p>
            ) : !check.offerable || check.price !== player.price ? (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/[0.06] p-4">
                <p className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="size-4" aria-hidden="true" />
                  Jugador no disponible
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {check.blockedReason ?? "La disponibilidad o el precio cambió. Revisa la lista."}
                </p>
              </div>
            ) : (
              <>
                <p className="text-sm">El servidor revisará el turno, la disponibilidad y el presupuesto al confirmar.</p>
                <Separator />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Al confirmar, el precio se descuenta de tu presupuesto y el
                  jugador pasa a tu plantilla. Todo queda registrado en la
                  auditoría del torneo.
                </p>
              </>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                className="min-h-11"
                disabled={!canConfirm}
                onClick={() => {
                  void onConfirm(player);
                }}
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Gavel className="size-4" aria-hidden="true" />
                )}
                Confirmar fichaje · {formatMoney(player.price)}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
