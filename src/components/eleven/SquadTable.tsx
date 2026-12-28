import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  AVAILABILITY_META,
  formatMoney,
  playerPositions,
  type SquadPlayerView,
  type SquadStats,
} from "@/domain/rulesEngine";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { GroupMeter } from "./RuleCheckList";
import {
  AvailabilityBadge,
  OvrBadge,
  PlayerAvatar,
  PositionPill,
} from "./PlayerBits";
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronRight } from "lucide-react";

const columns = [
  { key: "number", label: "#", className: "w-10 text-center" },
  { key: "name", label: "Jugador", className: "text-left" },
  { key: "primary", label: "Principal", className: "text-center" },
  { key: "secondary", label: "Secundarias", className: "min-w-28 text-center" },
  { key: "nationality", label: "Nacionalidad", className: "text-left" },
  { key: "ovr", label: "OVR", className: "w-16 text-center" },
  { key: "age", label: "Edad", className: "w-16 text-center" },
  { key: "value", label: "Valor", className: "w-24 text-right" },
  { key: "status", label: "Estado", className: "min-w-[150px]" },
] as const;

type SortKey = (typeof columns)[number]["key"];
const collator = new Intl.Collator("es", {
  sensitivity: "base",
  numeric: true,
});

export function SquadTable({
  squad,
  stats,
  onSelect,
  selectLabel = "Ver ficha",
  className,
}: {
  squad: SquadPlayerView[];
  stats: SquadStats;
  onSelect?: (player: SquadPlayerView) => void;
  selectLabel?: string;
  className?: string;
}) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({
    key: "number",
    ascending: true,
  });
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState("");
  const [status, setStatus] = useState("");
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const term = normalize(query.trim());
  const rows = squad.map((player, index) => {
    const [primary, ...secondary] = playerPositions(player);
    const values: Record<SortKey, string | number> = {
      number: index + 1,
      name: player.name,
      primary,
      secondary: secondary.join(", "),
      nationality: player.nationality,
      ovr: player.ovr,
      age: player.age,
      value: player.value,
      status:
        AVAILABILITY_META[player.availability]?.label ?? player.availability,
    };
    return { player, number: index + 1, primary, secondary, values };
  });
  const positions = [...new Set(rows.flatMap(row => [row.primary, ...row.secondary]))].sort(collator.compare);
  const statuses = [...new Set(rows.map(row => String(row.values.status)))].sort(collator.compare);
  const visible = rows.filter(row =>
    (!term || normalize(row.player.name + " " + row.player.nationality).includes(term)) &&
    (!position || row.primary === position || row.secondary.includes(position)) &&
    (!status || row.values.status === status)
  );
  visible.sort((a, b) => {
    const left = a.values[sort.key];
    const right = b.values[sort.key];
    const comparison =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : collator.compare(String(left), String(right));
    return comparison * (sort.ascending ? 1 : -1) || a.number - b.number;
  });

  return (
    <div className={cn("overflow-hidden rounded-lg border", className)}>
      <div className="grid gap-3 border-b bg-muted/30 p-3 sm:grid-cols-3">
        <label className="text-sm font-medium">Nombre o nacionalidad
          <input type="search" className="mt-1 block min-h-11 w-full rounded-md border bg-background px-3" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <label className="text-sm font-medium">Posición principal o secundaria
          <select className="mt-1 block min-h-11 w-full rounded-md border bg-background px-3" value={position} onChange={e => setPosition(e.target.value)}>
            <option value="">Todas las posiciones</option>
            {positions.map(pos => <option key={pos}>{pos}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Estado del jugador
          <select className="mt-1 block min-h-11 w-full rounded-md border bg-background px-3" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">Todos los estados</option>
            {statuses.map(label => <option key={label}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
        <span role="status">{visible.length} de {squad.length} jugadores</span>
        <Button variant="ghost" disabled={!query && !position && !status} onClick={() => {
          setQuery("");
          setPosition("");
          setStatus("");
        }}>Limpiar filtros</Button>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {columns.map(({ key, label, className }) => {
                const active = sort.key === key;
                const Icon = active
                  ? sort.ascending
                    ? ArrowUp
                    : ArrowDown
                  : ArrowDownUp;
                return (
                  <TableHead
                    key={key}
                    className={className}
                    aria-sort={
                      active
                        ? sort.ascending
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="px-1"
                      aria-label={
                        key === "number" ? "Ordenar por número" : undefined
                      }
                      onClick={() =>
                        setSort((previous) => ({
                          key,
                          ascending:
                            previous.key !== key || !previous.ascending,
                        }))
                      }
                    >
                      {label}
                      <Icon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </TableHead>
                );
              })}
              <TableHead className="w-24 text-right">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map(({ player, number, primary, secondary }) => (
              <TableRow key={player.squadPlayerId}>
                <TableCell className="num text-center text-xs text-muted-foreground">
                  {number}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <PlayerAvatar
                      name={player.name}
                      flag={player.flag}
                      nationality={player.nationality}
                      group={player.group}
                      size="xs"
                      photo={player.photo}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {player.name}
                      </p>
                      {onSelect && <button aria-label={`Abrir ficha de ${player.name}`} className="min-h-11 text-sm text-primary underline md:hidden" onClick={() => onSelect(player)}>{selectLabel}</button>}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-center">
                  <PositionPill position={primary} group={player.group} />
                </TableCell>
                <TableCell className="text-center">
                  {secondary.length ? (
                    <div className="flex flex-wrap justify-center gap-1">
                      {secondary.map((position) => (
                        <PositionPill
                          key={position}
                          position={position}
                          group={player.group}
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Sin secundarias
                    </span>
                  )}
                </TableCell>
                <TableCell>{player.nationality}</TableCell>
                <TableCell className="text-center">
                  <span className="inline-flex items-center gap-1">
                    <OvrBadge ovr={player.ovr} />
                    {player.ovrDelta ? (
                      player.ovrDelta > 0 ? (
                        <ArrowUp
                          className="size-3.5 text-emerald-600"
                          aria-label={`Subió ${player.ovrDelta}`}
                        />
                      ) : (
                        <ArrowDown
                          className="size-3.5 text-red-600"
                          aria-label={`Bajó ${Math.abs(player.ovrDelta)}`}
                        />
                      )
                    ) : null}
                  </span>
                </TableCell>
                <TableCell className="num text-center">{player.age}</TableCell>
                <TableCell className="num text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    {formatMoney(player.value)}
                    {player.valueDelta ? (
                      player.valueDelta > 0 ? (
                        <ArrowUp
                          className="size-3.5 text-emerald-600"
                          aria-label="Valor aumentó"
                        />
                      ) : (
                        <ArrowDown
                          className="size-3.5 text-red-600"
                          aria-label="Valor bajó"
                        />
                      )
                    ) : null}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Inicial: {formatMoney(player.initialValue ?? player.value)}
                  </span>
                </TableCell>
                <TableCell>
                  <AvailabilityBadge
                    availability={player.availability}
                    soldToClubName={player.soldToClubName}
                  />
                </TableCell>
                <TableCell className="text-right">
                  {onSelect ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="hidden min-h-9 md:inline-flex"
                      onClick={() => onSelect(player)}
                    >
                      {selectLabel}
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={5}
                className="text-xs font-semibold uppercase tracking-wide"
              >
                Valor total del club
              </TableCell>
              <TableCell colSpan={2} className="num text-left font-semibold">
                {formatMoney(stats.totalValue)}
              </TableCell>
              <TableCell className="num text-right font-semibold">
                {stats.size} jugadores
              </TableCell>
              <TableCell className="num text-xs text-muted-foreground">
                Edad media {stats.averageAge} · OVR medio {stats.averageOvr}
              </TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
    </div>
  );
}

export function SquadShapeRow({
  stats,
  limits,
  className,
}: {
  stats: SquadStats;
  limits: Record<"GK" | "DEF" | "MID" | "FWD", { min: number; max: number }>;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
      {(["GK", "DEF", "MID", "FWD"] as const).map((group) => (
        <GroupMeter
          key={group}
          group={group}
          count={stats.groupCounts[group]}
          min={limits[group].min}
          max={limits[group].max}
        />
      ))}
    </div>
  );
}
