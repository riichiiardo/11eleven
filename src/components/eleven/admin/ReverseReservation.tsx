import { ClubName } from "@/components/eleven/Crest";
import { useRef, useState } from "react";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import type { OfferView } from "@/domain/appTypes";
import { formatMoney } from "@/domain/rulesEngine";
import { errorMessage } from "@/lib/errors";
import { useMutation } from "@/services/backend/react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function ReverseReservation({
  offer,
  disabled,
  onReversed,
}: {
  offer: OfferView;
  disabled: boolean;
  onReversed?: () => void;
}) {
  const mutate = useMutation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  if (offer.status !== "reservada" || offer.executedAt != null) return null;
  const incoming = offer.requested.map((player) => player.name).join(", ");
  const outgoing = offer.offered.map((player) => player.name).join(", ");

  async function reverse() {
    if (pending.current || disabled) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await mutate("market.reverseReserved", { offerId: offer.id });
      setOpen(false);
      onReversed?.();
      toast.success("Acuerdo reversado", {
        description:
          "La reserva quedó cancelada. Las plantillas y los saldos se mantienen.",
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (!pending.current) {
          setOpen(value);
          setError("");
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || busy}
          className="min-h-11 border-destructive/40 text-destructive"
          aria-label={`Reversar acuerdo de ${incoming || offer.bidderClubName}`}
        >
          <Undo2 aria-hidden="true" className="size-4" /> Reversar acuerdo
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[85dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>¿Reversar este acuerdo reservado?</AlertDialogTitle>
          <AlertDialogDescription>
            Se cancelará la operación completa, incluidos los jugadores del
            intercambio. Los clubes deberán negociar de nuevo si quieren
            retomarla.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="space-y-2 break-words rounded-lg border bg-muted/30 p-3 text-sm">
          <div>
            <dt className="font-semibold">Destino · <ClubName name={offer.bidderClubName} /></dt>
            <dd>{incoming || "Sin ficha disponible"}</dd>
          </div>
          <div>
            <dt className="font-semibold">
              Origen · {offer.sellerClubName ? <ClubName name={offer.sellerClubName} /> : "Sin club"}
            </dt>
            <dd>
              {outgoing
                ? `Recibe a cambio: ${outgoing}`
                : "Sin jugadores a cambio"}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Importe del acuerdo</dt>
            <dd>{formatMoney(offer.cash)}</dd>
          </div>
        </dl>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} className="min-h-11">
            Mantener reserva
          </AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            disabled={busy || disabled}
            onClick={() => void reverse()}
          >
            {busy ? "Reversando…" : "Confirmar reversión"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
