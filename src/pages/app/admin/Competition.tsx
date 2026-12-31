import { Crest, ClubName } from "@/components/eleven/Crest";
import { useVerifiedSeason } from "../use-dashboard-state";
import { useState } from "react";
import type { AdminOverviewView } from "@/domain/appTypes";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, ScrollText } from "lucide-react";
import { useCompetitionActions } from "@/hooks/use-competition-actions";
import { MatchCard, StandingsTable } from "@/components/eleven/MatchBits";
import { RefreshCw, Swords, Trophy } from "lucide-react";
import { ResultReportButton } from "@/components/eleven/admin/ResultReportDialog";

import { MetricCard } from "./MetricCard";

/**
 * Competition control: the "modo árbitro" for the calendar. The admin sees
 * the current matchday, its fixtures and closes it — the engine resolves
 * every match from the saved lineups and advances the tournament.
 */
export function CompetitionPanel({
  overview,
}: {
  overview: AdminOverviewView;
}) {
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
          <MetricCard
            label="Competición"
            value={verifiedSeason.name}
            hint={verifiedSeason.season}
          />
          <MetricCard
            label="Última jornada verificada"
            value={String(verifiedSeason.round ?? "—")}
          />
          <MetricCard
            label="Partidos verificados"
            value={String(verifiedSeason.matches)}
          />
          <MetricCard
            label="Líder"
            value={verifiedSeason.leader ? <ClubName name={verifiedSeason.leader.team} /> : "—"}
            hint={
              verifiedSeason.leader
                ? `${verifiedSeason.leader.points} pts`
                : undefined
            }
          />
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
            value={leader ? (
              <span className="inline-flex items-center gap-1.5">
                <Crest name={leader.clubName} size="xs" />
                {leader.clubShortName}
              </span>
            ) : "—"}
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
                Al cerrar la jornada, cada partido se resuelve con los 11
                titulares guardados en la Formación de cada club (snapshot
                auditable: los fichajes posteriores no reescriben resultados).
                La tabla se recalcula y la siguiente jornada pasa a estar en
                curso.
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
                  onClick={() =>
                    void closeMatchday(competition.currentMatchday)
                  }
                  disabled={busy || !competition.available}
                  className="min-h-10"
                >
                  {busy ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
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
              jugador, tarjetas amarillas y rojas por jugador, y los lesionados
              con el número de jornadas que estarán de baja. La tabla del torneo
              se actualiza al instante y todo queda en la auditoría.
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
                      {fixture.homeGoals !== null &&
                      fixture.awayGoals !== null ? (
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
                        <span className="shrink-0 text-xs text-muted-foreground">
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
                Esta jornada todavía no tiene partidos: genera el calendario
                desde «Sincronizar calendario».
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
