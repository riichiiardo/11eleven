import { ClubName } from "@/components/eleven/Crest";
import type { MarketPlayerView } from "@/domain/appTypes";
import { formatMoney } from "@/domain/rulesEngine";
import {
  AvailabilityBadge,
  OvrBadge,
  PlayerAvatar,
  PositionPill,
} from "./PlayerBits";
import { Button } from "@/components/ui/button";
import { Lock, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { bidMoney, type DepartureBid } from "@/hooks/use-departure-bids";

/**
 * Market card (prompt §17-20): everything the President needs to decide without
 * opening another screen — who the player is, what he costs, who owns him and
 * whether an offer is even possible. "Not offerable" always carries a written
 * reason, never just a locked icon.
 */
export function MarketPlayerCard({
  player,
  budgetAvailable,
  onOffer,
  showDetail = false,
  row = false,
  bid,
  bidsReady = true,
  marketOpen = true,
  onCompare,
}: {
  player: MarketPlayerView;
  budgetAvailable: number;
  onOffer: (player: MarketPlayerView) => void;
  showDetail?: boolean;
  row?: boolean;
  bid?: DepartureBid;
  bidsReady?: boolean;
  marketOpen?: boolean;
  onCompare?: () => void;
}) {
  const isFree = player.kind === "libre";
  // "libre" is not a squad availability flag: free agents have no President to
  // negotiate with, so the badge is replaced instead of mislabelled.
  const squadAvailability =
    player.availability === "libre" ? null : player.availability;
  const maxOffer = Math.max(0, budgetAvailable);

  return (
    <article
      className={cn(
        row ? "market-row hover:bg-muted/30" : "card-soft flex h-full flex-col gap-3 p-3.5 transition-shadow hover:shadow-md",
        !player.offerable && "opacity-90",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <PlayerAvatar
          name={player.name}
          flag={player.flag}
          nationality={player.nationality}
          group={player.group}
          size="md"
          photo={player.photo}
        />
        <div className="min-w-0 flex-1">
          <h3 title={player.name} className="break-words text-sm font-bold [overflow-wrap:anywhere]">{player.name}</h3>
          <p className="break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {player.nationality} · {player.age} años
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <PositionPill position={player.position} group={player.group} />

          </div>
        </div>
        {!row && <OvrBadge ovr={player.ovr} className="!min-w-6 !p-0 !text-xs" />}
      </div>

      {row && (
        <span className="justify-self-center" aria-label={`Media ${player.ovr}`}>
          <OvrBadge ovr={player.ovr} />
        </span>
      )}
      <div className={row ? "flex flex-col items-end text-right tabular-nums" : "flex items-baseline justify-between gap-2"}>
        <span className="num text-base font-bold text-primary">
          {formatMoney(player.value)}
        </span>
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {isFree ? "Coste de firma" : "Valoración"}
        </span>
      </div>

      <div className={row ? "market-owner flex min-w-0 flex-col items-start gap-1" : "flex flex-wrap items-center gap-1.5"}>
        {squadAvailability ? (
          <AvailabilityBadge availability={squadAvailability} soldToClubName={player.soldToClubName} />
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Sparkles className="size-3" aria-hidden="true" />
            AGENTE LIBRE
          </span>
        )}
        {player.ownerClubName ? (
          <span className="max-w-full break-words text-xs text-muted-foreground">
            <ClubName name={player.ownerClubName} />
            {player.ownerNickname ? ` · ${player.ownerNickname}` : ""}
          </span>
        ) : null}
      </div>

      {showDetail ? (
        <p
          className={cn(
            "col-span-full rounded-lg border p-2 text-xs leading-relaxed",
            player.offerable
              ? "border-border bg-muted/40 text-muted-foreground"
              : "border-amber-500/35 bg-amber-500/[0.07] text-amber-800 dark:text-amber-200",
          )}
        >
          {player.offerable
            ? isFree
              ? `Presupuesto disponible ${formatMoney(budgetAvailable)} · oferta máxima ${formatMoney(maxOffer)}.`
              : "Puedes iniciar una negociación con su Presidente desde aquí."
            : player.blockedReason}
        </p>
      ) : null}
      {bid && (
        <div className="col-span-full rounded border p-2 text-xs">
          <p>
            {bid.closed
              ? "Acuerdo reservado · admite propuestas alternativas"
              : `${bid.count} equipo(s) interesado(s)`}
          </p>
          {bid.highestCash != null && (
            <p>Mayor oferta: {bidMoney(bid.highestCash)}</p>
          )}
          {bid.myCash != null && <p>Tu oferta: {bidMoney(bid.myCash)}</p>}
          <p>El propietario decide; no hay adjudicación automática.</p>
        </div>
      )}

      <div className={cn("flex items-center gap-2", row ? "market-action flex-col [&>button]:w-full" : "mt-auto")}>
        {isFree || !marketOpen ? (
          <span className="text-center text-xs font-medium">{isFree ? "Agente libre · Solo por turno en Draft" : "Disponible al abrir Negociación"}</span>
        ) : player.offerable ? (
          <Button
            type="button"
            className="min-h-11 h-auto min-w-0 flex-1 whitespace-normal px-2"
            onClick={() => onOffer(player)}
            disabled={!bidsReady}
          >
            {isFree ? "Fichar" : bid ? "Pujar / mejorar oferta" : "Enviar oferta"}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled
            className="min-h-11 h-auto min-w-0 flex-1 whitespace-normal px-2"
            title={player.blockedReason ?? undefined}
          >
            <Lock className="size-3.5" aria-hidden="true" />
            {player.ownerIsMe
              ? "Tu jugador"
              : bid?.closed
                ? "Acuerdo cerrado"
                : "No disponible"}
          </Button>
        )}
        {onCompare && <Button type="button" variant="outline" className="min-h-11 px-1" onClick={onCompare}>Comparar</Button>}
      </div>
    </article>
  );
}
