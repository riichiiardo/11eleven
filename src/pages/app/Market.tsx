import { BudgetDetails } from "@/components/eleven/BudgetDetails";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { playerPositions } from "@/domain/rulesEngine";
import { useEffect, useState, useRef } from "react";
import type { AppStateView, MarketPlayerView } from "@/domain/appTypes";
import type { MarketScope } from "@/domain/marketEngine";
import { MARKET_SCOPE_LABEL } from "@/domain/marketEngine";
import { formatMoney } from "@/domain/rulesEngine";
import { useScopedRead } from "@/services/backend/use-scoped-read";
import { Link, useOutletContext } from "react-router";
import { OfferDialog } from "@/components/eleven/OfferDialog";
import { MarketPlayerCard } from "@/components/eleven/MarketPlayerCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useDepartureBids } from "@/hooks/use-departure-bids";
import { DepartureBidDialog } from "@/components/eleven/DepartureBidDialog";

type BrowseScope = MarketScope | "transferibles";
const SCOPES: BrowseScope[] = ["todos", "libre", "clubes", "transferibles"];
const SCOPE_LABEL = { ...MARKET_SCOPE_LABEL, transferibles: "Transferibles" };
const EMPTY_PLAYERS: MarketPlayerView[] = [];

const SORTS = [
  { value: "ovr", label: "Mejor OVR" },
  { value: "value", label: "Más valiosos" },
  { value: "age", label: "Más jóvenes" },
  { value: "name", label: "Nombre (A-Z)" },
] as const;

const GROUPS = [
  { value: "todos", label: "Todas las posiciones" },
  { value: "GK", label: "Porteros" },
  { value: "DEF", label: "Defensas" },
  { value: "MID", label: "Medios" },
  { value: "FWD", label: "Ataque" },
] as const;

type MarketSearch = {
  scope: BrowseScope;
  search: string;
  group: string;
  sort: string;
  onlyAffordable: boolean;
  offset: number;
  scroll: number;
  expanded: boolean;
};

// Keep one browse context per club for this browser session, never across accounts.
const searches = new Map<string, MarketSearch>();

export default function Market() {
  const bidding = useDepartureBids();
  const state = useOutletContext<AppStateView>();
  const key = JSON.stringify([state.user.id, state.tournament?.id, state.club?.id]);
  const [previous] = useState(() => searches.get(key));
  const [compare, setCompare] = useState<MarketPlayerView | null>(null);
  const [scope, setScope] = useState<BrowseScope>(previous?.scope ?? "todos");
  const [search, setSearch] = useState(previous?.search ?? "");
  const [searchTerm, setSearchTerm] = useState(previous?.search.trim() ?? "");
  const typedTerm = search.trim();

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(typedTerm), 300);
    return () => window.clearTimeout(timer);
  }, [typedTerm]);
  const [group, setGroup] = useState<string>(previous?.group ?? "todos");
  const [sort, setSort] = useState<string>(previous?.sort ?? "ovr");
  const [onlyAffordable, setOnlyAffordable] = useState(previous?.onlyAffordable ?? false);
  const [advancedOffer, setAdvancedOffer] = useState(false);
  const [selected, setSelected] = useState<MarketPlayerView | null>(null);

  const [offset, setOffset] = useState(previous?.offset ?? 0);
  const filters = useRef<HTMLDetailsElement>(null);
  const restore = useRef(previous?.scroll ?? 0);
  const pageSize = 50;
  const marketOpen = state.tournament?.marketOpen ?? false;

  // browse returns { players, total, nationalities }; the list body consumes the
  // players array while total is still the server-side facet for the count.
  const browse = useScopedRead<{
    players: MarketPlayerView[];
    total: number;
    nationalities: string[];
  }>("market.browse", state.tournament?.id, {
    scope,
    search: searchTerm || undefined,
    group: group as "GK" | "DEF" | "MID" | "FWD" | "todos",
    sort: sort as "ovr" | "value" | "age" | "name",
    onlyAffordable,
    limit: pageSize,
    offset,
  }, typedTerm === searchTerm);
  const browseView = browse.data;
  const updating = browse.isPlaceholderData || typedTerm !== searchTerm;
  const players: MarketPlayerView[] = browseView?.players ?? EMPTY_PLAYERS;

  useEffect(() => {
    const remember = () => {
      if (restore.current && window.scrollY === 0) return;
      searches.set(key, { scope, search, group, sort, onlyAffordable, offset, scroll: window.scrollY, expanded: filters.current?.open ?? false });
    };
    window.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("pagehide", remember);
    remember();
    return () => {
      window.removeEventListener("scroll", remember);
      window.removeEventListener("pagehide", remember);
    };
  }, [key, scope, search, group, sort, onlyAffordable, offset]);

  useEffect(() => {
    if (!browseView || updating || !restore.current) return;
    window.scrollTo(0, restore.current);
    restore.current = 0;
  }, [browseView, updating]);

  const summary = state.market;

  const canTrade = countSellable(state);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-5">
      <header className="flex flex-col gap-2">
        <h1 className="display text-2xl">Mercado de jugadores</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <strong>{marketOpen ? "Mercado abierto" : "Mercado cerrado · Solo reservas entre clubes"}</strong>

          <Link className="font-semibold text-primary underline" to="/dashboard/mercado/negociaciones?tab=recibidas">Ofertas recibidas ({summary.received})</Link>
          <details>
            <summary className="cursor-pointer font-medium">Ver detalles</summary>
            <p>{marketOpen ? "Las operaciones se ejecutan" : "Solo se reservan acuerdos"} · Presupuesto inicial {formatMoney(state.budget.initial)}</p>
            <p>{canTrade} jugadores disponibles para ofrecer · {summary.sent + summary.received} negociaciones abiertas</p>
            <Link className="underline" to="/dashboard/mercado/negociaciones?tab=enviadas">Ofertas enviadas ({summary.sent})</Link>
          </details>
        </div>
        <BudgetDetails budget={state.budget} />
      </header>
          <div className="flex flex-col gap-2">
            <Label htmlFor="market-search">Buscar</Label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="market-search"
                type="search"
                value={search}
                onChange={(event) => { setOffset(0); restore.current = 0; setSearch(event.target.value); }}
                placeholder="Jugador, nacionalidad, posición o club…"
                className="h-11 w-full rounded-lg border bg-card pl-9 pr-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>
      <details onToggle={event => { const saved = searches.get(key); if (saved) saved.expanded = event.currentTarget.open; }} ref={filters} open={previous?.expanded} className="rounded-xl border bg-card p-3">
        <summary className="cursor-pointer font-semibold">Filtros · {SCOPE_LABEL[scope]}</summary>
        <div
          role="tablist"
          aria-label="Origen de los jugadores"
          className="mt-3 flex flex-wrap gap-1.5"
        >
          {SCOPES.map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={scope === option}
              onClick={() => { setOffset(0); setScope(option); }}
              className={cn(
                "min-h-11 rounded-lg border px-3 text-sm font-semibold transition-colors",
                scope === option
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:bg-accent",
              )}
            >
              {SCOPE_LABEL[option]}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
          <div className="flex flex-col gap-2">
            <Label htmlFor="market-group">Posición</Label>
            <Select value={group} onValueChange={(value) => { setOffset(0); setGroup(value); }}>
              <SelectTrigger id="market-group" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUPS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="market-sort">Ordenar por</Label>
            <Select value={sort} onValueChange={(value) => { setOffset(0); setSort(value); }}>
              <SelectTrigger id="market-sort" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-h-11 items-center gap-2.5">
            <Switch
              id="market-affordable"
              checked={onlyAffordable}
              onCheckedChange={(value) => { setOffset(0); setOnlyAffordable(value); }}
            />
            <Label htmlFor="market-affordable" className="text-sm">
              Dentro de mi presupuesto
            </Label>
          </div>
        </div>
      </details>

      {bidding.error && (
        <p role="alert">
          No se pudo actualizar el estado de las pujas: {bidding.error}
        </p>
      )}
      <section
        aria-label="Resultados del mercado"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="h-4 w-1 rounded-full bg-brand"
            />
            {browse.error ? "No se pudo actualizar el mercado." : updating ? "Actualizando resultados…" : browseView === undefined
              ? "Cargando jugadores…"
              : `${players.length ? offset + 1 : 0}–${offset + players.length} de ${browseView?.total ?? 0} jugadores en ${SCOPE_LABEL[scope].toLowerCase()}`}
          </h2>
          {players.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Presupuesto reservado: {formatMoney(summary.committedCash)}
            </p>
          ) : null}
        </div>

        {browse.error && !browseView ? (
          <Button variant="outline" onClick={() => void browse.refetch()}>Reintentar búsqueda</Button>
        ) : browseView === undefined ? (
          <div className="card-soft flex items-center gap-3 p-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Consultando el catálogo del torneo…
          </div>
        ) : players.length === 0 ? (
          <EmptyMarket
            onReset={() => {
              setOffset(0);
              setSearch("");
              setGroup("todos");
              setOnlyAffordable(false);
              setScope("todos");
            }}
          />
        ) : (
          <div className="market-list min-w-0 overflow-hidden rounded-lg border bg-card">
            <div className="market-head border-b bg-muted/60 text-xs font-semibold text-muted-foreground" aria-hidden="true">
              <span>Jugador y posición</span>
              <span className="text-center">Media</span>
              <span className="text-right">Valor / firma</span>
              <span>Estado y club</span>
              <span className="text-center">Acción</span>
            </div>
          <ul inert={updating} aria-busy={updating} className="divide-y">
            {players.map((player) => (
              <li key={player.playerId}>
                <MarketPlayerCard
                  player={player}
                  marketOpen={marketOpen}
                  onCompare={() => setCompare(player)}
                  bid={bidding.bids.find((b) => b.playerId === player.playerId)}
                  bidsReady={!bidding.loading && !bidding.error}
                  budgetAvailable={state.budget.available}
                  onOffer={(target) => { setAdvancedOffer(false); setSelected(target); }}
                  row
                />
              </li>
            ))}
          </ul>
          </div>
        )}
        {browseView && browseView.total > pageSize && (
          <nav aria-label="Páginas de jugadores" className="flex items-center justify-end gap-3">
            <Button variant="outline" disabled={updating || offset === 0} onClick={() => setOffset(offset - pageSize)}>Anterior</Button>
            <span>Página {1 + offset / pageSize} de {Math.ceil(browseView.total / pageSize)}</span>
            <Button variant="outline" disabled={updating || offset + pageSize >= browseView.total} onClick={() => setOffset(offset + pageSize)}>Siguiente</Button>
          </nav>
        )}
      </section>

      <Dialog open={Boolean(compare)} onOpenChange={open => { if (!open) setCompare(null); }}>
        {compare && <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle>Comparar con mi plantilla</DialogTitle>
          <DialogDescription>Jugadores que pueden jugar de {compare.position}. El valor de mercado puede diferir del precio acordado.</DialogDescription>
          <div className="rounded-lg border bg-muted p-3">
            <strong>{compare.name} · {compare.ovr} OVR</strong>
            <p>{compare.position} · {compare.age} años · {compare.nationality} · {formatMoney(compare.value)}</p>
            {state.rules && <p>Media mínima {state.rules.minOvr} · {compare.ovr < state.rules.minOvr ? "No cumple" : "Cumple"}</p>}
            <p>{state.squad.length} de {state.rules?.squadSize ?? "—"} plazas ocupadas · {compare.value > state.budget.available ? "Valor superior al disponible" : "Valor dentro del disponible"}</p>
            <p>{compare.blockedReason ?? (compare.kind === "libre" && !marketOpen ? "El mercado está cerrado para agentes libres." : "La operación se valida al preparar la oferta.")}</p>
          </div>
          <ul className="divide-y">
            {state.squad.filter(p => playerPositions(p).includes(compare.position) && p.playerId !== compare.playerId)
              .sort((a,b) => b.ovr - a.ovr).map(p => (
                <li key={p.playerId} className="py-2 text-sm">
                  <strong>{p.name} · {p.ovr} OVR</strong>
                  <p>{playerPositions(p).join(", ")} · {p.age} años · {p.nationality} · {formatMoney(p.value)}</p>
                  <p>{state.lineup?.slots.some(slot => slot.playerId === p.playerId) ? "Titular del once base" : "Plantilla"} · Diferencia del candidato: {compare.ovr - p.ovr} OVR</p>
                </li>
              ))}
          </ul>
          {!state.squad.some(p => p.playerId !== compare.playerId && playerPositions(p).includes(compare.position)) && <p>Sin otros jugadores compatibles en tu plantilla.</p>}
          {compare.offerable && (marketOpen || compare.kind !== "libre") && !bidding.loading && !bidding.error && (
            <Button onClick={() => { setSelected(compare); setAdvancedOffer(false); setCompare(null); }}>
              {compare.kind === "libre" ? "Revisar fichaje" : "Preparar propuesta"}
            </Button>
          )}
          <Button variant="outline" onClick={() => setCompare(null)}>Volver a resultados</Button>
        </DialogContent>}
      </Dialog>
      {selected &&
      !advancedOffer && bidding.bids.some((b) => b.playerId === selected.playerId) ? (
        <DepartureBidDialog
          key={selected.playerId}
          player={selected}
          bid={bidding.bids.find((b) => b.playerId === selected.playerId)!}
          onClose={() => setSelected(null)}
          onChooseExchange={() => setAdvancedOffer(true)}
        />
      ) : selected ? (
        <OfferDialog
          key={selected.playerId}
          player={selected}
          squad={state.squad}
          budget={state.budget}
          marketOpen={marketOpen}
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        />
      ) : null}

      {marketOpen ? null : (
        <p className="rounded-lg border border-amber-500/35 bg-amber-500/[0.07] p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          La ventana de mercado está cerrada: puedes negociar y dejar acuerdos
          reservados, pero se aplicarán a las plantillas cuando Administración
          abra la ventana y superen la validación final.
        </p>
      )}
    </div>
  );
}

/** Players the President can actually put in a deal without breaking a cupo. */
function countSellable(state: AppStateView): number {
  const rules = state.rules;
  if (!rules) return 0;
  const limits = {
    GK: { min: rules.gkMin },
    DEF: { min: rules.defMin },
    MID: { min: rules.midMin },
    FWD: { min: rules.fwdMin },
  };
  const counts = state.stats?.groupCounts ?? { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  return (state.squad ?? []).filter(
    (player) => counts[player.group] - 1 >= limits[player.group].min,
  ).length;
}

function EmptyMarket({ onReset }: { onReset: () => void }) {
  return (
    <div className="card-soft flex flex-col items-start gap-3 p-6">
      <p className="text-sm font-semibold">
        No hay jugadores que cumplan estos filtros.
      </p>
      <p className="max-w-xl text-xs leading-relaxed text-muted-foreground">
        El mercado interno del torneo solo muestra jugadores de la base
        versionada y presidencias activas. Prueba a ampliar el origen, quitar el
        filtro de presupuesto o buscar por otro nombre.
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={onReset}
      >
        Quitar filtros
      </Button>
    </div>
  );
}
