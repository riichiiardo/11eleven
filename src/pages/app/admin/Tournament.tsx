import { useDirectory } from "./use-directory";
import { DirectoryFilters, directoryTable } from "./DirectoryFilters";
import { RemoveUniverseClub } from "@/components/eleven/admin/RemoveUniverseClub";
import { UniverseSettings } from "@/components/eleven/admin/UniverseSettings";
import { useState } from "react";
import type { AdminOverviewView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import {
  TOURNAMENT_STATUSES,
  TOURNAMENT_STATUS_META,
  formatMoney,
} from "@/domain/rulesEngine";
import { errorMessage } from "@/lib/errors";
import { useMutation } from "@/services/backend/react";
import { toast } from "sonner";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Crest } from "@/components/eleven/Crest";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Gauge, Users } from "lucide-react";

import { MetricCard } from "./MetricCard";

export function TournamentPanel({ overview }: { overview: AdminOverviewView }) {
  const setStatus = useMutation(api.tournament.setTournamentStatus);
  const [busy, setBusy] = useState(false);
  const tournament = overview.tournament!;
  const directory = useDirectory(overview.clubs,
    club => [club.name, club.shortName, club.presidentNickname],
    club => club.presidentNickname ? "Con presidente" : "Disponible",
  );

  const update = async (status: string, marketOpen?: boolean) => {
    setBusy(true);
    try {
      await setStatus({
        status: status as (typeof TOURNAMENT_STATUSES)[number],
        marketOpen,
      });
      toast.success("Estado del torneo actualizado", {
        description: `Ahora el torneo está en fase «${TOURNAMENT_STATUS_META[status as (typeof TOURNAMENT_STATUSES)[number]].label}».`,
      });
    } catch (cause) {
      toast.error("No se pudo cambiar el estado", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Clubes del torneo"
          value={`${overview.clubs.length}`}
          hint={`${overview.totals.freeClubs} sin presidente`}
        />
        <MetricCard
          label="Plantillas registradas"
          value={`${overview.totals.squads}`}
          hint={`${overview.totals.players} jugadores asignados`}
        />
        <MetricCard
          label="Presupuesto asignado"
          value={formatMoney(overview.totals.committedBudget)}
          hint={`${overview.presidents.length} presidentes`}
        />
        <MetricCard
          label="Jornada actual"
          value={`${tournament.currentMatchday} / ${tournament.totalMatchdays}`}
          hint={tournament.statusLabel}
        />
      </div>

      <UniverseSettings
        key={tournament.name}
        name={tournament.name}
        membershipKey={overview.clubs.map((club) => club.id).sort().join(",")}
      />

      <SectionCard title="Máquina de estados del torneo" icon={Gauge}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="tournamentStatus">Fase actual</Label>
            <Select
              value={tournament.status}
              disabled={busy}
              onValueChange={(value) => update(value)}
            >
              <SelectTrigger id="tournamentStatus" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TOURNAMENT_STATUSES.map((status) => (
                  <SelectItem key={status} value={status} className="min-h-11">
                    {TOURNAMENT_STATUS_META[status].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {TOURNAMENT_STATUS_META[tournament.status].hint}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-lg border p-3">
            <Switch
              id="marketOpen"
              checked={tournament.marketOpen}
              disabled={busy}
              onCheckedChange={(checked) => update(tournament.status, checked)}
            />
            <Label htmlFor="marketOpen" className="text-sm">
              Ventana de mercado {tournament.marketOpen ? "abierta" : "cerrada"}
            </Label>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Clubes y presidencias"
        icon={Users}
        bodyClassName="p-0"
      >
        <DirectoryFilters directory={directory} search="Club o presidente" label="Presidencia del club" options={["Con presidente", "Disponible"]} />
        <div className="overflow-x-auto scroll-thin">
          <Table className={directoryTable}>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Club</TableHead>
                <TableHead>Universo</TableHead>
                <TableHead className="text-center">Plantilla base</TableHead>
                <TableHead className="text-center">OVR medio</TableHead>
                <TableHead>Presidente</TableHead>
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {directory.rows.map((club) => (
                <TableRow key={club.id}>
                  <TableCell data-label="Club" className="max-md:col-span-2">
                    <div className="flex items-center gap-2.5">
                      <Crest
                        name={club.name}
                        shortName={club.shortName}
                        colors={[club.colorPrimary, club.colorSecondary]}
                        crestUrl={club.crestUrl}
                        size="sm"
                      />
                      <span className="text-sm font-semibold">{club.name}</span>
                    </div>
                  </TableCell>
                  <TableCell data-label="Universo" className="text-sm text-muted-foreground">
                    {tournament.name}
                  </TableCell>
                  <TableCell data-label="Plantilla base" className="num text-center">
                    {club.rosterSize}
                  </TableCell>
                  <TableCell data-label="OVR medio" className="num text-center">
                    {club.averageOvr}
                  </TableCell>
                  <TableCell data-label="Presidente">
                    {club.presidentNickname ? (
                      <span className="text-sm font-semibold">
                        {club.presidentNickname}
                      </span>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-muted-foreground"
                      >
                        Disponible
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell data-label="Acciones" className="max-md:col-span-2">
                    <RemoveUniverseClub club={club} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
    </>
  );
}

/**
 * "Modo árbitro" (prompt §40): Administración opens the draft moment and every
 * reserved agreement is validated one last time against the live state before
 * it is applied. Failures keep their human explanation in the audit log.
 */
