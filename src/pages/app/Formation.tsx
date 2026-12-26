import { useCompetitionChoice } from "@/hooks/use-competition-choice";
import { SquadTactics } from "@/components/eleven/SquadTactics";
import { FormationPicker } from "@/components/eleven/FormationPicker";
import { useEffect, useMemo, useState } from "react";
import { rpc } from "@/infrastructure/supabase/client";
import type { AppStateView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import {
  FORMATIONS,
  formatMoney,
  remapLineup,
  autoLineup,
  canOccupySlot,
  POSITION_LABEL,
  playerPositions,
  type FormationCode,
  type Lineup,
} from "@/domain/rulesEngine";
import { useMutation } from "@/services/backend/react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";
import { useLocation, useSearchParams } from "react-router";
import { useDashboardState } from "./use-dashboard-state";
import { DashboardUnavailable } from "./DashboardUnavailable";
import { evaluateCompetitionLineup, seasonLineupWarnings, type CompetitionFormation } from "@/lib/competition-lineup";
import { SectionCard } from "@/components/eleven/SectionCard";
import { PitchView } from "@/components/eleven/PitchView";
import { RuleCheckList } from "@/components/eleven/RuleCheckList";
import {
  OvrBadge,
  PlayerAvatar,
  PositionPill,
} from "@/components/eleven/PlayerBits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Check,
  Loader2,
  RotateCcw,
  Search,
  Shirt,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const EMPTY_SQUAD: AppStateView["squad"] = [];

export default function Formation({
  state: directState,
  competitions,
}: {
  state?: AppStateView;
  competitions?: CompetitionFormation[];
}) {
  const contextState = useDashboardState();
  const state = directState ?? contextState;
  if (!state?.club) return <DashboardUnavailable title="Formación" />;
  return (
    <CompetitionNavigator
      key={state.club.id}
      state={state}
      initialOptions={competitions}
    />
  );
}

function CompetitionNavigator({
  state,
  initialOptions,
}: {
  state: AppStateView;
  initialOptions?: CompetitionFormation[];
}) {
  const [options, setOptions] = useState<CompetitionFormation[] | undefined>(
    initialOptions,
  );
  const [error, setError] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [competition] = useCompetitionChoice(options, state.club?.id, state.tournament?.id, searchParams.get("competicion"));
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [benchDrafts, setBenchDrafts] = useState<Record<string, string[] | null>>({});
  const [drafts, setDrafts] = useState<Record<string, Lineup | null>>({});
  useEffect(() => {
    if (initialOptions) return;
    let active = true;
    rpc<CompetitionFormation[]>("formation_competitions")
      .then((rows) => {
        if (active) {
          setOptions(rows);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [attempt, initialOptions]);
  if (error)
    return (
      <SectionCard title="Formación">
        <p role="alert">{error}</p>
        <Button
          onClick={() => {
            setError("");
            retry((n) => n + 1);
          }}
        >
          Reintentar
        </Button>
      </SectionCard>
    );
  if (!options) return <p role="status">Cargando competiciones…</p>;
  if (!options.length)
    return (
      <SectionCard title="Formación">
        <p>
          Tu club aún no está inscrito en ninguna competición. La administración
          puede asignarlas desde Plantillas.
        </p>
      </SectionCard>
    );
  const key = competition?.id ?? "";
  return (
    <>
      {competition && (
        <div className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
          <label className="flex flex-wrap items-center gap-3">
            Competición
            <select
              className="rounded-md border bg-background p-2"
              value={key}
              disabled={busy}
              onChange={(event) => {
                const next = new URLSearchParams(searchParams);
                next.set("competicion", event.target.value);
                setSearchParams(next, { replace: true });
              }}
            >
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <FormationEditor
        key={key}
        state={state}
        competition={competition}
        allCompetitions={options}
        draft={drafts[key] ?? null}
        setDraft={(lineup) =>
          setDrafts((previous) => ({ ...previous, [key]: lineup }))
        }
        benchDraft={benchDrafts[key] ?? null}
        setBenchDraft={(bench) =>
          setBenchDrafts((previous) => ({ ...previous, [key]: bench }))
        }
        busy={busy}
        setBusy={setBusy}
        onSaved={(lineup, bench) =>
          setOptions((previous) =>
            previous?.map((item) =>
              item.id === key ? { ...item, lineup, bench } : item,
            ),
          )
        }
      />
    </>
  );
}

function FormationEditor({
  state,
  competition,
  allCompetitions,
  draft,
  setDraft,
  benchDraft,
  setBenchDraft,
  busy,
  setBusy,
  onSaved,
}: {
  state: AppStateView;
  competition?: CompetitionFormation;
  allCompetitions: CompetitionFormation[];
  draft: Lineup | null;
  setDraft: (lineup: Lineup | null) => void;
  benchDraft: string[] | null;
  setBenchDraft: (bench: string[] | null) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onSaved: (lineup: Lineup, bench: string[]) => void;
}) {
  const location = useLocation();
  const saveLineup = useMutation(api.squads.saveLineup);

  const saved = competition?.lineup;
  const serverLineup =
    saved && Object.prototype.hasOwnProperty.call(FORMATIONS, saved.formation)
      ? saved
      : state.lineup;
  // "Alinear en el XI" from the squad page arrives with the player pre-selected.
  const incomingPlayerId =
    (location.state as { playerId?: string } | null)?.playerId ?? null;
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(
    incomingPlayerId,
  );
  const [query, setQuery] = useState("");

  const lineup = draft ?? serverLineup;
  const squad = state.squad ?? EMPTY_SQUAD;
  const evaluation = useMemo(
    () => lineup ? evaluateCompetitionLineup(state, lineup, competition) : null,
    [state, lineup, competition],
  );

  const seasonWarnings = lineup ? seasonLineupWarnings(state, lineup, allCompetitions, competition) : [];

  const assignedIds = new Set(
    (lineup?.slots ?? [])
      .map((slot) => slot.playerId)
      .filter((id): id is string => Boolean(id)),
  );
  const selectedPlayer =
    squad.find((player) => player.playerId === selectedPlayerId) ?? null;
  const available = squad
    .filter((player) => !assignedIds.has(player.playerId as string))
    .sort((a, b) => b.ovr - a.ovr);

  const picked = benchDraft ?? competition?.bench ?? [];
  const bench = picked.flatMap((id) => available.filter((player) => player.playerId === id));
  const benchIds = bench.map((player) => player.playerId as string);
  const reserves = available.filter((player) => !benchIds.includes(player.playerId as string));
  const benchDirty = benchDraft !== null;

  const filteredReserves = reserves.filter((player) => {
    const term = query.trim().toLowerCase();
    if (!term) return true;
    return (
      player.name.toLowerCase().includes(term) ||
      player.position.toLowerCase().includes(term) ||
      player.positions?.some(position => position.toLowerCase().includes(term)) ||
      player.nationality.toLowerCase().includes(term)
    );
  });

  if (!state || !lineup || !evaluation || !state.club)
    return <DashboardUnavailable title="Formación" />;

  const definition = FORMATIONS[lineup.formation];
  const formationChanged = draft
    ? draft.formation !== serverLineup?.formation
    : false;
  const isDirty = Boolean(draft);

  const highlight = selectedPlayer
    ? {
        valid: new Set(
          definition.slots
            .filter((slot) => canOccupySlot(selectedPlayer, slot))
            .map((slot) => slot.id),
        ),
        invalid: new Set(
          definition.slots
            .filter((slot) => !canOccupySlot(selectedPlayer, slot))
            .map((slot) => slot.id),
        ),
      }
    : undefined;

  const assignToSlot = (slotId: string) => {
    if (!selectedPlayer) return;
    const slot = definition.slots.find((item) => item.id === slotId);
    if (!slot) return;
    if (!canOccupySlot(selectedPlayer, slot)) {
      toast.error("Posición incompatible", {
        description: `${selectedPlayer.name} (${selectedPlayer.positions?.join(", ") || selectedPlayer.position}) no puede ocupar ${slot.role ?? POSITION_LABEL[slot.label]} en esta formación.`,
      });
      return;
    }
    const nextSlots = definition.slots.map((item) => {
      const current =
        lineup.slots.find((entry) => entry.slotId === item.id)?.playerId ??
        null;
      if (item.id === slotId)
        return { slotId: item.id, playerId: selectedPlayer.playerId };
      if (current === selectedPlayer.playerId)
        return { slotId: item.id, playerId: null };
      return { slotId: item.id, playerId: current };
    });
    setDraft({ formation: lineup.formation, slots: nextSlots });
    setSelectedPlayerId(null);
  };

  const handleSlotClick = (slotId: string) => {
    if (selectedPlayer) {
      assignToSlot(slotId);
      return;
    }
    const playerId =
      lineup.slots.find((slot) => slot.slotId === slotId)?.playerId ?? null;
    if (playerId) {
      setSelectedPlayerId(playerId);
    } else {
      toast.info("Elige primero un jugador", {
        description:
          "Selecciona un jugador del banquillo y después la posición donde quieres alinearlo.",
      });
    }
  };

  const removeFromLineup = (playerId: string) => {
    setDraft({
      formation: lineup.formation,
      slots: lineup.slots.map((slot) =>
        slot.playerId === playerId
          ? { slotId: slot.slotId, playerId: null }
          : slot,
      ),
    });
    setSelectedPlayerId(null);
  };

  const changeFormation = (code: FormationCode) => {
    setDraft(remapLineup(squad, code, lineup));
    setSelectedPlayerId(null);
  };

  /** "Automática": descarta cualquier cambio de esquema pendiente y deja el once tal cual. */
  const keepAutomaticFormation = () => {
    setDraft(null);
    setSelectedPlayerId(null);
  };

  const runAuto = () => {
    setDraft(autoLineup(squad, lineup.formation));
    setSelectedPlayerId(null);
    toast.info("Once propuesto por el motor", {
      description:
        "Se alinean los jugadores con mayor OVR en cada posición. Revísalo y guarda para confirmar.",
    });
  };

  const save = async (next: Lineup) => {
    if (competition) {
      const nextStarters = new Set(next.slots.map((slot) => slot.playerId));
      const nextBench = benchIds.filter((id) => !nextStarters.has(id));
      await rpc("save_competition_match_squad", {
        p_competition: competition.id,
        p_formation: next.formation,
        p_slots: next.slots,
        p_bench: nextBench,
      });
      onSaved(next, nextBench);
      setBenchDraft(null);
    } else await saveLineup(next);
  };
  const persist = async () => {
    setBusy(true);
    try {
      await save(lineup);
      setDraft(null);
      toast.success("Alineación guardada", {
        description: `${definition.label} · ${evaluation.starters.length} titulares verificados por el motor de reglas.`,
      });
    } catch (cause) {
      toast.error("No se pudo guardar la alineación", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  const persistAuto = async () => {
    setBusy(true);
    try {
      await save(autoLineup(squad, lineup.formation));
      setDraft(null);
      toast.success("Alineación automática aplicada", {
        description:
          "El motor eligió el mejor once posible y lo validó contra las reglas.",
      });
    } catch (cause) {
      toast.error("No se pudo aplicar la alineación automática", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-2">
      <header className="flex flex-col gap-1 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-2xl">Formación y táctica</h1>
          <p className="text-sm text-muted-foreground">Elige un jugador y toca su posición en el campo.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isDirty ? (
            <Badge className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300">
              Cambios sin guardar
            </Badge>
          ) : (
            <Badge className="border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <Check className="size-3" aria-hidden="true" />
              Once guardado
            </Badge>
          )}
          {isDirty ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setDraft(null);
                setSelectedPlayerId(null);
              }}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Descartar
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={runAuto}
          >
            <Wand2 className="size-4" aria-hidden="true" />
            Proponer once
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={busy}
            onClick={persistAuto}
            title="Aplica y guarda directamente el once propuesto por el motor"
          >
            Generar y guardar once
          </Button>
        </div>
      </header>

      <details className="rounded-xl border bg-card">
        <summary className="cursor-pointer p-3 font-semibold">Esquema táctico · {definition.label} · Cambiar formación</summary>
        <div className="px-3 pb-3">
        <FormationPicker
          formation={lineup.formation}
          onChange={changeFormation}
          disabled={busy}
          onRestore={keepAutomaticFormation}
          canRestore={isDirty}
        />
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          {definition.description}
          {formationChanged
            ? " Al cambiar de esquema el motor recoloca a los jugadores compatibles y deja libres las posiciones que nadie puede cubrir."
            : ""}
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Selecciona un dibujo, revisa el once y pulsa Guardar para confirmarlo.
        </p>
      </div>
      </details>

      {competition && (
        <details className="rounded-xl border bg-card">
          <summary className="cursor-pointer p-3 font-semibold">Código e instrucciones · {competition.name}</summary>
        <SquadTactics
          key={`${state.club.id}:${competition.id}`}
          clubId={state.club.id}
          competition={competition}
        />
        </details>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-2">
          <SectionCard
            title="Pizarra"
            icon={Shirt}
            accent="pitch"
            action={{ label: "Ver plantilla", to: "/dashboard/club/plantilla" }}
          >
            {selectedPlayer ? (
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-brand/30 bg-brand/[0.06] p-3">
                <PlayerAvatar
                  name={selectedPlayer.name}
                  flag={selectedPlayer.flag}
                  nationality={selectedPlayer.nationality}
                  group={selectedPlayer.group}
                  size="sm"
                  photo={selectedPlayer.photo}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    Colocando a {selectedPlayer.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {playerPositions(selectedPlayer).join(", ")}
                    {selectedPlayer.age > 0 && ` · ${selectedPlayer.age} años`} · OVR{" "}
                    {selectedPlayer.ovr} · posiciones resaltadas compatibles
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-9"
                  onClick={() => setSelectedPlayerId(null)}
                >
                  <X className="size-3.5" aria-hidden="true" />
                  Cancelar
                </Button>
                {assignedIds.has(selectedPlayer.playerId as string) ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9"
                    onClick={() =>
                      removeFromLineup(selectedPlayer.playerId as string)
                    }
                  >
                    Quitar del once
                  </Button>
                ) : null}
              </div>
            ) : (
              <p className="mb-3 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                Selecciona una posición ocupada para editar a ese jugador, o
                elige un jugador en el panel derecho para colocarlo en el campo.
              </p>
            )}

            <PitchView
              formation={lineup.formation}
              lineup={lineup}
              squad={squad}
              mode="edit"
              showAge
              highlight={highlight}
              onSlotClick={handleSlotClick}
            />
          </SectionCard>
        </div>

        <div className="flex flex-col gap-5">
          <SectionCard title="Validación en vivo" icon={Sparkles}>
            <div className="mb-3 rounded-lg border p-3">
              <p className="display text-sm">
                {evaluation.valid
                  ? seasonWarnings.length ? "Alineación con incumplimientos" : "Alineación válida"
                  : "Alineación incompleta"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {evaluation.valid
                  ? seasonWarnings.length ? "Puedes guardar el once. Revisa los avisos antes de jugar." : "Puedes guardar: el once cumple posición, cupos y reglas del torneo."
                  : (evaluation.errors[0] ??
                    evaluation.checks.find((check) => !check.passed)?.detail ??
                    "Completa el once para poder guardar.")}
              </p>
            </div>
            {seasonWarnings.length > 0 && (
              <div role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
                <p className="font-semibold">El once incumple reglas que se revisarán para la multa al cierre de la competición.</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {seasonWarnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              </div>
            )}
            <RuleCheckList checks={evaluation.checks} />
            <Button
              type="button"
              className="mt-3 min-h-11 w-full"
              disabled={!evaluation.valid || (!isDirty && !benchDirty) || busy}
              onClick={persist}
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Guardando…
                </>
              ) : evaluation.valid ? (
                isDirty || benchDirty ? (
                  "Guardar formación"
                ) : (
                  "Sin cambios por guardar"
                )
              ) : (
                "Corrige los errores para guardar"
              )}
            </Button>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              El mismo motor valida en el servidor: si algo cambia mientras
              editas, la operación se rechaza con la explicación exacta.
            </p>
          </SectionCard>

          {[
            { id: "bench", title: `Banca (${bench.length}/7)`, players: bench },
            {
              id: "reserves",
              title: `Reservas (${reserves.length})`,
              players: filteredReserves,
            },
          ].map(({ id, title, players }) => (
            <SectionCard
              key={id}
              title={title}
              icon={Shirt}
              bodyClassName="p-0"
            >
              {id === "reserves" && (
                <div className="border-b p-3">
                  <div className="relative">
                    <Search
                      className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Buscar reservas…"
                      aria-label="Buscar en reservas"
                      className="h-11 pl-9"
                    />
                  </div>
                </div>
              )}
              <ul className="scroll-thin max-h-[420px] divide-y overflow-y-auto">
                {players.map((player) => (
                  <li
                    key={player.squadPlayerId}
                    className="flex items-center gap-2 pr-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPlayerId(player.playerId as string)
                      }
                      aria-pressed={selectedPlayerId === player.playerId}
                      className={cn(
                        "flex min-h-14 min-w-0 flex-1 items-center gap-3 p-3 text-left transition-colors hover:bg-accent",
                        selectedPlayerId === player.playerId && "bg-primary/5",
                      )}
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
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                          {playerPositions(player).map((position) => (
                            <PositionPill key={position} position={position} group={player.group} />
                          ))}
                          {player.age > 0 && <span>{player.age} años</span>}
                          <span>{formatMoney(player.value)}</span>
                        </span>
                      </span>
                      <OvrBadge ovr={player.ovr} />
                    </button>
                    {competition && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={
                          busy ||
                          (bench.length >= 7 &&
                            !benchIds.includes(player.playerId as string))
                        }
                        aria-label={
                          benchIds.includes(player.playerId as string)
                            ? `Quitar a ${player.name} de la banca`
                            : `Añadir a ${player.name} a la banca`
                        }
                        onClick={() => {
                          const id = player.playerId as string;
                          setBenchDraft(
                            benchIds.includes(id)
                              ? benchIds.filter((entry) => entry !== id)
                              : [...benchIds, id],
                          );
                        }}
                      >
                        {benchIds.includes(player.playerId as string)
                          ? "Quitar de banca"
                          : "Añadir a banca"}
                      </Button>
                    )}
                  </li>
                ))}
                {players.length === 0 ? (
                  <li className="p-4 text-sm text-muted-foreground">
                    {id === "bench"
                      ? "Aún no hay suplentes seleccionados."
                      : "No hay reservas para mostrar."}
                  </li>
                ) : null}
              </ul>
            </SectionCard>
          ))}
        </div>
      </div>
    </div>
  );
}
