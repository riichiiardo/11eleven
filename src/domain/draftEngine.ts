/**
 * 11Eleven — Draft Engine (pure helpers).
 *
 * The draft is not a screen: it is the window that turns agreements into
 * squads. Turn order, the per-turn clock and the availability of the pool are
 * all derived from the same primitives here, so the Control Center, the admin
 * panel and the server guards can never disagree.
 */

export const DRAFT_STATUSES = ["borrador", "en_curso", "pausado", "cerrado"] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number];

export type DraftStatusMeta = {
  label: string;
  symbol: string;
  tone: "progress" | "open" | "locked" | "blocked";
  className: string;
  dotClassName: string;
  /** What the President can do in this state. */
  hint: string;
};

export const DRAFT_STATUS_META: Record<DraftStatus, DraftStatusMeta> = {
  borrador: {
    label: "Negociación",
    symbol: "✎",
    tone: "progress",
    className: "border-slate-400/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    dotClassName: "bg-slate-500",
    hint: cycleStage("borrador").hint,
  },
  en_curso: {
    label: "Abierto",
    symbol: "▶",
    tone: "open",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dotClassName: "bg-emerald-500 animate-pulse",
    hint: cycleStage("en_curso").hint,
  },
  pausado: {
    label: "Abierto · reloj en pausa",
    symbol: "⏸",
    tone: "progress",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dotClassName: "bg-amber-500",
    hint: cycleStage("pausado").hint,
  },
  cerrado: {
    label: "Cerrado",
    symbol: "✔",
    tone: "locked",
    className: "border-slate-400/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    dotClassName: "bg-slate-500",
    hint: cycleStage("cerrado").hint,
  },
};

/** Turn order for a shape: same direction each round, or snake. */
export function indexFor(params: {
  step: number;
  orderSize: number;
  snake: boolean;
}): { round: number; position: number } {
  const { step, orderSize, snake } = params;
  if (orderSize <= 0) return { round: 1, position: 0 };
  const round = Math.floor(step / orderSize) + 1;
  const within = step % orderSize;
  // Snake: odd rounds (2nd, 4th…) run in reverse, like a real draft.
  const reversed = snake && round % 2 === 0;
  const position = reversed ? orderSize - 1 - within : within;
  return { round, position };
}

export function sliceTotalSteps(orderSize: number, totalRounds: number): number {
  return orderSize * totalRounds;
}

/** "02:14:32" remaining in the current turn, or null when no clock is running. */
export function turnSecondsLeft(deadline: number | null, now: number): number | null {
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Does the tournament currently allow picks? */
export function draftAcceptsPicks(status: DraftStatus): boolean {
  return status === "en_curso";
}

/** Only draft phases can be overridden by the turn state of this tournament. */
export function draftHeader(phase: string, status: DraftStatus | null | undefined) {
  if (!status && !phase.startsWith("draft")) return null;
  const meta = status && DRAFT_STATUS_META[status];
  if (!meta) return { label: "Sin iniciar", tone: "progress" as const, className: DRAFT_STATUS_META.borrador.className };
  return { ...meta, label: status === "borrador" ? "Draft en negociación" : `Draft ${meta.label.toLocaleLowerCase("es")}` };
}

export function cycleStage(status?: string | null) {
  if (status === "borrador") return { index: 1, hint: "Negocia entre clubes, elige bajas y ordena tu lista de agentes libres." };
  if (status === "en_curso" || status === "pausado") return { index: 2, hint: status === "pausado" ? "Reloj en pausa. Las pujas y ventas entre clubes continúan." : "Puedes negociar y fichar agentes libres solo en tu turno." };
  return { index: status === "cerrado" ? 3 : 0, hint: (status === "cerrado" ? "Cerrado." : "Sin iniciar.") + " Puedes ajustar el once. Podrás ofertar cuando Administración abra la próxima Negociación." };
}
