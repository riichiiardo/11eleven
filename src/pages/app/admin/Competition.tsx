import { ClubName } from "@/components/eleven/Crest";
import { rpc } from "@/infrastructure/supabase/client";
import { toast } from "sonner";
import { useVerifiedSeason } from "../use-dashboard-state";

import type { AdminOverviewView } from "@/domain/appTypes";

import { Button } from "@/components/ui/button";



import { useCompetitionActions } from "@/hooks/use-competition-actions";




import { MetricCard } from "./MetricCard";


export function CompetitionPanel({
  overview,
}: {
  overview: AdminOverviewView;
}) {
  const { sync, closeMatchday, busy } = useCompetitionActions();
  const competition = overview.competition;
  const verifiedSeason = useVerifiedSeason();
  return (
    <>
      <label className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
        <input type="checkbox" role="switch" checked={!!overview.tournament?.resultsPublished}
          onChange={async event => {
            try {
              await rpc("set_results_visible", { p_visible: event.target.checked });
              window.location.reload();
            } catch { toast.error("No se pudo guardar la visibilidad. Revisa los permisos de calendario."); }
          }} />
        Mostrar marcadores y resultados
        {!overview.tournament?.resultsPublished && <strong>Oculto para los presidentes</strong>}
      </label>
      {verifiedSeason ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Competición"
            value={verifiedSeason.name}
            hint={verifiedSeason.season}
          />
          <MetricCard
            label="Última jornada verificada"
            value={String(verifiedSeason.round ?? "—")}
          />
          <MetricCard
            label="Partidos verificados"
            value={String(verifiedSeason.matches)}
          />
          <MetricCard
            label="Líder"
            value={verifiedSeason.leader ? <ClubName name={verifiedSeason.leader.team} /> : "—"}
            hint={
              verifiedSeason.leader
                ? `${verifiedSeason.leader.points} pts`
                : undefined
            }
          />
        </div>
      ) : <p>Registra y verifica las actas de la competición. Solo las verificadas suman puntos.</p>}
      <section className="flex flex-wrap items-center gap-3 rounded-xl border p-4">
       <p className="basis-full">Cerrar avanza el calendario. Las actas pendientes se pueden verificar más adelante.</p>
       <Button variant="outline" disabled={busy} onClick={()=>void sync()}>Preparar calendario si falta</Button>
       <Button disabled={busy} onClick={()=>void closeMatchday(competition.currentMatchday)}>Cerrar jornada {competition.currentMatchday}</Button>
      </section>
    </>
  );
}
