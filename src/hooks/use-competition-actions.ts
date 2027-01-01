import { rpc } from "@/infrastructure/supabase/client";
import { api } from "@/services/backend/api";
import { errorMessage } from "@/lib/errors";
import { useMutation } from "@/services/backend/react";
import { useState } from "react";
import { toast } from "sonner";


export function useCompetitionActions() {
  const syncMutation = useMutation(api.competition.syncCompetition);
  const closeMutation = useMutation(api.competition.closeMatchday);
  const [busy, setBusy] = useState(false);

  const sync = async (): Promise<boolean> => {
    setBusy(true);
    try {
      const result = await syncMutation({});
      if (result.seeded === 0 && result.activated === 0) {
        toast.info("El calendario ya estaba sincronizado.");
      } else {
        toast.success("Calendario sincronizado", {
          description: `${result.seeded} partido(s) generado(s), ${result.activated} jornada(s) activada(s).`,
        });
      }
      return true;
    } catch (cause) {
      toast.error("No se pudo sincronizar el calendario", {
        description: errorMessage(cause),
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const closeMatchday = async (matchday: number): Promise<boolean> => {
    setBusy(true);
    try {
      const info=await rpc<{verified:number;pending:number;scheduled:number}>("matchday_review",{p_round:matchday});
      const missing=Math.max(info.pending,info.scheduled-info.verified,0);
      if(!window.confirm(`Jornada ${matchday} · ${info.verified} actas verificadas. ${missing ? "Faltan al menos "+missing+" actas por verificar." : "Comprueba que estén registradas todas las actas."} ¿Avanzar solo el calendario?`))return false;
      const result = await closeMutation({ matchday });
      toast.success(`Jornada ${result.closedMatchday} cerrada`, {
        description: `${result.played} acta(s) verificadas${
          result.nextMatchday ? ` · la jornada ${result.nextMatchday} está en curso` : " · el calendario llegó a su fin"
        }.`,
      });
      return true;
    } catch (cause) {
      toast.error(`No se pudo cerrar la jornada ${matchday}`, {
        description: errorMessage(cause),
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { sync, closeMatchday, busy };
}
