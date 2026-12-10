import { useState } from "react";
import type { AdminOverviewView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import { errorMessage } from "@/lib/errors";
import { useMutation } from "@/services/backend/react";
import { toast } from "sonner";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";
import { RemovePresidentDialog } from "@/components/eleven/admin/PresidentTools";
import { ResetLeagueCard } from "@/components/eleven/admin/LeagueControls";

export function RiskPanel({
  overview,
  isPrincipal,
  userId,
}: {
  overview: AdminOverviewView;
  isPrincipal: boolean;
  userId?: string;
}) {
  const revokeAdmin = useMutation(api.tournament.revokeAdmin);
  const [busy, setBusy] = useState(false);

  async function revoke(admin: AdminOverviewView["admins"][number]) {
    if (!window.confirm(`¿Retirar el rol de ${admin.displayName}?`)) return;
    setBusy(true);
    try {
      await revokeAdmin({ userId: admin.userId });
      toast.success("Rol retirado");
    } catch (cause) {
      toast.error("No se pudo retirar el rol", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SectionCard
        title="Zona de riesgo"
        icon={ShieldCheck}
        bodyClassName="space-y-3"
      >
        <p className="text-sm text-muted-foreground">
          Usa estas acciones para retirar accesos o eliminar presidencias.
        </p>
        <ul className="divide-y">
          {overview.presidents
            .filter((president) => !president.adminRole)
            .map((president) => (
              <li
                key={president.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2"
              >
                <span>{president.displayName}</span>
                <RemovePresidentDialog
                  president={president}
                  successors={overview.presidents.filter(
                    (candidate) => candidate.id !== president.id && !candidate.clubId,
                  )}
                />
              </li>
            ))}
          {isPrincipal &&
            overview.admins
              .filter((admin) => admin.userId !== userId)
              .map((admin) => (
                <li
                  key={admin.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                >
                  <span>{admin.displayName}</span>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void revoke(admin)}
                  >
                    Retirar rol
                  </Button>
                </li>
              ))}
        </ul>
      </SectionCard>
      {isPrincipal && <ResetLeagueCard overview={overview} />}
    </>
  );
}
