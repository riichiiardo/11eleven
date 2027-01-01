import { CycleBoard } from "@/components/eleven/CycleBoard";
import { useCompetitionChoice } from "@/hooks/use-competition-choice";
import { SoldPlayerDialog } from "@/components/eleven/SoldPlayerDialog";
import { AvailabilityWithdrawalDialog } from "@/components/eleven/AvailabilityWithdrawalDialog";
import { useState } from "react";
import type { AppStateView } from "@/domain/appTypes";
import { FC_VERSION, formatMoney, isFormationCode, playerPositions, type SquadPlayerView } from "@/domain/rulesEngine";
import { useNavigate, useSearchParams } from "react-router";
import { useDashboardState } from "./use-dashboard-state";
import PlayerStatus from "./PlayerStatus";
import { DashboardUnavailable } from "./DashboardUnavailable";
import { SectionCard } from "@/components/eleven/SectionCard";
import { PitchView } from "@/components/eleven/PitchView";
import { SquadTable } from "@/components/eleven/SquadTable";
import { GroupMeter } from "@/components/eleven/RuleCheckList";
import {
  OvrBadge,
  PlayerAvatar,
} from "@/components/eleven/PlayerBits";
import { PlayerDialog } from "@/components/eleven/PlayerDialog";
import { useClubFormations } from "@/hooks/use-club-formations";
import { useSquadActions } from "@/hooks/use-squad-actions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ClipboardList, Info, LayoutGrid, Shirt, Sparkles } from "lucide-react";

export default function Squad({ state: directState }: { state?: AppStateView }) {
  const contextState = useDashboardState();
  const state = directState ?? contextState;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab");
  const { saveAvailability, savingAvailability, pendingAvailability, confirmAvailability, cancelAvailability, pendingSale, cancelSale } = useSquadActions();
  const [selected, setSelected] = useState<SquadPlayerView | null>(null);
  const { options, error, retry } = useClubFormations(state?.club?.id, state?.tournament?.id);

  const [competition] = useCompetitionChoice(options, state?.club?.id, state?.tournament?.id, params.get("competicion"));
  if (!state) return <DashboardUnavailable title="Plantilla" />;

  const club = state.club;
  const rules = state.rules;
  const stats = state.stats;
  if (!club || !rules || !stats) return <DashboardUnavailable title="Plantilla" />;

  const limits = {
    GK: { min: rules.gkMin, max: rules.gkMax },
    DEF: { min: rules.defMin, max: rules.defMax },
    MID: { min: rules.midMin, max: rules.midMax },
    FWD: { min: rules.fwdMin, max: rules.fwdMax },
  };

  const saved = competition?.lineup;
  const lineup = saved && isFormationCode(saved.formation) ? saved : null;
  const byId = new Map(state.squad.map((player) => [String(player.playerId), player]));
  const starterIds = new Set(lineup?.slots.flatMap((slot) => slot.playerId ?? []));
  const starters = state.squad.filter((player) => starterIds.has(player.playerId));
  const bench = (competition?.bench ?? []).flatMap((id) => {
    const player = byId.get(id);
    return player && !starterIds.has(id) ? [player] : [];
  });
  const startersValue = starters.reduce((sum, player) => sum + player.value, 0);
  const formationUrl = competition
    ? `/dashboard/formacion?competicion=${encodeURIComponent(competition.id)}`
    : "/dashboard/formacion";

  const goToFormation = (player: SquadPlayerView) =>
    navigate(formationUrl, { state: { playerId: player.playerId } });

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5">
      <CycleBoard mode="squad" />
      {pendingSale ? <SoldPlayerDialog key={pendingSale.squadPlayerId} selection={pendingSale} onClose={cancelSale} /> : null}
      <AvailabilityWithdrawalDialog change={pendingAvailability} busy={savingAvailability} onCancel={cancelAvailability} onConfirm={confirmAvailability} />
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="display text-2xl">Plantilla</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {stats.size} jugadores · {formatMoney(stats.totalValue)} · OVR medio{" "}
            {stats.averageOvr} · edad media {stats.averageAge}
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Datos de origen: {FC_VERSION}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => navigate(formationUrl)}
          >
            <Shirt className="size-4" aria-hidden="true" />
            Formación y táctica
          </Button>
        </div>
      </header>

      <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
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

      <Tabs value={tab === "estados" || tab === "lista" ? tab : "campo"} onValueChange={(value) => {
        const next = new URLSearchParams(params);
        next.set("tab", value);
        setParams(next);
      }} className="flex flex-col gap-4">
        <TabsList className="self-start">
          <TabsTrigger value="campo" className="min-h-10">
            <LayoutGrid className="size-4" aria-hidden="true" />
            Vista campo
          </TabsTrigger>
          <TabsTrigger value="lista" className="min-h-10">
            <ClipboardList className="size-4" aria-hidden="true" />
            Lista completa
          </TabsTrigger>
          <TabsTrigger value="estados" className="min-h-10">Estados</TabsTrigger>
        </TabsList>
        <TabsContent value="estados"><PlayerStatus state={state} /></TabsContent>

        <TabsContent value="campo" className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <SectionCard title={competition ? `Once titular · ${competition.name}` : "Once titular"} icon={Shirt} accent="pitch" className="xl:col-span-2">
              {competition && (
                <label className="mb-3 grid gap-1 text-sm font-semibold sm:max-w-64">
                  Competición
                  <select
                    className="min-h-11 rounded-md border bg-background px-3"
                    value={competition.id}
                    onChange={(event) => {
                      const next = new URLSearchParams(params);
                      next.set("competicion", event.target.value);
                      setParams(next);
                    }}
                  >
                    {options?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
              )}
              {error ? (
                <div role="alert" className="space-y-2">
                  <p>No se pudieron cargar las formaciones. {error}</p>
                  <Button variant="outline" onClick={retry}>Reintentar</Button>
                </div>
              ) : !options ? (
                <p role="status">Cargando formaciones…</p>
              ) : lineup ? (
                <PitchView
                  formation={lineup.formation}
                  lineup={lineup}
                  squad={state.squad}
                  onSlotClick={() => navigate(formationUrl)}
                />
              ) : competition ? (
                <p className="text-sm text-muted-foreground">No hay una formación guardada para {competition.name}.</p>
              ) : (
                <p className="text-sm text-muted-foreground">Tu club aún no tiene competiciones habilitadas.</p>
              )}
              {lineup && <dl className="mt-4 grid grid-cols-3 gap-3 rounded-lg border bg-muted/30 p-3 text-sm">
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Valor del XI
                  </dt>
                  <dd className="num font-bold">{formatMoney(startersValue)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Titulares
                  </dt>
                  <dd className="num font-bold">{starters.length} / 11</dd>
                </div>
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Banquillo
                  </dt>
                  <dd className="num font-bold">{bench.length}</dd>
                </div>
              </dl>}
            </SectionCard>

            <SectionCard title="Banquillo" icon={ClipboardList}>
              <ul className="flex flex-col gap-2">
                {bench.map((player) => (
                  <li key={player.squadPlayerId}>
                    <button
                      type="button"
                      onClick={() => setSelected(player)}
                      className="flex w-full items-center gap-3 rounded-lg border p-2 text-left transition-colors hover:bg-accent"
                    >
                    <PlayerAvatar
                      name={player.name}
                      flag={player.flag}
                      nationality={player.nationality}
                      group={player.group}
                      size="xs"
                      photo={player.photo}
                    />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {player.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {playerPositions(player).join(", ")} · {formatMoney(player.value)}
                        </span>
                      </span>
                      <OvrBadge ovr={player.ovr} />
                    </button>
                  </li>
                ))}
                {options && bench.length === 0 ? (
                  <li className="text-sm text-muted-foreground">
                    No hay jugadores guardados en la banca de esta competición.
                  </li>
                ) : null}
              </ul>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="lista" className="flex flex-col gap-5">
          <SectionCard title="Todos los jugadores" icon={ClipboardList}>
            <SquadTable squad={state.squad} stats={stats} onSelect={setSelected} />
          </SectionCard>
          <p className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            La tabla muestra la situación de cada jugador en el mercado. Para cambiar el once
            titular usa la vista de formación: el motor de reglas valida cada posición antes de
            guardar.
          </p>
        </TabsContent>
      </Tabs>

      {tab !== "lista" && tab !== "estados" && (
        <SectionCard title="Todos los jugadores" icon={ClipboardList}>
          <SquadTable squad={state.squad} stats={stats} onSelect={setSelected} />
        </SectionCard>
      )}

      <PlayerDialog
        player={state.squad.find((player) => player.squadPlayerId === selected?.squadPlayerId) ?? selected}
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        saving={savingAvailability}
        assignLabel="Alinear en el XI"
        onAssign={goToFormation}
        onSaveAvailability={async (squadPlayerId, availability) => {
          if (!selected) return false;
          return saveAvailability(squadPlayerId, availability, selected.name);
        }}
      />
    </div>
  );
}
