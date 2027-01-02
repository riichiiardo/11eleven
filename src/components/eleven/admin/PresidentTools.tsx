import { Crest, ClubName } from "@/components/eleven/Crest";
import { useEffect, useState } from "react";
import { rpc } from "@/infrastructure/supabase/client";
import { api } from "@/services/backend/api";
import type { AvailableTeamView, PresidentView } from "@/domain/appTypes";
import { formatMoney } from "@/domain/rulesEngine";
import { errorMessage } from "@/lib/errors";
import { useMutation } from "@/services/backend/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldLabel } from "@/components/eleven/admin/AdminBits";
import {
  Loader2,
  RefreshCw,
  Trash2,
  UserRoundCog,
  Wallet,
} from "lucide-react";

/* ------------------------------------------------------------------ *
 * Shareable invitation link (not only by e-mail)
 * ------------------------------------------------------------------ */

export function InviteCard() {
  const [invite, setInvite] = useState<{ token: string; expiresAt: string }>();
  const [busy, setBusy] = useState(false);
  const inviteUrl = invite
    ? `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/dashboard?invitar=${invite.token}`
    : "";

  async function createInvite() {
    setBusy(true);
    try {
      setInvite(await rpc<{ token: string; expiresAt: string }>("create_universe_invite"));
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function revokeInvite(token: string) {
    setBusy(true);
    try {
      await rpc("revoke_universe_invite", { p_token: token });
      setInvite(undefined);
      toast.success("Invitación revocada");
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card-soft flex flex-col gap-3 p-4">
      <h3 className="display">Invitación al universo</h3>
      <p className="text-sm text-muted-foreground">
        El enlace vence en 14 días y permite hasta 30 incorporaciones.
      </p>
      <Button type="button" onClick={() => void createInvite()} disabled={busy || Boolean(invite)}>
        Generar invitación
      </Button>
      {invite && (
        <div className="grid gap-2">
          <label className="grid gap-1 text-sm">
            Enlace de invitación
            <Input readOnly value={inviteUrl} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void revokeInvite(invite.token)}>
            Revocar invitación
          </Button>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ *
 * Change a president's club (from the available pool)
 * ------------------------------------------------------------------ */

export function ChangeClubDialog({
  president,
  teams,
}: {
  president: PresidentView;
  teams: AvailableTeamView[];
}) {
  const changeClub = useMutation(api.adminOps.changePresidentClub);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);

  const [pool, setPool] = useState<(AvailableTeamView & {kind?: "club" | "national"; occupied?: boolean; crestUrl?: string | null})[] | null>(null);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("club");
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (!open) return;
    let active = true;
    rpc<NonNullable<typeof pool>>("admin_team_pool_choices")
      .then((items) => { if (active) setPool(items); })
      .catch((cause) => { if (active) setLoadError(errorMessage(cause)); });
    return () => { active = false; };
  }, [open]);
  const options = pool ? [...pool, ...teams.filter(team => !pool.some(item =>
    (team.leagueClubId && item.leagueClubId === team.leagueClubId) ||
    (team.catalogTeamId && item.catalogTeamId === team.catalogTeamId)
  )).map(team => ({...team,kind:"club" as const,occupied:false,crestUrl:null}))] : [];
  const term = query.trim().toLowerCase();
  const filtered = options.filter(team =>
    (team.kind ?? "club") === kindFilter && `${team.name} ${team.country}`.toLowerCase().includes(term)
  );

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const [kind, id] = target.split(":");
      const result = await changeClub({
        presidentId: president.id,
        ...(kind === "lc" ? { leagueClubId: id as never } : { catalogTeamId: id as never }),
      });
      toast.success("Club cambiado", {
        description: `${president.displayName} ahora preside ${result.clubName}.`,
      });
      setOpen(false);
      setTarget("");
    } catch (cause) {
      toast.error("No se pudo cambiar el club", { description: errorMessage(cause) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9"
        onClick={() => {setPool(null);setLoadError("");setQuery("");setTarget("");setOpen(true);}}
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        {president.clubId ? "Cambiar equipo" : "Asignar equipo"}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="display flex items-center gap-2">
              <UserRoundCog className="size-4" aria-hidden="true" />
              {president.clubId ? "Cambiar equipo de" : "Asignar equipo a"} {president.displayName}
            </DialogTitle>
            <DialogDescription>
              El presidente conserva a sus jugadores al cambiar a un equipo sin plantilla. Las reglas se aplican según el nuevo club.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <Button type="button" variant={kindFilter==="club"?"default":"outline"} onClick={()=>{setKindFilter("club");setTarget("");}}>Clubes</Button>
              <Button type="button" variant={kindFilter==="national"?"default":"outline"} onClick={()=>{setKindFilter("national");setTarget("");}}>Selecciones</Button>
            </div>
            <Input type="search" aria-label="Buscar equipo por nombre o país" placeholder="Buscar por nombre o país" value={query} onChange={e=>{setQuery(e.target.value);setTarget("");}} />
            {loadError && <p role="alert">{loadError}</p>}
            {!pool && !loadError && <p role="status">Cargando equipos…</p>}

            <div className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="changeClubTarget"
                tip="Pool de equipos: clubes de la liga sin Presidente (ya están en el calendario) y equipos del catálogo mundial que aún no ha elegido nadie. Los ocupados no aparecen."
              >
                Equipo disponible
              </FieldLabel>
              <Select value={target} onValueChange={setTarget} disabled={filtered.length === 0}>
                <SelectTrigger id="changeClubTarget" className="min-h-11">
                  <SelectValue placeholder="Elige un equipo libre" />
                </SelectTrigger>
                <SelectContent className="max-h-80">
                  {filtered.map((team) => (
                    <SelectItem
                      key={team.leagueClubId ? `lc:${team.leagueClubId}` : `ct:${team.catalogTeamId}`}
                      value={team.leagueClubId ? `lc:${team.leagueClubId}` : `ct:${team.catalogTeamId}`}
                      disabled={team.occupied}
                      className="min-h-10"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Crest name={team.name} shortName={team.name.slice(0,3)} colors={team.colors} crestUrl={team.crestUrl} size="sm" />
                        <span>{team.name}</span>
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {team.league}
                        {team.occupied ? " · ocupado" : team.leagueClubId ? " · libre en la liga" : ""}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {filtered.length > 0
                  ? `${filtered.filter(team => !team.occupied).length} equipo(s) disponible(s) en esta búsqueda.`
                  : "No hay equipos que coincidan con la búsqueda."}
              </p>
            </div>

            <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              <p>
                Actual: <strong className="text-foreground"><ClubName name={president.clubName} /></strong> ·{" "}
                {president.squadSize} jugador(es) en plantilla ·{" "}
                {formatMoney(president.budget)} de presupuesto.
              </p>
            </div>

            <Button
              type="button"
              className="min-h-11 self-start"
              disabled={!target || busy}
              onClick={() => void submit()}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-4" aria-hidden="true" />
              )}
              Asignar este equipo
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Extra budget for official extra events
 * ------------------------------------------------------------------ */

export function GrantBudgetDialog({ president }: { president: PresidentView }) {
  const grantBudget = useMutation(api.adminOps.grantBudget);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(1);
  const [concept, setConcept] = useState("");
  const [requestId,renew]=useState(()=>crypto.randomUUID());
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const result = await grantBudget({
        requestId,
        presidentId: president.id,
        amount: Math.round(amount * 1_000_000),
        concept,
      });
      renew(crypto.randomUUID());
      toast.success("Presupuesto extra asignado", {
        description: `${president.displayName}: +${formatMoney(result.granted)} · nuevo presupuesto ${formatMoney(result.budget)}.`,
      });
      setOpen(false);
      setConcept("");
    } catch (cause) {
      toast.error("No se pudo asignar el presupuesto", {
        description: errorMessage(cause),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9"
        onClick={() => setOpen(true)}
      >
        <Wallet className="size-3.5" aria-hidden="true" />
        Presupuesto extra
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="display flex items-center gap-2">
              <Wallet className="size-4" aria-hidden="true" />
              Presupuesto extra para {president.displayName}
            </DialogTitle>
            <DialogDescription>
              Se suma a la asignación principal del Presidente y queda registrado en la auditoría
              con el evento oficial que lo motiva.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <FieldLabel
                  htmlFor="grantAmount"
                  tip="Cantidad en millones de euros que se sumará al presupuesto actual. Ej.: 2 = 2.000.000 €. Debe ser un importe positivo."
                >
                  Importe (millones €)
                </FieldLabel>
                <Input
                  id="grantAmount"
                  type="number"
                  min={0.1}
                  step={0.5}
                  className="h-11"
                  value={amount}
                  onChange={(event) => setAmount(Math.max(0, Number(event.target.value) || 0))}
                />
                <p className="text-xs text-muted-foreground">
                  Actual: {formatMoney(president.budget)}
                  {president.budgetExtra > 0
                    ? ` (incluye ${formatMoney(president.budgetExtra)} extra ya concedidos)`
                    : ""}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <FieldLabel
                  htmlFor="grantConcept"
                  tip="Motivo oficial del extra (evento, bonificación, sanción compensada…). Es obligatorio porque queda en la auditoría y lo ven los Presidentes en su historial."
                >
                  Evento oficial que lo motiva
                </FieldLabel>
                <Input
                  id="grantConcept"
                  className="h-11"
                  maxLength={140}
                  placeholder="Ej. Premio por campeonato de copa oficial"
                  value={concept}
                  onChange={(event) => setConcept(event.target.value)}
                  required
                />
              </div>
            </div>

            <Button
              type="button"
              className="min-h-11 self-start"
              disabled={busy || amount <= 0 || concept.trim().length < 3}
              onClick={() => void submit()}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Wallet className="size-4" aria-hidden="true" />
              )}
              Asignar {formatMoney(Math.round(amount * 1_000_000))}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Remove a president from the league
 * ------------------------------------------------------------------ */

export function RemovePresidentDialog({
  president,
  successors,
}: {
  president: PresidentView;
  successors: PresidentView[];
}) {
  const removePresident = useMutation(api.adminOps.removePresident);
  const [mode, setMode] = useState<"release" | "replace" | null>(null);
  const [confirm, setConfirm] = useState("");
  const [successorId, setSuccessorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const replacing = mode === "replace";
  const successor = successors.find((candidate) => candidate.id === successorId);
  const canSubmit = replacing ? Boolean(successor) : confirm.trim().toUpperCase() === "ELIMINAR";

  const show = (action: "release" | "replace") => {
    setConfirm("");
    setSuccessorId("");
    setError("");
    setMode(action);
  };

  const submit = async () => {
    if (!mode || !canSubmit || busy || (replacing && !successor)) return;
    setBusy(true);
    setError("");
    try {
      await removePresident({ presidentId: president.id, successorId: successor?.id });
      toast.success(replacing ? "Presidencia transferida" : "Presidente eliminado", {
        description: replacing
          ? `${successor?.displayName} recibe ${president.clubName} con su plantilla.`
          : president.clubName
            ? `${president.clubName} queda sin presidente. Los acuerdos pagados conservan el saldo y la plantilla del club.`
            : undefined,
      });
      setMode(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {president.clubId && (
        <Button type="button" size="sm" className="min-h-9" onClick={() => show("replace")}>
          <UserRoundCog className="size-3.5" aria-hidden="true" />
          Relevar presidente
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-9 border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
        onClick={() => show("release")}
      >
        <Trash2 className="size-3.5" aria-hidden="true" />
        {president.clubId ? "Liberar equipo" : "Eliminar"}
      </Button>

      <Dialog open={mode !== null} onOpenChange={(open) => { if (!open && !busy) setMode(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="display">
              {replacing
                ? `Relevar presidente de ${president.clubName}`
                : president.clubId
                  ? `Liberar ${president.clubName}`
                  : `Eliminar a ${president.displayName}`}
            </DialogTitle>
            <DialogDescription>
              {president.displayName} perderá su acceso a este torneo.{" "}
              {replacing
                ? "La nueva presidencia recibe el club, la plantilla, las formaciones y el presupuesto actual."
                : president.clubId
                  ? "Con traspasos ya pagados y pendientes, el club conserva saldo y plantilla hasta el relevo. En los demás casos, el club y sus jugadores quedan libres."
                  : null}
            </DialogDescription>
          </DialogHeader>

          {replacing ? (
            <label className="grid gap-1.5 text-sm font-medium">
              Nuevo presidente
              <select
                className="min-h-11 rounded-md border bg-background p-2"
                value={successorId}
                disabled={busy || !successors.length}
                onChange={(event) => {
                  setSuccessorId(event.target.value);
                  setError("");
                }}
              >
                <option value="">Selecciona una cuenta sin club</option>
                {successors.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.displayName === candidate.email || !candidate.email
                      ? candidate.displayName
                      : `${candidate.displayName} · ${candidate.email}`}
                  </option>
                ))}
              </select>
              {successors.length === 0 && (
                <span className="font-normal text-muted-foreground">
                  Crea o invita primero a un presidente sin equipo en Presidentes y roles.
                </span>
              )}
            </label>
          ) : (
            <label className="grid gap-1.5 text-sm font-medium">
              Escribe ELIMINAR para confirmar
              <Input
                className="h-11"
                placeholder="ELIMINAR"
                value={confirm}
                disabled={busy}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </label>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => setMode(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant={replacing ? "default" : "destructive"}
              disabled={!canSubmit || busy}
              onClick={() => void submit()}
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {replacing ? "Confirmar relevo" : president.clubId ? "Retirar presidencia" : "Eliminar presidente"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
