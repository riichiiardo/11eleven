import { useCompetitionChoice } from "@/hooks/use-competition-choice";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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

import {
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
  const [targetSlot, setTargetSlot] = useState<string | null>(null);
  const [preview, setPreview] = useState<Lineup | null>(null);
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
    setDraft(replaceSlot(slotId, selectedPlayer.playerId));
    setSelectedPlayerId(null);
  };

  function replaceSlot(slotId: string, playerId: string): Lineup {
    return {
      formation: definition.code,
      slots: definition.slots.map(({ id }) => {
        const current = lineup?.slots.find(entry => entry.slotId === id)?.playerId ?? null;
        return { slotId: id, playerId: id === slotId ? playerId : current === playerId ? null : current };
      }),
    };
  }

  const handleSlotClick = (slotId: string) => {
    if (selectedPlayer) assignToSlot(slotId);
    else setTargetSlot(slotId);
  };

  const target = definition.slots.find(slot => slot.id === targetSlot);
  const outgoing = squad.find(player => player.playerId === lineup.slots.find(slot => slot.slotId === targetSlot)?.playerId);
  const candidates = target ? available.filter(player => canOccupySlot(player, target)) : [];
  const previewCheck = preview && evaluateCompetitionLineup(state, preview, competition);
  const previewWarnings = preview ? seasonLineupWarnings(state, preview, allCompetitions, competition) : [];
  const issues = evaluation.checks.filter(check => !check.passed);
  const dirty = isDirty || benchDirty;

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
    if (!preview || !previewCheck?.valid || busy) return;
    setBusy(true);
    try {
      await save(preview);
      setPreview(null);
      setSelectedPlayerId(null);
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
      <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-1 rounded-lg border bg-card p-2 text-xs shadow-sm">
        <button type="button" className="min-h-11 min-w-0 flex-1 text-left [overflow-wrap:anywhere]" onClick={() => document.getElementById("lineup-checks")?.scrollIntoView({ block: "center" })}>
          <strong>{competition?.name ?? "Formación"} · {evaluation.starters.length}/11 · Banca {bench.length}/7</strong>
          <span className="line-clamp-2 underline" aria-live="polite">
            {!evaluation.valid ? `Impide guardar: ${issues[0]?.detail ?? evaluation.errors[0] ?? "Revisa el once"}` :
              seasonWarnings.length ? `Puedes guardar · Riesgo de multa (${seasonWarnings.length})` : dirty ? "Cambios sin guardar" : "Once válido · Ver reglas"}
          </span>
        </button>
        <Button className="min-h-11" disabled={!evaluation.valid || !dirty || busy} onClick={persist}>
          {busy ? "Guardando…" : dirty ? "Guardar formación" : "Sin cambios"}
        </Button>
      </div>
      <Dialog open={Boolean(target)} onOpenChange={open => { if (!open) setTargetSlot(null); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle>{competition?.name} · {target?.role ?? (target && POSITION_LABEL[target.label])}</DialogTitle>
          <DialogDescription>
            {outgoing ? `Sale del once: ${outgoing.name}.` : "Posición vacía."} El cambio queda en borrador hasta guardar.
          </DialogDescription>
          {outgoing && <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => { setSelectedPlayerId(outgoing.playerId); setTargetSlot(null); }}>Mover a otra posición</Button>
            <Button variant="outline" onClick={() => { removeFromLineup(outgoing.playerId); setTargetSlot(null); }}>Quitar del once</Button>
          </div>}
          {outgoing && <p className="text-sm">Actual: {outgoing.ovr} OVR · {outgoing.nationality} · {outgoing.age} años</p>}
          {!candidates.length && <p>Sin suplentes ni reservas compatibles. Revisa el esquema o mueve un titular.</p>}
          {candidates.map(player => {
            const next = replaceSlot(targetSlot!, player.playerId);
            const check = evaluateCompetitionLineup(state, next, competition);
            const warnings = seasonLineupWarnings(state, next, allCompetitions, competition);
            const resolved = issues.filter(issue => check?.checks.some(c => c.id === issue.id && c.passed));
            const fewerWarnings = seasonWarnings.length - warnings.length;
            return (
              <button key={player.playerId} type="button" className="rounded-lg border p-3 text-left hover:bg-muted" onClick={() => {
                setDraft(next);
                setTargetSlot(null);
              }}>
                <strong>Entra {player.name} · {player.ovr} OVR</strong>
                <span className="block text-sm">{playerPositions(player).join(" · ")} · {player.nationality} · {player.age} años · {benchIds.includes(player.playerId) ? "Deja la banca" : "Reserva"}</span>
                {resolved.length > 0 && <span className="block text-sm font-medium">Corrige: {resolved.map(c => c.label).join(", ")}</span>}
                {fewerWarnings > 0 && <span className="block text-sm">Reduce los avisos en {fewerWarnings}</span>}
                <span className="block text-xs">{check?.valid ? "Se puede guardar" : "Impide guardar: " + (check?.checks.filter(c => !c.passed).map(c => c.detail).join(" · ") || "Revisa el once")} · {warnings.length ? "Posible multa: " + warnings.join(" · ") : "Sin avisos de temporada"}</span>
              </button>
            );
          })}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(preview)} onOpenChange={open => { if (!open && !busy) setPreview(null); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle>Revisar once · {competition?.name ?? "Mi club"}</DialogTitle>
          <DialogDescription>Guardar reemplaza el once actual y retira de la banca a quienes pasan a titulares.</DialogDescription>
          <ul className="divide-y">{preview?.slots.map(slot => {
            const position = definition.slots.find(item => item.id === slot.slotId);
            const current = lineup.slots.find(item => item.slotId === slot.slotId)?.playerId;
            const player = squad.find(item => item.playerId === slot.playerId);
            return <li key={slot.slotId} className="py-1 text-sm">
              <strong>{position?.role ?? position?.label}</strong> · {player?.name ?? "Vacante"}
              {current && current !== slot.playerId && <span className="block text-xs">Reemplaza a {squad.find(item => item.playerId === current)?.name}</span>}
            </li>;
          })}</ul>
          {previewCheck?.checks.filter(c => !c.passed).map(c => <p key={c.id}>Impide guardar · {c.detail}</p>)}
          {previewWarnings.map(w => <p key={w}>Posible multa al cierre · {w}</p>)}
          <Button disabled={busy} variant="outline" onClick={() => {
            if (preview) setDraft(preview);
            setSelectedPlayerId(null);
            setPreview(null);
          }}>Usar como borrador</Button>
          <Button disabled={busy || !previewCheck?.valid} onClick={persistAuto}>Confirmar y guardar once</Button>
          <Button disabled={busy} variant="outline" onClick={() => setPreview(null)}>Cancelar</Button>
        </DialogContent>
      </Dialog>
      <header className="flex flex-col gap-1 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="display text-2xl">Formación y táctica</h1>
          <p className="text-sm text-muted-foreground">Toca una posición para elegir jugador.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setDraft(null);
                setBenchDraft(null);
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
            onClick={() => setPreview(autoLineup(squad, lineup.formation))}
            title="Revisa la propuesta antes de guardarla"
          >
            <Wand2 className="size-4" aria-hidden="true" /> Vista previa automática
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
                Toca una posición para ver candidatos compatibles.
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
          <div id="lineup-checks" className="scroll-mt-40">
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
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              El mismo motor valida en el servidor: si algo cambia mientras
              editas, la operación se rechaza con la explicación exacta.
            </p>
          </SectionCard>
          </div>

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
