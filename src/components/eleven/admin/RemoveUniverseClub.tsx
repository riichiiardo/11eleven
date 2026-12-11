import { useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { rpc } from "@/infrastructure/supabase/client";
import { errorMessage } from "@/lib/errors";
import { queryStore } from "@/services/backend/query-store";

export function RemoveUniverseClub({
  club,
  onRemoved,
}: {
  club: { id: string; name: string };
  onRemoved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await rpc("admin_exclude_universe_club", { p_club: club.id });
      setOpen(false);
      onRemoved?.();
      queryStore.invalidateAll();
      toast.success(`${club.name} pasó al pool de clubes.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`Quitar del universo a ${club.name}`}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <LogOut className="size-4" aria-hidden="true" />
        Quitar del universo
      </Button>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Quitar a {club.name} del universo</DialogTitle>
            <DialogDescription>
              El club volverá al pool con su plantilla e historial. Puedes
              reincorporarlo desde Torneo y competiciones.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? "Quitando…" : "Confirmar retiro"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
