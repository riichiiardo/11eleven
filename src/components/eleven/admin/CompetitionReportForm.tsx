import { useEffect, useState, type FormEvent } from "react";
import { ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { RecordedMatch, RecordedStat } from "@/domain/competition-records";
import { rpc } from "@/infrastructure/supabase/client";
import { errorMessage } from "@/lib/errors";
import { useCompetitionArchive } from "@/pages/app/use-dashboard-state";

type ReportOptions = { id: string; name: string; teams: { id: string; name: string }[] };

function scorerLines(match: RecordedMatch | undefined, teamId: string) {
  return (match?.goals ?? [])
    .filter((entry) => entry.teamId === teamId)
    .map((entry) => `${entry.player} | ${entry.count}${entry.ownGoal ? " | autogol" : ""}`).join("\n");
}

function readScorers(lines: string, teamId: string): RecordedStat[] {
  return lines.split("\n").filter((line) => line.trim()).map((line) => {
    const [name, amount = "1", kind, extra] = line.split("|").map((value) => value.trim());
    const count = Number(amount);
    if (!name || !Number.isInteger(count) || count < 1 || count > 100 || extra !== undefined ||
      (kind !== undefined && kind !== "autogol")) {
      throw new Error("Escribe cada goleador como Nombre | cantidad. Añade | autogol si corresponde.");
    }
    return { teamId, player: name, count, ...(kind === "autogol" ? { ownGoal: true } : {}) };
  });
}

function videoId(value: string) {
  if (!value) return null;
  const url = new URL(value);
  const id = url.hostname === "youtu.be" ? url.pathname.slice(1)
    : ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
      ? url.searchParams.get("v") ?? url.pathname.match(/^\/live\/([\w-]+)$/)?.[1]
      : null;
  if (url.protocol !== "https:" || !id || !/^[\w-]{11}$/.test(id))
    throw new Error("Introduce un enlace HTTPS válido de YouTube.");
  return id;
}

export function CompetitionReportForm() {
  const archive = useCompetitionArchive();
  const [options, setOptions] = useState<ReportOptions[]>();
  const [loadError, setLoadError] = useState("");
  const [competitionId, setCompetitionId] = useState("");
  const [matchId, setMatchId] = useState("");
  const competition = options?.find((option) => option.id === competitionId) ?? options?.[0];
  const matches = archive?.data?.find((item) => item.id === competition?.id)?.matches ?? [];
  const match = matches.find((item) => item.id === matchId);

  useEffect(() => {
    let active = true;
    rpc<ReportOptions[]>("admin_competition_report_options")
      .then((rows) => { if (active) setOptions(rows); })
      .catch((cause) => { if (active) setLoadError(errorMessage(cause)); });
    return () => { active = false; };
  }, []);

  return (
    <SectionCard title="Actas de competiciones" icon={ClipboardList}>
      {loadError ? <p role="alert">{loadError}</p> : !options ? (
        <p role="status">Cargando competiciones…</p>
      ) : !competition ? (
        <p>No hay competiciones activas.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">
              Competición
              <select className="rounded-md border bg-background p-2" value={competition.id}
                onChange={(event) => { setCompetitionId(event.target.value); setMatchId(""); }}>
                {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="grid gap-1">
              Partido
              <select className="rounded-md border bg-background p-2" value={matchId}
                onChange={(event) => setMatchId(event.target.value)}>
                <option value="">Registrar un partido nuevo</option>
                {matches.map((item) => <option key={item.id} value={item.id}>
                  {item.round ? `Jornada ${item.round}` : item.stage} · {item.home} vs {item.away}
                </option>)}
              </select>
            </label>
          </div>
          {!match && competition.teams.length < 2 ? (
            <p className="text-sm text-muted-foreground">Esta competición necesita al menos dos equipos en su archivo.</p>
          ) : (
            <ReportFields key={`${competition.id}:${match?.id ?? ""}:${match?.version ?? 0}`}
              competition={competition} match={match} onSaved={(id) => { setMatchId(id); archive?.reload(); }} />
          )}
        </div>
      )}
    </SectionCard>
  );
}

function ReportFields({ competition, match, onSaved }: {
  competition: ReportOptions; match?: RecordedMatch; onSaved: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    const number = (key: string) => read(key) === "" ? null : Number(read(key));
    setBusy(true);
    setError("");
    try {
      const homeId = match?.homeId ?? read("homeId");
      const awayId = match?.awayId ?? read("awayId");
      const goals = [...readScorers(read("homeScorers"), homeId), ...readScorers(read("awayScorers"), awayId)];
      const id = videoId(read("video"));
      const saved = await rpc<{ id: string }>("admin_save_competition_report", {
        p_competition: competition.id,
        p_match: match?.id ?? null,
        p_version: match?.version ?? 0,
        p_report: {
          homeId, awayId, round: number("round"), stage: read("stage"),
          homeGoals: number("homeGoals"), awayGoals: number("awayGoals"),
          goals: goals.length ? goals : null,
          verified: read("verified") === "true",
          videoId: id,
          evidenceSecond: id ? number("second") ?? 0 : null,
        },
      });
      toast.success("Acta guardada");
      onSaved(saved.id);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        {!match && <>
          <label className="grid gap-1">Jornada<Input name="round" type="number" min={1} required /></label>
          <label className="grid gap-1">Fase (opcional)<Input name="stage" maxLength={100} /></label>
          {(["homeId", "awayId"] as const).map((side) => (
            <label key={side} className="grid gap-1">
              {side === "homeId" ? "Equipo local" : "Equipo visitante"}
              <select name={side} className="rounded-md border bg-background p-2" required defaultValue="">
                <option value="" disabled>Selecciona un equipo</option>
                {competition.teams.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          ))}
        </>}
        <label className="grid gap-1">Goles local<Input name="homeGoals" type="number" min={0} max={100} defaultValue={match?.homeGoals ?? ""} /></label>
        <label className="grid gap-1">Goles visitante<Input name="awayGoals" type="number" min={0} max={100} defaultValue={match?.awayGoals ?? ""} /></label>
        <p className="text-sm text-muted-foreground sm:col-span-2">Goleadores opcionales. Una línea por jugador con «Nombre | cantidad». Para un autogol, añade «| autogol».</p>
        <label className="grid gap-1">Goleadores local<Textarea name="homeScorers" defaultValue={scorerLines(match, match?.homeId ?? "")} /></label>
        <label className="grid gap-1">Goleadores visitante<Textarea name="awayScorers" defaultValue={scorerLines(match, match?.awayId ?? "")} /></label>
        <label className="grid gap-1">Vídeo registrado en Transmisiones (opcional)<Input name="video" type="url" defaultValue={match?.videoId ? `https://www.youtube.com/watch?v=${match.videoId}` : ""} /></label>
        <label className="grid gap-1">Segundo del marcador<Input name="second" type="number" min={0} defaultValue={match?.evidenceSecond ?? ""} /></label>
        <label className="grid gap-1">
          Estado
          <select name="verified" className="rounded-md border bg-background p-2" defaultValue={String(Boolean(match?.verified))}>
            <option value="false">Pendiente</option>
            <option value="true">Verificado</option>
          </select>
        </label>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Guardando…" : "Guardar acta"}</Button>
    </form>
  );
}
