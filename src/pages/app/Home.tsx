import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  CalendarClock,
  ClipboardList,
  Handshake,
  ShoppingBag,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Countdown, SectionCard } from "@/components/eleven/SectionCard";
import { MatchCard } from "@/components/eleven/MatchBits";
import type { AppStateView, MyAction } from "@/domain/appTypes";
import { selectVerifiedCompetition } from "@/domain/competition-records";
import { FORMATIONS } from "@/domain/rulesEngine";
import { rpc } from "@/infrastructure/supabase/client";
import {
  evaluateCompetitionLineup,
  type CompetitionFormation,
} from "@/lib/competition-lineup";
import type { MarketOverviewView } from "@/domain/appTypes";
import { useScopedRead } from "@/services/backend/use-scoped-read";
import { DashboardUnavailable } from "./DashboardUnavailable";
import {
  useCompetitionArchive,
  useDashboardState,
} from "./use-dashboard-state";

function LineupStatus({ state }: { state: AppStateView }) {
  const clubId = state.club?.id;
  const [saved, setSaved] = useState<{
    clubId: string;
    rows: CompetitionFormation[] | null;
  }>();
  useEffect(() => {
    if (!clubId) return;
    let active = true;
    rpc<CompetitionFormation[]>("formation_competitions")
      .then((rows) => {
        if (active) setSaved({ clubId, rows });
      })
      .catch(() => {
        if (active) setSaved({ clubId, rows: null });
      });
    return () => {
      active = false;
    };
  }, [clubId]);

  if (!saved || saved.clubId !== clubId)
    return <p role="status">Comprobando los onces…</p>;
  if (!saved.rows)
    return (
      <p role="alert">
        No se pudieron comprobar los onces.{" "}
        <Link className="underline" to="/dashboard/formacion">
          Abrir Formación
        </Link>
      </p>
    );
  if (!saved.rows.length)
    return <p>Tu club aún no tiene competiciones asignadas.</p>;

  const rows = saved.rows
    .map((entry) => {
      const lineup = entry.lineup;
      const evaluation =
        lineup &&
        Object.prototype.hasOwnProperty.call(FORMATIONS, lineup.formation)
          ? evaluateCompetitionLineup(state, lineup, entry)
          : null;
      const missing =
        lineup && evaluation
          ? FORMATIONS[lineup.formation].slots
              .filter((slot) => {
                const id = lineup.slots.find(
                  (position) => position.slotId === slot.id,
                )?.playerId;
                return (
                  !id || !state.squad.some((player) => player.playerId === id)
                );
              })
              .map((slot) => slot.label)
          : [];
      return { entry, evaluation, missing };
    })
    .sort(
      (a, b) =>
        Number(Boolean(a.evaluation?.valid)) -
        Number(Boolean(b.evaluation?.valid)),
    );

  return (
    <details open={rows.some(({ evaluation }) => !evaluation?.valid)}>
      <summary className="min-h-9 cursor-pointer font-semibold">
        Onces por competición
      </summary>
      <ul className="divide-y">
        {rows.map(({ entry, evaluation, missing }) => (
          <li
            key={entry.id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <div>
              <p className="font-semibold">{entry.name}</p>
              <p className="text-sm text-muted-foreground">
                {!evaluation
                  ? "Sin once guardado"
                  : missing.length
                    ? `${evaluation.starters.length}/11 titulares. Falta: ${missing.join(", ")}.`
                    : evaluation.valid
                      ? "Once completo y válido"
                      : evaluation.checks.find((check) => !check.passed)
                          ?.detail}
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link
                to={`/dashboard/formacion?competicion=${encodeURIComponent(entry.id)}`}
              >
                {evaluation?.valid ? "Ver once" : "Revisar once"}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function Home({ state: directState }: { state?: AppStateView }) {
  const context = useDashboardState();
  const archive = useCompetitionArchive();
  const state = directState ?? context;
  const offers = useScopedRead<MarketOverviewView | null>("market.overview", state?.tournament?.id).data;

  if (!state) return <DashboardUnavailable title="Inicio" />;
  const { club, tournament, nextEvent, competition } = state;
  if (!club || !tournament) return <DashboardUnavailable title="Inicio" />;

  const received =
    offers?.received.filter((offer) => offer.canRespond).length ?? 0;
  const activeOffers =
    (offers?.received.length ?? 0) +
    (offers?.sent.length ?? 0) +
    (offers?.reserved.length ?? 0);
  const featured = selectVerifiedCompetition(archive?.data);
  const position =
    featured?.standings.findIndex(
      (row) =>
        row.team.localeCompare(club.name, "es", { sensitivity: "base" }) === 0,
    ) ?? -1;
  const latest = featured?.matches
    .filter(
      (match) =>
        match.verified &&
        [match.home, match.away].some(
          (name) =>
            name.localeCompare(club.name, "es", { sensitivity: "base" }) === 0,
        ),
    )
    .slice(-1)[0];
  const legacyPosition = competition.standings.find(
    (row) => row.clubId === club.id,
  );
  const tasks: MyAction[] = [
    ...(received
      ? [
          {
            id: "offers-to-answer",
            tone: "warning" as const,
            title: `${received} oferta(s) por responder`,
            description: "Revisa las ofertas recibidas.",
            action: {
              label: "Ver ofertas",
              to: "/dashboard/mercado/negociaciones?tab=recibidas",
            },
          },
        ]
      : []),
    ...(state.actions ?? []).filter(
      (item) =>
        !item.action.to.includes("/formacion") &&
        (!received || !item.action.to.includes("/negociaciones")),
    ),
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <header>
        <h1 className="display text-2xl">Inicio</h1>
        <p className="text-sm text-muted-foreground">
          {club.name} · Temporada {tournament.season}
        </p>
      </header>

      <SectionCard title="Ahora" icon={ClipboardList} bodyClassName="space-y-4">
        <LineupStatus state={state} />
        {nextEvent && !nextEvent.locked && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
            <CalendarClock className="size-4" aria-hidden="true" />
            <span>Cierre de alineación</span>
            <Countdown target={nextEvent.lockAt} label="" compact />
          </div>
        )}
        {tasks.slice(0, nextEvent && !nextEvent.locked ? 1 : 2).map((task) => (
          <div
            key={task.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
          >
            <div>
              <p className="font-semibold">{task.title}</p>
              <p className="text-sm text-muted-foreground">
                {task.description}
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link to={task.action.to}>{task.action.label}</Link>
            </Button>
          </div>
        ))}
      </SectionCard>

      <SectionCard
        title="Mi temporada"
        icon={Trophy}
        action={{ label: "Ver resultados", to: "/dashboard/competicion" }}
        bodyClassName="space-y-3"
      >
        {featured ? (
          <>
            <p className="font-semibold">{featured.name}</p>
            {position >= 0 && (
              <p className="text-sm">
                Posición {position + 1} · {featured.standings[position].points}{" "}
                puntos
              </p>
            )}
            {featured.standings[0] && (
              <p className="text-sm text-muted-foreground">
                Líder: {featured.standings[0].team} (
                {featured.standings[0].points} pts)
              </p>
            )}
            {latest && (
              <p className="text-sm">
                Último resultado · {latest.home} {latest.homeGoals}–
                {latest.awayGoals} {latest.away}
              </p>
            )}
          </>
        ) : (
          <>
            {legacyPosition && (
              <p className="text-sm">
                Posición {legacyPosition.position} · {legacyPosition.points}{" "}
                puntos
              </p>
            )}
            {competition.previousMatch && (
              <MatchCard
                fixture={competition.previousMatch.fixture}
                highlightClubId={club.id}
              />
            )}
          </>
        )}
        {nextEvent?.rivalName ? (
          <p className="text-sm">
            Próximo partido · {nextEvent.rivalName} ·{" "}
            {new Date(nextEvent.kickoffAt).toLocaleString("es-CO")}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Tu próximo partido aún no está programado.
          </p>
        )}
      </SectionCard>

      {tournament.marketOpen || activeOffers > 0 ? (
        <SectionCard
          title="Mercado"
          icon={ShoppingBag}
          action={{ label: "Explorar mercado", to: "/dashboard/mercado" }}
        >
          <p className="text-sm">
            {tournament.marketOpen ? "Ventana abierta" : "Ventana cerrada"} ·{" "}
            {activeOffers} negociación(es) activa(s)
          </p>
          {activeOffers > 0 && (
            <Link
              className="mt-2 inline-flex items-center gap-2 text-sm underline"
              to="/dashboard/mercado/negociaciones"
            >
              <Handshake className="size-4" aria-hidden="true" /> Gestionar
              negociaciones
            </Link>
          )}
        </SectionCard>
      ) : (
        <p className="text-sm text-muted-foreground">
          Mercado cerrado. Reapertura por confirmar.
        </p>
      )}
    </div>
  );
}
