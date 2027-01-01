import { CycleBoard } from "@/components/eleven/CycleBoard";
import { useCompetitionChoice } from "@/hooks/use-competition-choice";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CalendarClock, ClipboardList, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Crest, ClubName } from "@/components/eleven/Crest";
import { Countdown, SectionCard } from "@/components/eleven/SectionCard";
import { MatchCard } from "@/components/eleven/MatchBits";
import type { AppStateView, MarketOverviewView, MyAction } from "@/domain/appTypes";
import { competitionLabel } from "@/domain/display-format";
import { isFormationCode } from "@/domain/rulesEngine";
import { rpc } from "@/infrastructure/supabase/client";
import { evaluateCompetitionLineup, type CompetitionFormation } from "@/lib/competition-lineup";
import { useScopedRead } from "@/services/backend/use-scoped-read";
import { DashboardUnavailable } from "./DashboardUnavailable";
import { useCompetitionArchive, useDashboardState } from "./use-dashboard-state";

function useClubCompetitions(clubId: string | undefined, tournamentId: string | undefined) {
  const [result, setResult] = useState<{
    clubId: string;
    tournamentId: string;
    rows: CompetitionFormation[] | null;
  }>();

  useEffect(() => {
    if (!clubId || !tournamentId) return;
    let active = true;
    const save = (rows: CompetitionFormation[] | null) => {
      if (active) setResult({ clubId, tournamentId, rows });
    };
    void rpc<CompetitionFormation[]>("formation_competitions").then(save, () => save(null));
    return () => { active = false; };
  }, [clubId, tournamentId]);

  return result?.clubId === clubId && result?.tournamentId === tournamentId ? result?.rows : undefined;
}

function sameName(a: string, b: string) {
  return a.localeCompare(b, "es", { sensitivity: "base" }) === 0;
}

const kickoffDate = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "full",
  timeStyle: "short",
});

export default function Home({ state: directState }: { state?: AppStateView }) {
  const context = useDashboardState();
  const archive = useCompetitionArchive();
  const state = directState ?? context;
  const offers = useScopedRead<MarketOverviewView | null>("market.overview", state?.tournament?.id).data;
  const competitions = useClubCompetitions(state?.club?.id, state?.tournament?.id);
  const [selected, setSelection] = useCompetitionChoice(competitions, state?.club?.id, state?.tournament?.id);
  if (!state?.club || !state.tournament) return <DashboardUnavailable title="Inicio" />;
  const { club, tournament, competition } = state;
  const leagueName = competitionLabel(club.league ?? "");
  const leagueEntry = competitions?.find((entry) => sameName(competitionLabel(entry.name), leagueName));
  const useLeagueCalendar = Boolean(selected && selected.id === leagueEntry?.id);
  const next = useLeagueCalendar ? state.nextEvent : null;
  const fixture = useLeagueCalendar && competition.myMatch?.fixture.status !== "jugado"
    ? competition.myMatch?.fixture : undefined;
  const fixtureRival = fixture && (fixture.home.clubId === club.id ? fixture.away : fixture.home);
  const rivalName = next?.rivalName ?? fixtureRival?.name;
  const kickoff = next?.kickoffAt ?? fixture?.kickoffAt;
  const featured = selected && tournament.resultsVisible ? archive?.data?.find((entry) =>
    entry.id === selected.id || sameName(competitionLabel(entry.name), competitionLabel(selected.name)),
  ) : undefined;
  const position = featured?.standings.findIndex((row) => sameName(row.team, club.name)) ?? -1;
  const latest = featured?.matches.filter((match) => match.verified && (
    match.homeId === club.id || match.awayId === club.id ||
    sameName(match.home, club.name) || sameName(match.away, club.name)
  )).slice(-1)[0];
  const legacyPosition = tournament.resultsVisible && useLeagueCalendar ? competition.standings.find((row) => row.clubId === club.id) : undefined;
  const previousFixture = tournament.resultsVisible && useLeagueCalendar ? competition.previousMatch?.fixture : undefined;
  const lineup = selected?.lineup;
  const evaluation = lineup && isFormationCode(lineup.formation)
    ? evaluateCompetitionLineup(state, lineup, selected) : null;
  const lineupStatus = competitions === undefined ? "Comprobando el once…"
    : competitions === null ? "No se pudo comprobar el once"
    : !selected ? "Tu club aún no tiene competiciones asignadas"
    : !evaluation ? "Sin once guardado"
    : evaluation.valid ? "Once completo y válido"
    : evaluation.starters.length < 11 ? `${evaluation.starters.length}/11 titulares`
    : "Once pendiente de ajustes";
  const formationUrl = selected
    ? `/dashboard/formacion?competicion=${encodeURIComponent(selected.id)}`
    : "/dashboard/formacion";
  const received = offers?.received.filter((offer) => offer.canRespond).length ?? 0;
  const myDraftTurn = state.draft?.status === "en_curso" && state.draft.isMyTurn;
  const tasks: MyAction[] = [
    ...(myDraftTurn ? [{
      id: "my-draft-turn",
      tone: "warning" as const,
      title: "Es tu turno en el draft",
      description: "Revisa tu elección para esta ronda.",
      action: { label: "Abrir draft", to: "/dashboard/draft" },
    }] : []),
    ...(received ? [{
      id: "offers-to-answer",
      tone: "warning" as const,
      title: received === 1 ? "1 oferta por responder" : `${received} ofertas por responder`,
      description: "Revisa las ofertas recibidas.",
      action: { label: "Ver ofertas", to: "/dashboard/mercado/negociaciones?tab=recibidas" },
    }] : []),
    ...(state.actions ?? []).filter((item) =>
      !item.action.to.includes("/formacion") && (!received || !item.action.to.includes("/negociaciones")) &&
      (!myDraftTurn || !item.action.to.includes("/draft")),
    ),
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <CycleBoard mode="home" />
      <header
        className="rail-surface flex flex-wrap items-center justify-between gap-5 rounded-2xl border-l-4 px-5 py-5 text-white sm:px-7"
        style={{ borderLeftColor: club.colorPrimary }}
      >
        <div className="flex min-w-0 items-center gap-4">
          <Crest name={club.name} shortName={club.shortName ?? club.name} colors={[club.colorPrimary, club.colorSecondary]} crestUrl={club.crestUrl} size="lg" />
          <div className="min-w-0">
            <h1 aria-label={`Inicio de ${club.name}`} className="display break-words text-2xl sm:text-3xl">{club.name}</h1>
            <p className="mt-1 text-sm text-white/80">Temporada {tournament.season}</p>
          </div>
        </div>
        {selected && (
          <div className="grid w-full gap-1.5 sm:w-auto">
            <label htmlFor="home-competition" className="text-sm font-semibold">Competición</label>
            <select
              id="home-competition"
              value={selected.id}
              onChange={(event) => setSelection(event.target.value)}
              className="min-h-11 min-w-0 rounded-lg border bg-background px-3 pr-8 text-sm text-foreground sm:min-w-44"
            >
              {competitions?.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </div>
        )}
      </header>

      <nav aria-label="Accesos del club" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Plantilla", selected ? `/dashboard/club/plantilla?competicion=${encodeURIComponent(selected.id)}` : "/dashboard/club/plantilla"],
          ["Formación", formationUrl],
          ["Negociaciones", "/dashboard/mercado/negociaciones"],
          [myDraftTurn ? "Draft · Tu turno" : "Draft", "/dashboard/draft"],
        ].map(([label, to]) => (
          <Button key={to} asChild variant={label === "Formación" ? "default" : "outline"} className="min-h-11 min-w-0 px-1 text-sm">
            <Link to={to}>{label}</Link>
          </Button>
        ))}
      </nav>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SectionCard title={rivalName ? "Próximo partido" : latest || previousFixture ? "Último resultado" : "Partidos"} icon={CalendarClock} bodyClassName="space-y-4">
          {rivalName ? (
            <div className="flex flex-wrap items-center gap-3">
              <Crest
                name={rivalName}
                shortName={next?.rivalShortName ?? fixtureRival?.shortName ?? rivalName}
                colors={next?.rivalColors ?? fixtureRival?.colors ?? ["#334155", "#1e293b"]}
                size="lg"
              />
              <div className="min-w-0">
                <p className="display break-words text-xl">{rivalName}</p>
                <p className="text-sm text-muted-foreground">
                  {kickoff && Number.isFinite(kickoff) ? kickoffDate.format(kickoff) : "Fecha por confirmar"}
                </p>
              </div>
            </div>
          ) : latest ? (
            <p className="text-lg font-semibold"><ClubName name={latest.home} /> <span className="num">{latest.homeGoals}–{latest.awayGoals}</span> <ClubName name={latest.away} /></p>
          ) : previousFixture ? (
            <MatchCard fixture={previousFixture} highlightClubId={club.id} />
          ) : (
            <p className="text-sm text-muted-foreground">Aún no hay partidos programados ni resultados disponibles.</p>
          )}
          {!rivalName && (latest || previousFixture) && (
            <p className="text-sm text-muted-foreground">Próximo partido por programar.</p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 p-3">
            <div className="min-w-0">
              <p className="font-semibold">{lineupStatus}</p>
              {evaluation && !evaluation.valid && evaluation.starters.length === 11 && (
                <p className="text-sm text-muted-foreground">{evaluation.checks.find((check) => !check.passed)?.detail}</p>
              )}
              {next && !next.locked && (
                <p className="text-sm text-muted-foreground">Cierre de alineación · <Countdown target={next.lockAt} label="" compact /></p>
              )}
            </div>
            <Button asChild size="sm" className="min-h-11">
              <Link to={formationUrl}>{evaluation?.valid ? "Ver once" : "Revisar once"}</Link>
            </Button>
          </div>
        </SectionCard>

        <SectionCard title="Pendientes" icon={ClipboardList}>
          {tasks.length ? (
            <ul className="divide-y">
              {tasks.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-semibold">{task.title}</p>
                    <p className="text-sm text-muted-foreground">{task.description}</p>
                  </div>
                  <Button asChild size="sm" variant="outline" className="min-h-11">
                    <Link to={task.action.to}>{task.action.label}</Link>
                  </Button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No hay acciones pendientes.</p>}
        </SectionCard>
      </div>

      {tournament.resultsVisible && <SectionCard title="Mi temporada" icon={Trophy} action={{ label: "Ver resultados", to: "/dashboard/competicion" }}>
        {position >= 0 && featured ? (
          <p className="text-sm">Posición <strong>{position + 1}</strong> · <strong>{featured.standings[position].points}</strong> puntos</p>
        ) : legacyPosition ? (
          <p className="text-sm">Posición <strong>{legacyPosition.position}</strong> · <strong>{legacyPosition.points}</strong> puntos</p>
        ) : (
          <p className="text-sm text-muted-foreground">Aún no hay una posición de tu club disponible.</p>
        )}
        {rivalName && latest && (
          <p className="mt-2 text-sm text-muted-foreground">Último resultado · <ClubName name={latest.home} /> {latest.homeGoals}–{latest.awayGoals} <ClubName name={latest.away} /></p>
        )}
        {rivalName && !latest && previousFixture && (
          <div className="mt-2"><MatchCard fixture={previousFixture} highlightClubId={club.id} /></div>
        )}
      </SectionCard>}
    </div>
  );
}
