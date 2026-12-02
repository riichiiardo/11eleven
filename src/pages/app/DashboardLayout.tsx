import { Button } from "@/components/ui/button";
import { rpc } from "@/infrastructure/supabase/client";
import { useEffect, useState } from "react";
import { api } from "@/services/backend/api";
import { errorMessage } from "@/lib/errors";
import { AppError, AppLoading, AppShell } from "@/components/eleven/AppShell";
import {
  useEnsureTournament,
  useTournamentState,
} from "@/hooks/use-tournament";
import { useMutation, useQuery } from "@/services/backend/react";
import { toast } from "sonner";
import { Link, Outlet, useLocation, useSearchParams } from "react-router";
import ClubSelection from "./ClubSelection";
import LeagueGate from "./LeagueGate";
import HomePage from "./Home.tsx";
import ClubPage from "./Club.tsx";
import SquadPage from "./Squad.tsx";
import FormationPage from "./Formation.tsx";
import { DashboardStateProvider } from "./dashboard-context";
import { SectionErrorBoundary } from "@/components/eleven/SectionErrorBoundary";
import { TransferNotifications } from "@/components/eleven/TransferNotifications";
import { ChatNotificationLink } from "@/components/eleven/ChatNotificationLink";

export default function DashboardLayout() {
  const { state, isLoading } = useTournamentState();
  const { error } = useEnsureTournament(state === null);
  const location = useLocation();
  const joinLeague = useMutation(api.leagues.joinLeague);
  const profile = useQuery(api.users.currentUser);

  const [searchParams, setSearchParams] = useSearchParams();
  const inviteCode = searchParams.get("invitar")?.trim().toLowerCase() ?? null;
  const [preview, setPreview] = useState<{ token: string; name: string | null }>();
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (!inviteCode) return;
    let active = true;
    rpc<string | null>("preview_universe_invite", { p_token: inviteCode })
      .then((name) => { if (active) setPreview({ token: inviteCode, name }); })
      .catch(() => { if (active) setPreview({ token: inviteCode, name: null }); });
    return () => { active = false; };
  }, [inviteCode]);

  function dismissInvite() {
    const next = new URLSearchParams(searchParams);
    next.delete("invitar");
    setSearchParams(next, { replace: true });
  }

  async function acceptInvite(code: string) {
    setAccepting(true);
    try {
      const result = await joinLeague({ code });
      toast.success(`Te uniste a ${result.name}`);
      dismissInvite();
    } catch (cause) {
      toast.error("No se pudo aceptar la invitación", { description: errorMessage(cause) });
    } finally {
      setAccepting(false);
    }
  }

  if (inviteCode) {
    const name = preview?.token === inviteCode ? preview.name : undefined;
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 p-6">
        <h1 className="text-2xl font-semibold">Invitación a un universo</h1>
        <p role="status">
          {name === undefined ? "Comprobando invitación…"
            : name === null ? "La invitación no está disponible."
            : `Te invitan a ${name}. Confirma para unirte y activarlo.`}
        </p>
        <div className="flex gap-2">
          <Button disabled={!name || accepting} onClick={() => void acceptInvite(inviteCode)}>Unirme</Button>
          <Button disabled={accepting} variant="outline" onClick={dismissInvite}>Cancelar</Button>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <AppError
        title="No se pudo inicializar la aplicación"
        description={error}
      />
    );
  }

  if (isLoading || state === null || state === undefined) {
    return <AppLoading />;
  }

  // Without a league the create/join gate replaces the whole control room.
  if (state.needsLeague) {
    return <LeagueGate state={state} />;
  }

  if (state.needsClub) {
    // Administration stays reachable while the Administrator still owes the
    // club-selection step: the "Omitir elección y configurar reglas primero"
    // button lands on /dashboard/admin, and without this bypass the layout
    // kept re-rendering ClubSelection forever (rules were unreachable).
    const onAdminRoute = location.pathname
      .replace(/\/+$/, "")
      .endsWith("/dashboard/admin");
    if (!(state.isAdmin && onAdminRoute)) {
      return <ClubSelection state={state} />;
    }
  }

  const routePath = location.pathname.replace(/\/+$/, "");
  const fallbackPage = routePath.endsWith("/club/plantilla") ? (
    <SquadPage state={state} />
  ) : routePath.endsWith("/formacion") ? (
    <FormationPage state={state} />
  ) : routePath.endsWith("/club") ? (
    <ClubPage state={state} />
  ) : (
    <HomePage state={state} />
  );
  const isCoreDashboardRoute =
    routePath === "/dashboard" ||
    routePath.endsWith("/dashboard/club") ||
    routePath.endsWith("/dashboard/club/plantilla") ||
    routePath.endsWith("/dashboard/formacion");
  return (
    <DashboardStateProvider state={state}>
      <AppShell state={state} notifications={!state.needsClub && (
        <>
          {state.tournament && <ChatNotificationLink key={`${state.user.id}:${state.tournament.id}`} tournamentId={state.tournament.id} />}
          <TransferNotifications key={`${state.user.id}:${state.tournament?.id ?? ""}`} />
        </>
      )}>
        {profile && !profile.nickname && (
          <aside className="card-soft mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
            <p>Elige el alias público que verán los demás presidentes.</p>
            <Button asChild variant="outline"><Link to="/dashboard/perfil">Elegir alias</Link></Button>
          </aside>
        )}
        <SectionErrorBoundary key={location.pathname}>
          {isCoreDashboardRoute ? fallbackPage : <Outlet context={state} />}
        </SectionErrorBoundary>
      </AppShell>
    </DashboardStateProvider>
  );
}
