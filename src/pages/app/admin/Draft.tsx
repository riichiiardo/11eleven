import { ClubName } from "@/components/eleven/Crest";
import { DraftReservedPlayers } from "@/components/eleven/admin/DraftReservedPlayers";
import { useState } from "react";
import type { AdminOverviewView } from "@/domain/appTypes";
import { formatMoney } from "@/domain/rulesEngine";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Countdown } from "@/components/eleven/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  Hourglass,
  Loader2,
  PauseCircle,
  PlayCircle,
  ScrollText,
  SkipForward,
  StopCircle,
  Users,
  Zap,
} from "lucide-react";
import { useDraftActions } from "@/hooks/use-draft-actions";
import { TurnStrip, DraftStatusPill } from "@/components/eleven/DraftBits";

import { MetricCard } from "./MetricCard";

function shuffleDraftOrder<T>(order: T[]) {
  for (let index = order.length - 1; index > 0; index--) {
    const drawn = Math.floor(Math.random() * (index + 1));
    [order[index], order[drawn]] = [order[drawn], order[index]];
  }
  return order;
}

export function DraftPanel({ overview, isPrincipal }: { overview: AdminOverviewView; isPrincipal: boolean }) {
  const { prepare, open, pause, resume, skipTurn, close, busyKey } =
    useDraftActions();
  const { draft } = overview;
  const busy = busyKey !== null;
  const [form, setForm] = useState({
    totalRounds: 4,
    pickSeconds: 300,
    snake: true,
    orderMode: "manual" as "inscripcion" | "sorteo" | "manual",
  });

  const [positions, setPositions] = useState<Record<string, number>>({});
  const [orderError, setOrderError] = useState("");
  const eligible = overview.clubs.map((club) => {
    const president = overview.presidents.find(
      (member) => member.clubId === club.id,
    );
    return {
      id: president?.id ?? club.id,
      clubName: club.name,
      nickname: president?.nickname ?? "Bot",
      joinedAt: president?.joinedAt ?? Number.MAX_SAFE_INTEGER,
    };
  });
  const positionOf = (id: string, index: number) => positions[id] ?? index + 1;
  const status = draft.status;
  const canPrepare = status === null || status === "borrador";
  const canOpen = status === "borrador";
  const canPause = status === "en_curso";
  const canResume = status === "pausado";
  const canSkip = status === "en_curso" || status === "pausado";
  const canClose = status === "en_curso" || status === "pausado";

  return (
    <>
      <DraftReservedPlayers
        agreements={isPrincipal ? overview.market.reserved : []}
        enabled={status === "en_curso" || status === "pausado"}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Estado del draft"
          value={draft.statusLabel ?? "Sin preparar"}
          hint={
            draft.statusHint ?? "Todavía no se ha preparado un orden de turnos"
          }
        />
        <MetricCard
          label="Turno actual"
          value={draft.currentNickname ?? "—"}
          hint={
            draft.currentClubName
              ? `Preside ${draft.currentClubName}`
              : "Nadie tiene el turno"
          }
        />
        <MetricCard
          label="Adquisiciones"
          value={`${draft.totalPicks}`}
          hint={`Ronda ${draft.round} de ${draft.totalRounds} · orden de ${draft.orderSize}`}
        />
        <MetricCard
          label="Acuerdos reservados"
          value={`${draft.reservedPending}`}
          hint={
            draft.reservedPending > 0
              ? "Se validarán al abrir el draft"
              : "Nada pendiente de ejecución"
          }
        />
      </div>

      <SectionCard title="Control del draft" icon={Zap}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <DraftStatusPill status={draft.status} />
          </div>
          <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">
            Abrir el draft cierra la ventana de mercado y ejecuta los acuerdos
            reservados con validación final. Cada turno tiene reloj; pausar lo
            detiene para todos. Cerrar el draft fija las plantillas y devuelve
            el torneo a la fase previa a la competición.
          </p>

          <div className="flex flex-wrap gap-2">
            {canOpen ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={busy}
                onClick={() => { if (window.confirm("¿Abrir el Draft? Se cierra el mercado y se procesan los acuerdos reservados.")) void open(); }}
              >
                <PlayCircle className="size-4" aria-hidden="true" />
                Abrir draft
              </Button>
            ) : null}
            {canPause ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => pause()}
              >
                <PauseCircle className="size-4" aria-hidden="true" />
                Pausar
              </Button>
            ) : null}
            {canResume ? (
              <Button
                type="button"
                className="min-h-11"
                disabled={busy}
                onClick={() => resume()}
              >
                <PlayCircle className="size-4" aria-hidden="true" />
                Reanudar
              </Button>
            ) : null}
            {canSkip ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => { if (window.confirm(`¿Saltar el turno de ${draft.currentNickname ?? "este equipo"} en la ronda ${draft.round}?`)) void skipTurn(); }}
              >
                <SkipForward className="size-4" aria-hidden="true" />
                Saltar turno
              </Button>
            ) : null}
            {canClose ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                disabled={busy}
                onClick={() => { if (window.confirm("¿Cerrar el Draft y finalizar los turnos pendientes?")) void close(); }}
              >
                <StopCircle className="size-4" aria-hidden="true" />
                Cerrar draft
              </Button>
            ) : null}
          </div>

          {draft.currentDeadline !== null && draft.status === "en_curso" ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Hourglass className="size-3.5" aria-hidden="true" />
              Turno de {draft.currentNickname}: cierra en{" "}
              <Countdown target={draft.currentDeadline} label="" compact />
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard title="Orden de turnos" icon={Users}>
        <TurnStrip order={draft.turnOrder} />
        {draft.unsignedPresidents.length > 0 ? (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.06] p-3 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle
              className="mt-0.5 size-3.5 shrink-0"
              aria-hidden="true"
            />
            {draft.unsignedPresidents.length} Presidente(s) se unieron después
            de preparar el orden: {draft.unsignedPresidents.join(", ")}. Vuelve
            a preparar el draft para incluirlos.
          </p>
        ) : null}
      </SectionCard>

      {canPrepare ? (
        <SectionCard title="Preparar draft" icon={Zap}>
          <p className="mb-4 text-xs text-muted-foreground">
            Configura rondas, reloj por turno y el orden antes de abrir. Puedes
            volver a preparar el draft mientras siga cerrado.
          </p>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (form.orderMode !== "manual") {
                const ordered = [...eligible].sort(
                  (a, b) => a.joinedAt - b.joinedAt,
                );
                const draftOrder =
                  form.orderMode === "sorteo"
                    ? shuffleDraftOrder(ordered)
                    : ordered;
                void prepare({
                  ...form,
                  presidentOrder: draftOrder.map((p) => p.id),
                });
                return;
              }
              const ranked = eligible.map((p, index) => ({
                id: p.id,
                position: positionOf(p.id, index),
              }));
              if (
                !ranked.length ||
                new Set(ranked.map((p) => p.position)).size !== ranked.length ||
                ranked.some(
                  (p) =>
                    !Number.isInteger(p.position) ||
                    p.position < 1 ||
                    p.position > ranked.length,
                )
              ) {
                setOrderError(
                  "Usa una posición única de 1 a " +
                    ranked.length +
                    " para cada equipo.",
                );
                return;
              }
              setOrderError("");
              void prepare({
                ...form,
                presidentOrder: ranked
                  .sort((a, b) => a.position - b.position)
                  .map((p) => p.id),
              });
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draftRounds" className="text-xs">
                Rondas
              </Label>
              <Input
                id="draftRounds"
                type="number"
                min={1}
                max={30}
                className="h-11"
                value={form.totalRounds}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    totalRounds: Math.max(1, Number(event.target.value) || 1),
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Con {eligible.length} equipos, incluidos los bots, serán{" "}
                {eligible.length * form.totalRounds} turnos en total.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draftSeconds" className="text-xs">
                Segundos por turno
              </Label>
              <Input
                id="draftSeconds"
                type="number"
                min={30}
                step={30}
                className="h-11"
                value={form.pickSeconds}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    pickSeconds: Math.max(30, Number(event.target.value) || 30),
                  }))
                }
              />
              <p className="text-xs text-muted-foreground">
                Si el reloj llega a cero, Administración puede saltar el turno.
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <div>
                <Label htmlFor="draftSnake" className="text-xs font-semibold">
                  Orden serpiente
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Las rondas pares invierten el orden, como en un draft real.
                </p>
              </div>
              <Switch
                id="draftSnake"
                checked={form.snake}
                onCheckedChange={(checked) =>
                  setForm((prev) => ({ ...prev, snake: checked }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="draftOrder" className="text-xs">
                Orden de turnos
              </Label>
              <Select
                value={form.orderMode}
                onValueChange={(value) =>
                  setForm((prev) => ({
                    ...prev,
                    orderMode: value as "inscripcion" | "sorteo" | "manual",
                  }))
                }
              >
                <SelectTrigger id="draftOrder" className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Orden numérico</SelectItem>
                  <SelectItem value="inscripcion">
                    Por orden de inscripción
                  </SelectItem>
                  <SelectItem value="sorteo">Sorteo</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.orderMode === "manual" && (
              <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                {eligible.map((p, index) => (
                  <label
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded border p-2"
                  >
                    <span>
                      {p.nickname} · <ClubName name={p.clubName} />
                    </span>
                    <Input
                      className="w-20"
                      type="number"
                      min={1}
                      max={eligible.length}
                      value={positionOf(p.id, index)}
                      onChange={(e) =>
                        setPositions({
                          ...positions,
                          [p.id]: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            )}
            {orderError && (
              <p role="alert" className="sm:col-span-2">
                {orderError}
              </p>
            )}
            <div className="sm:col-span-2">
              <Button type="submit" className="min-h-11" disabled={busy}>
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="size-4" aria-hidden="true" />
                )}
                {status === "borrador" ? "Repreparar draft" : "Preparar draft"}
              </Button>
            </div>
          </form>
        </SectionCard>
      ) : null}

      <SectionCard
        title="Historial de adquisiciones"
        icon={ScrollText}
        bodyClassName={draft.picks.length === 0 ? undefined : "p-0"}
      >
        {draft.picks.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Cada adquisición del draft quedará registrada aquí con su
            Presidente, su precio y su ronda.
          </p>
        ) : (
          <ul className="divide-y">
            {draft.picks
              .slice()
              .reverse()
              .slice(0, 20)
              .map((pickRow) => (
                <li
                  key={pickRow.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                >
                  <span className="num flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold">
                    {pickRow.pickNumber}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {pickRow.playerName}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        {pickRow.position}
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      Ronda {pickRow.round} · {pickRow.nickname} (
                      <ClubName name={pickRow.clubName} />)
                      {pickRow.mode === "reserva" ? " · acuerdo reservado" : ""}
                    </p>
                  </div>
                  <span className="num text-sm font-bold">
                    {formatMoney(pickRow.price)}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}
