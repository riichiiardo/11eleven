import { ClubName } from "@/components/eleven/Crest";
import { useState } from "react";
import { searchKey } from "@/lib/club-search";
import { Input } from "@/components/ui/input";
import { SoldPlayerDialog } from "@/components/eleven/SoldPlayerDialog";
import { AvailabilityWithdrawalDialog } from "@/components/eleven/AvailabilityWithdrawalDialog";
import type { AppStateView } from "@/domain/appTypes";
import {
  AVAILABILITIES,
  AVAILABILITY_META,
  formatMoney,
  playerPositions,
  type PlayerAvailability,
} from "@/domain/rulesEngine";
import { useNavigate, useOutletContext } from "react-router";
import { SectionCard } from "@/components/eleven/SectionCard";
import {
  AvailabilityBadge,
  PlayerAvatar,
  PositionPill,
} from "@/components/eleven/PlayerBits";
import { useSquadActions } from "@/hooks/use-squad-actions";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Info, Shirt, Users } from "lucide-react";
import { cn } from "@/lib/utils";

export default function PlayerStatus({
  state: directState,
}: { state?: AppStateView } = {}) {
  const context = useOutletContext<AppStateView>();
  const state = directState ?? context;
  const navigate = useNavigate();
  const {
    saveAvailability,
    savingAvailability,
    pendingAvailability,
    confirmAvailability,
    cancelAvailability,
    pendingSale,
    cancelSale,
  } = useSquadActions();

  const [query, setQuery] = useState("");
  const [position, setPosition] = useState("");
  const [status, setStatus] = useState<PlayerAvailability | null>(null);
  const stats = state.stats;
  if (!stats) return null;

  const term = searchKey(query);
  const positions = [...new Set(state.squad.flatMap(playerPositions))].sort();
  const visible = state.squad.filter(
    (player) =>
      (!status || status === player.availability) &&
      (!position || playerPositions(player).some((pos) => pos === position)) &&
      [player.name, player.nationality].some((value) =>
        searchKey(value ?? "").includes(term),
      ),
  );
  const clearFilters = () => {
    setQuery("");
    setPosition("");
    setStatus(null);
  };

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      {pendingSale ? (
        <SoldPlayerDialog
          key={pendingSale.squadPlayerId}
          selection={pendingSale}
          onClose={cancelSale}
        />
      ) : null}
      <AvailabilityWithdrawalDialog
        change={pendingAvailability}
        busy={savingAvailability}
        onCancel={cancelAvailability}
        onConfirm={confirmAvailability}
      />
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {directState ? (
            <h2 className="display text-xl">Estado de jugadores</h2>
          ) : (
            <h1 className="display text-2xl">Estado de jugadores</h1>
          )}
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Los demás presidentes ven los estados de {state.club?.name}.
            Selecciona una categoría para filtrar la lista. Solo el selector de
            cada jugador cambia su situación.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => navigate("/dashboard/club/plantilla")}
          >
            <Users className="size-4" aria-hidden="true" />
            Ver plantilla
          </Button>
          <Button
            type="button"
            className="min-h-11"
            onClick={() => navigate("/dashboard/formacion")}
          >
            <Shirt className="size-4" aria-hidden="true" />
            Formación
          </Button>
        </div>
      </header>

      <section
        aria-label="Filtrar por situación"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5"
      >
        {AVAILABILITIES.map((option) => {
          const meta = AVAILABILITY_META[option];
          return (
            <button
              type="button"
              key={option}
              aria-label={`Filtrar por ${meta.label}`}
              aria-pressed={status === option}
              onClick={() => setStatus(status === option ? null : option)}
              className={cn(
                "card-soft flex min-w-0 flex-col gap-2 p-2.5 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary sm:p-3",
                status === option && "bg-primary/5 ring-2 ring-primary",
                option === "vendido" && "col-span-2 sm:col-span-1",
              )}
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-1">
                <AvailabilityBadge availability={option} />
                <span className="num display text-lg">
                  {
                    state.squad.filter(
                      (player) => player.availability === option,
                    ).length
                  }
                </span>
              </div>
              <span className="hidden text-xs leading-relaxed text-muted-foreground sm:block">
                {meta.description}
              </span>
            </button>
          );
        })}
      </section>

      <SectionCard
        title="Gestiona la situación de tu plantilla"
        icon={Users}
        bodyClassName="p-0"
      >
        <div className="grid min-w-0 gap-3 border-b bg-muted/30 p-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Nombre o nacionalidad
            <Input
              type="search"
              className="min-h-11 min-w-0 bg-background"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Posición principal o secundaria
            <select
              value={position}
              onChange={(event) => setPosition(event.target.value)}
              className="min-h-11 min-w-0 rounded-md border bg-background px-3"
            >
              <option value="">Todas las posiciones</option>
              {positions.map((pos) => (
                <option key={pos}>{pos}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
            <span role="status" className="text-sm font-medium">
              {visible.length
                ? `${visible.length} de ${state.squad.length} jugadores`
                : "Sin coincidencias"}
              {status && ` · ${AVAILABILITY_META[status].label}`}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={!query && !position && !status}
              onClick={clearFilters}
            >
              Limpiar filtros
            </Button>
          </div>
          {status && (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              {AVAILABILITY_META[status].description}
            </p>
          )}
        </div>
        <ul className="divide-y">
          {visible.map((player) => (
            <li
              key={player.squadPlayerId}
              className={cn(
                "flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-4",
                savingAvailability && "opacity-80",
              )}
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <PlayerAvatar
                  name={player.name}
                  flag={player.flag}
                  nationality={player.nationality}
                  group={player.group}
                  size="sm"
                  photo={player.photo}
                />
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">
                    {player.name}
                  </p>
                  {player.availability === "vendido" ? (
                    <p className="text-xs font-semibold text-sky-700">
                      Vendido a{" "}
                      {player.soldToClubName ? <ClubName name={player.soldToClubName} /> : "equipo por consultar"} ·{" "}
                      <button
                        type="button"
                        className="underline"
                        onClick={() =>
                          void saveAvailability(
                            player.squadPlayerId,
                            "vendido",
                            player.name,
                          )
                        }
                      >
                        Editar venta
                      </button>
                    </p>
                  ) : null}
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {playerPositions(player).map((position) => (
                      <PositionPill
                        key={position}
                        position={position}
                        group={player.group}
                      />
                    ))}
                    {player.nationality} · {player.age} años ·{" "}
                    {formatMoney(player.value)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 sm:justify-end">
                <AvailabilityBadge
                  availability={player.availability}
                  showLabel={false}
                  className="sm:hidden"
                />
                <Select
                  value={player.availability}
                  disabled={savingAvailability}
                  onValueChange={(next) =>
                    saveAvailability(
                      player.squadPlayerId,
                      next as PlayerAvailability,
                      player.name,
                    )
                  }
                >
                  <SelectTrigger
                    className="min-h-11 w-full sm:w-[230px]"
                    aria-label={`Situación de ${player.name}`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AVAILABILITIES.map((option) => (
                      <SelectItem
                        key={option}
                        value={option}
                        className="min-h-11"
                      >
                        <span aria-hidden="true" className="mr-2">
                          {AVAILABILITY_META[option].symbol}
                        </span>
                        {AVAILABILITY_META[option].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </li>
          ))}
        </ul>
      </SectionCard>

      <p className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        Solo puedes gestionar jugadores de tu propia plantilla ({
          stats.size
        }{" "}
        jugadores). El motor de reglas impide cualquier operación que rompa el
        reglamento del torneo y registra cada cambio en la auditoría.
      </p>
    </div>
  );
}
