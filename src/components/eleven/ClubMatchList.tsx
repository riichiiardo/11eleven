import { useState } from "react";
import {
  FORMATIONS,
  playerPositions,
  type Lineup,
  type SquadPlayerView,
} from "@/domain/rulesEngine";
import { searchKey } from "@/lib/club-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OvrBadge } from "./PlayerBits";

type Props = {
  squad: SquadPlayerView[];
  lineup: Lineup;
  bench: string[];
  onSelect: (player: SquadPlayerView) => void;
};

export function ClubMatchList({ squad, lineup, bench, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const term = searchKey(query);
  const available = new Map(
    squad.map((player) => [String(player.playerId), player]),
  );
  // Resolve the saved slots before the bench. A stale ID must never count twice.
  function take(id: string) {
    const player = available.get(id);
    available.delete(id);
    return player;
  }
  const starters = FORMATIONS[lineup.formation].slots.map((slot) => {
    const saved = lineup.slots.find((item) => item.slotId === slot.id);
    return {
      position: slot.role ?? slot.label,
      player: take(saved?.playerId ?? ""),
    };
  });
  const substitutes = bench.flatMap((id) => take(id) ?? []);
  const reserves = [...available.values()];
  const matches = (player: SquadPlayerView) =>
    searchKey(player.name).includes(term);
  const count = squad.filter(matches).length;

  function row(player: SquadPlayerView, position: string) {
    return (
      <li key={player.squadPlayerId}>
        <button
          type="button"
          onClick={() => onSelect(player)}
          className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent focus-visible:outline-offset-[-2px]"
        >
          <span className="min-w-10 text-xs font-bold text-muted-foreground">
            {position}
          </span>
          <span className="min-w-0 flex-1 break-words text-sm font-semibold">
            {player.name}
          </span>
          <span className="text-xs text-muted-foreground">
            {player.age} años
          </span>
          <OvrBadge ovr={player.ovr} />
        </button>
      </li>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Buscar jugador en la convocatoria"
          className="min-h-11 w-full sm:flex-1"
          placeholder="Buscar jugador por nombre"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span role="status" className="text-sm text-muted-foreground">
          {count
            ? `${count} de ${squad.length} jugadores`
            : "Sin coincidencias"}
        </span>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={!query}
          onClick={() => setQuery("")}
        >
          Limpiar búsqueda
        </Button>
      </div>
      {!term && (
        <p className="text-xs text-muted-foreground">
          El once muestra la posición asignada. En el banquillo y la reserva se
          muestra la posición principal. Pulsa un nombre para ver su ficha.
        </p>
      )}
      {starters.some((item) =>
        item.player ? matches(item.player) : !term,
      ) && (
        <section
          aria-label="Titulares"
          className="overflow-hidden rounded-lg border"
        >
          <h3 className="bg-primary/10 px-3 py-2 text-sm font-bold">
            Titulares · {starters.filter((item) => item.player).length} de{" "}
            {starters.length}
          </h3>
          <ul className="divide-y">
            {starters.map(({ player, position }, index) =>
              player ? (
                matches(player) && row(player, position)
              ) : (
                <li key={index} className="p-3 text-sm text-muted-foreground">
                  {position} · Vacante
                </li>
              ),
            )}
          </ul>
        </section>
      )}
      {[
        { label: "Suplentes", players: substitutes },
        { label: "Reservas", players: reserves },
      ].map(({ label, players }) => {
        const filtered = players.filter(matches);
        if (term && !filtered.length) return null;
        return (
          <section
            key={label}
            aria-label={label}
            className="overflow-hidden rounded-lg border"
          >
            <h3 className="bg-muted px-3 py-2 text-sm font-bold">
              {label} · {players.length}
            </h3>
            {filtered.length ? (
              <ul className="divide-y">
                {filtered.map((player) =>
                  row(player, playerPositions(player)[0]),
                )}
              </ul>
            ) : (
              <p className="p-3 text-sm text-muted-foreground">
                Sin jugadores en este grupo.
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
