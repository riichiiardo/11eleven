import { ClubName } from "@/components/eleven/Crest";
import { useDirectory } from "./use-directory";
import { DirectoryFilters, directoryTable } from "./DirectoryFilters";
import { PresidentAccountDialog } from "@/components/eleven/admin/PresidentAccountDialog";
import { useState } from "react";
import type { AdminOverviewView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import { formatMoney } from "@/domain/rulesEngine";
import { errorMessage, relativeTime } from "@/lib/errors";
import { useNow } from "@/hooks/use-tournament";
import { useMutation } from "@/services/backend/react";
import { toast } from "sonner";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Loader2, ShieldCheck, UserPlus, Users } from "lucide-react";
import { FieldLabel, Tip } from "@/components/eleven/admin/AdminBits";
import {
  ChangeClubDialog,
  GrantBudgetDialog,
  InviteCard,
  RemovePresidentDialog,
} from "@/components/eleven/admin/PresidentTools";

const PERMISSION_LABELS: Record<string, string> = {
  configuracion: "Configuración",
  presidentes: "Presidentes",
  jugadores: "Jugadores",
  equipos: "Equipos",
  mercado: "Mercado",
  draft: "Draft",
  calendario: "Calendario",
  auditoria: "Auditoría",
};

export function PresidentsPanel({
  overview,
  isPrincipal,
}: {
  overview: AdminOverviewView;
  isPrincipal: boolean;
}) {
  const grantAdmin = useMutation(api.tournament.grantAdmin);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"principal" | "coAdmin">("coAdmin");
  const [permissions, setPermissions] = useState<string[]>([
    "mercado",
    "jugadores",
  ]);
  const [busy, setBusy] = useState(false);
  const now = useNow(60000);
  const directory = useDirectory(overview.presidents,
    person => [person.displayName, person.nickname, person.email, person.clubName],
    person => person.clubId ? "Con equipo" : "Sin equipo",
  );

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await grantAdmin({ email, role, permissions });
      toast.success("Rol administrativo asignado", {
        description:
          role === "principal"
            ? `${email} tiene acceso administrativo completo.`
            : `${email} ahora tiene ${result.granted} permiso(s) en el torneo.`,
      });
      setEmail("");
    } catch (cause) {
      toast.error("No se pudo asignar el rol", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {overview.tournament ? <InviteCard /> : null}

      {isPrincipal && overview.tournament ? (
        <div className="flex flex-wrap items-center gap-3">
          <PresidentAccountDialog tournamentId={overview.tournament.id} />
          <p className="text-xs text-muted-foreground">
            Solo el administrador principal puede crear cuentas o cambiar su
            acceso.
          </p>
        </div>
      ) : null}
      <SectionCard
        title="Presidentes del torneo"
        icon={Users}
        bodyClassName="p-0"
      >
        <DirectoryFilters directory={directory} search="Nombre, correo o club" label="Asignación de equipo" options={["Con equipo", "Sin equipo"]} />
        <div className="overflow-x-auto scroll-thin">
          <Table className={directoryTable}>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Presidente</TableHead>
                <TableHead>Club</TableHead>
                <TableHead className="text-center">Plantilla</TableHead>
                <TableHead className="text-right">Presupuesto</TableHead>
                <TableHead>Rol administrativo</TableHead>
                <TableHead>Acciones</TableHead>
                <TableHead>Se unió</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {directory.rows.map((president) => (
                <TableRow key={president.id}>
                  <TableCell data-label="Presidente" className="max-md:col-span-2">
                    <p className="text-sm font-semibold">
                      {president.displayName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[president.nickname, president.email]
                        .filter((value) => value && value !== president.displayName && value.toLowerCase() !== "presidente")
                        .join(" · ")}
                    </p>
                  </TableCell>
                  <TableCell data-label="Club" className="max-md:col-span-2 text-sm">
                    {president.clubName ? <ClubName name={president.clubName} /> : "Pendiente de elegir equipo"}
                  </TableCell>
                  <TableCell data-label="Plantilla" className="num text-center">
                    {president.squadSize}
                  </TableCell>
                  <TableCell data-label="Presupuesto" className="text-right">
                    <span className="num block font-semibold">
                      {formatMoney(president.budget)}
                    </span>
                    {president.budgetExtra > 0 ? (
                      <span className="num block text-xs text-emerald-700 dark:text-emerald-300">
                        +{formatMoney(president.budgetExtra)} extra
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell data-label="Rol administrativo" className="max-md:col-span-2">
                    {president.adminRole ? (
                      <span className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="border-gold/40 bg-gold/15 text-amber-800 dark:text-amber-300"
                        >
                          {president.adminRole === "principal"
                            ? "Administrador principal"
                            : "Co-Administrador"}
                        </Badge>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Presidencia
                      </span>
                    )}
                  </TableCell>
                  <TableCell data-label="Acciones" className="max-md:col-span-2">
                    <div className="flex flex-wrap gap-1.5">
                      {isPrincipal &&
                      !president.adminRole &&
                      overview.tournament ? (
                        <PresidentAccountDialog
                          tournamentId={overview.tournament.id}
                          target={president}
                        />
                      ) : null}
                      <ChangeClubDialog
                        president={president}
                        teams={overview.availableTeams}
                      />
                      <GrantBudgetDialog president={president} />
                      {!president.adminRole && (
                        <RemovePresidentDialog
                          president={president}
                          successors={overview.presidents.filter(
                            (candidate) => candidate.id !== president.id && !candidate.clubId,
                          )}
                        />
                      )}
                    </div>
                  </TableCell>
                  <TableCell data-label="Se unió" className="text-xs text-muted-foreground">
                    {relativeTime(president.joinedAt, now)}
                  </TableCell>
                </TableRow>
              ))}
              {overview.presidents.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-sm text-muted-foreground"
                  >
                    Todavía no hay Presidentes registrados en el torneo.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </SectionCard>

      {isPrincipal && (
        <SectionCard title="Invitar a un Administrador" icon={UserPlus}>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <p className="text-xs leading-relaxed text-muted-foreground">
              El rol administrativo se asigna a una cuenta existente: la persona
              debe registrarse primero con ese correo. Puede seguir siendo
              Presidente de su club. Para invitar a nuevos{" "}
              <strong>Presidentes</strong> usa el link compartible de arriba.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <FieldLabel
                  htmlFor="adminEmail"
                  tip="Correo con el que esa persona YA tiene cuenta en 11Eleven. Si aún no está registrada, pídele que cree la cuenta con este correo y vuelve a asignarle el rol. Este campo no invita Presidentes: para eso comparte el link."
                >
                  Correo electrónico de la cuenta
                </FieldLabel>
                <Input
                  id="adminEmail"
                  type="email"
                  className="h-11"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="presidente@correo.com"
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <FieldLabel
                  htmlFor="adminRole"
                  tip="Administrador principal: control total (reglas, presidentes, resultados, premios y reinicio) y todos los permisos. Co-Administrador: solo los permisos que marques abajo. Ambos roles conviven con la presidencia de un club."
                >
                  Rol administrativo
                </FieldLabel>
                <Select
                  value={role}
                  onValueChange={(value) =>
                    setRole(value as "principal" | "coAdmin")
                  }
                >
                  <SelectTrigger id="adminRole" className="min-h-11">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="coAdmin" className="min-h-11">
                      Co-Administrador (permisos configurables)
                    </SelectItem>
                    <SelectItem value="principal" className="min-h-11">
                      Administrador principal (todos los permisos)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {role === "coAdmin" ? (
              <fieldset>
                <legend className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Permisos del Co-Administrador
                  <Tip
                    side="right"
                    text="Marca lo que podrá hacer: «Calendario» = cerrar jornadas y registrar resultados detallados; «Presidentes» = cambiar equipos, eliminar presidencias y asignar presupuesto extra; «Configuración» = reglas, competición FC 27 y premios; «Equipos» = consultar las formaciones guardadas de otros clubes. Déjalo vacío para un rol de solo lectura."
                  />
                </legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {Object.entries(PERMISSION_LABELS).map(([key, label]) => {
                    const checked = permissions.includes(key);
                    return (
                      <label
                        key={key}
                        className="flex min-h-11 items-center gap-2 rounded-lg border p-2.5 text-sm"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) =>
                            setPermissions((previous) =>
                              value
                                ? [...previous, key]
                                : previous.filter((item) => item !== key),
                            )
                          }
                        />
                        {label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}

            <Button
              type="submit"
              className="min-h-11 self-start"
              disabled={busy}
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Asignando…
                </>
              ) : (
                "Asignar rol"
              )}
            </Button>
          </form>
        </SectionCard>
      )}
      <SectionCard
        title="Administradores actuales"
        icon={ShieldCheck}
        bodyClassName="p-0"
      >
        <ul className="divide-y">
          {overview.admins.map((admin) => (
            <li
              key={admin.id}
              className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{admin.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  {admin.email}
                </p>
              </div>
              <Badge variant="outline">
                {admin.role === "principal"
                  ? "Administrador principal"
                  : "Co-Administrador"}
              </Badge>
              <p className="text-xs text-muted-foreground">
                {admin.role === "principal"
                  ? "Acceso completo"
                  : `${admin.permissions.length} permiso(s)`}
              </p>
            </li>
          ))}
        </ul>
      </SectionCard>
    </>
  );
}
