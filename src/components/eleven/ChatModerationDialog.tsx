import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ChatSelection } from "@/domain/chat";
import { errorMessage } from "@/lib/errors";
import { chatModeration, type ModerationAction } from "@/services/backend/chat";

export type ChatReviewTarget = {
  messageId: string;
  kind: "report" | "moderate";
  canMute?: boolean;
  canDismiss?: boolean;
};

export function ChatModerationDialog({
  target,
  selection,
  tournamentId,
  onClose,
  onSaved,
}: {
  target: ChatReviewTarget;
  selection?: ChatSelection;
  tournamentId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [action, setAction] = useState<ModerationAction>("hide");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isReport = target.kind === "report";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const reason = String(form.get("reason") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      if (isReport && selection) {
        await chatModeration.report(
          selection,
          tournamentId,
          target.messageId,
          reason,
        );
        toast.success("Reporte enviado");
      } else {
        await chatModeration.moderate(
          tournamentId,
          target.messageId,
          action,
          reason,
          action === "mute" ? Number(form.get("minutes")) : null,
        );
        toast.success(
          action === "hide"
            ? "Mensaje retirado"
            : action === "mute"
              ? "Presidente silenciado"
              : "Reporte descartado",
        );
      }
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isReport ? "Reportar mensaje" : "Moderar mensaje"}
          </DialogTitle>
          <DialogDescription>
            {isReport
              ? "Administración podrá revisar este mensaje y el motivo de tu reporte."
              : "La decisión y su motivo se guardarán en la auditoría."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={submit}>
          {!isReport && (
            <label className="grid gap-1 text-sm">
              Acción
              <select
                className="rounded border bg-background p-2"
                value={action}
                onChange={(event) =>
                  setAction(event.target.value as ModerationAction)
                }
              >
                <option value="hide">Retirar mensaje</option>
                {target.canMute && (
                  <option value="mute">Silenciar autor temporalmente</option>
                )}
                {target.canDismiss && (
                  <option value="dismiss">Descartar reporte</option>
                )}
              </select>
            </label>
          )}
          {!isReport && action === "mute" && (
            <label className="grid gap-1 text-sm">
              Duración
              <select
                className="rounded border bg-background p-2"
                name="minutes"
                defaultValue="60"
              >
                <option value="5">5 minutos</option>
                <option value="60">1 hora</option>
                <option value="1440">24 horas</option>
                <option value="10080">7 días</option>
              </select>
            </label>
          )}
          <label className="grid gap-1 text-sm">
            Motivo
            <Textarea name="reason" minLength={3} maxLength={500} required />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy
                ? "Guardando…"
                : isReport
                  ? "Enviar reporte"
                  : "Confirmar acción"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
