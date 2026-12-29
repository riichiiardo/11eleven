import { useState } from "react";
import { Play, Radio, Search } from "lucide-react";
import {
  BROADCAST_COMPETITIONS,
  BROADCAST_RECORDINGS,
} from "@/domain/broadcast";
import { searchKey } from "@/lib/club-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const recordings = BROADCAST_RECORDINGS.map((video) => ({
  ...video,
  league:
    BROADCAST_COMPETITIONS.find((item) => item.slug === video.competition)
      ?.name ?? video.competition,
}));
const selectClass =
  "min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";

export function RecordingLibrary({
  selected,
  onPlay,
}: {
  selected: string;
  onPlay: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [competition, setCompetition] = useState("");
  const [round, setRound] = useState("");
  const pool = recordings.filter(
    (video) => !competition || video.competition === competition,
  );
  const rounds = Array.from(new Set(pool.map((video) => video.round))).sort(
    (a, b) => (b ?? 0) - (a ?? 0),
  );
  const term = searchKey(query);
  const results = pool.filter(
    (video) =>
      (!round || String(video.round) === round) &&
      searchKey(
        `${video.title} ${video.league} ${video.round === null ? "" : "Jornada " + video.round}`,
      ).includes(term),
  );
  return (
    <section
      aria-label="Archivo de grabaciones"
      className="card-soft min-w-0 space-y-4 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="display text-lg">Archivo de grabaciones</h2>
        <Button
          variant="outline"
          type="button"
          className="min-h-11"
          onClick={() => onPlay("live")}
        >
          <Radio aria-hidden="true" /> Directo del canal
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
        <label className="grid min-w-0 gap-1 text-sm font-semibold sm:col-span-2 lg:col-span-1">
          Buscar grabación
          <Input
            className="min-h-11"
            type="search"
            placeholder="Título, competición o jornada"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Competición
          <select
            className={selectClass}
            value={competition}
            onChange={(event) => {
              setCompetition(event.target.value);
              setRound("");
            }}
          >
            <option value="">Todas las competiciones</option>
            {BROADCAST_COMPETITIONS.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">
          Jornada o fase
          <select
            className={selectClass}
            value={round}
            onChange={(event) => setRound(event.target.value)}
          >
            <option value="">Todas las jornadas</option>
            {rounds.map((number) => (
              <option key={String(number)} value={String(number)}>
                {number === null ? "Sin jornada asignada" : `Jornada ${number}`}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <span role="status" className="text-sm text-muted-foreground">
          {results.length
            ? `${results.length} de ${recordings.length} grabaciones`
            : "Sin coincidencias"}
        </span>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          disabled={!query && !competition && !round}
          onClick={() => {
            setQuery("");
            setCompetition("");
            setRound("");
          }}
        >
          Limpiar filtros
        </Button>
      </div>
      {results.length ? (
        <ul className="grid gap-2 md:grid-cols-2">
          {results.map((video) => (
            <li key={video.id} className="min-w-0">
              <button
                type="button"
                aria-pressed={selected === video.id}
                onClick={() => onPlay(video.id)}
                className="flex min-h-14 w-full items-center gap-3 rounded-lg border p-3 text-left hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/10"
              >
                <Play
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words text-sm font-semibold">
                  {video.title}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {video.league} · {video.duration}
                  </span>
                </span>
                {selected === video.id && (
                  <span className="text-xs font-medium text-primary">
                    En pantalla
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex gap-2 py-3 text-sm text-muted-foreground">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          Prueba otra jornada o limpia los filtros.
        </p>
      )}
    </section>
  );
}
