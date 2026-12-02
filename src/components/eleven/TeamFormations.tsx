import { useEffect, useState } from "react";
import type { TeamSquadView } from "@/domain/appTypes";
import { FORMATIONS, isFormationCode } from "@/domain/rulesEngine";
import { rpc } from "@/infrastructure/supabase/client";
import type { CompetitionFormation } from "@/lib/competition-lineup";
import { errorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { PitchView } from "./PitchView";

export function TeamFormations({ team }: { team: TeamSquadView }) {
  const [options, setOptions] = useState<CompetitionFormation[]>();
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void rpc<CompetitionFormation[]>("admin_team_formations", { p_club_id: team.clubId })
      .then((rows) => { if (active) setOptions(rows); })
      .catch((cause) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [team.clubId, retry]);

  if (error) return (
    <div role="alert" className="space-y-2 rounded-lg border p-3 text-sm">
      <p>No se pudieron consultar las formaciones. {error}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => {
        setError("");
        setRetry((value) => value + 1);
      }}>Reintentar</Button>
    </div>
  );
  if (!options) return <p role="status">Cargando formaciones…</p>;
  const selected = options.find((row) => row.id === selectedId) ?? options[0];
  if (!selected) return <p className="text-sm text-muted-foreground">El equipo no está inscrito en competiciones activas.</p>;

  const lineup = selected.lineup;
  const bench = (selected.bench ?? []).map((id) => team.squad.find((player) => player.playerId === id)?.name);

  return (
    <section className="space-y-3" aria-label="Formaciones guardadas">
      <label className="grid gap-1 text-sm font-semibold">
        Competición
        <select
          className="min-h-11 rounded-md border bg-background px-3"
          value={selected.id}
          onChange={(event) => setSelectedId(event.target.value)}
        >
          {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      {!lineup ? (
        <p className="text-sm text-muted-foreground">El equipo aún no ha guardado una formación para {selected.name}.</p>
      ) : !isFormationCode(lineup.formation) ? (
        <p role="status">El esquema guardado no está disponible en la pizarra.</p>
      ) : (
        <>
          <h3 className="font-semibold">{FORMATIONS[lineup.formation].label}</h3>
          <PitchView formation={lineup.formation} lineup={lineup} squad={team.squad} mode="view" />
          <h3 className="font-semibold">Banca guardada</h3>
          {bench.length ? (
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {bench.map((name, index) => <li key={selected.bench?.[index]}>{name ?? "Jugador fuera de la plantilla actual"}</li>)}
            </ol>
          ) : <p className="text-sm text-muted-foreground">Sin jugadores guardados en la banca.</p>}
        </>
      )}
    </section>
  );
}
