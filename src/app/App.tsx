import { accessError } from "@/lib/access-error";
import { Toaster } from "@/components/ui/sonner";
import { RequireAuth } from "@/components/RequireAuth";
import { BackendAuthProvider } from "@/services/backend/BackendAuthProvider";
import React, { StrictMode, lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";

// Lazy load route components for better code splitting
const Landing = lazy(() => import("../pages/Landing.tsx"));
const AuthPage = lazy(() => import("../pages/Auth.tsx"));
const DashboardLayout = lazy(() => import("../pages/app/DashboardLayout.tsx"));
const HomePage = lazy(() => import("../pages/app/Home.tsx"));
const ClubPage = lazy(() => import("../pages/app/Club.tsx"));
const SquadPage = lazy(() => import("../pages/app/Squad.tsx"));
const PlayerStatusPage = lazy(() => import("../pages/app/PlayerStatus.tsx"));
const FormationPage = lazy(() => import("../pages/app/Formation.tsx"));
const MarketPage = lazy(() => import("../pages/app/Market.tsx"));
const NegotiationsPage = lazy(() => import("../pages/app/Negotiations.tsx"));
const DraftPage = lazy(() => import("../pages/app/Draft.tsx"));
const CompetitionPage = lazy(() => import("../pages/app/Competition.tsx"));
const BroadcastPage = lazy(() => import("../pages/app/BroadcastPage.tsx"));
const TeamsPage = lazy(() => import("../pages/app/Teams.tsx"));
const RulesPage = lazy(() => import("../pages/app/Rules.tsx"));
const ProfilePage = lazy(() => import("../pages/app/Profile.tsx"));
const ChatPage = lazy(() => import("../pages/app/Chat.tsx"));
const AdminPage = lazy(() => import("../pages/app/Admin.tsx"));
const NotFound = lazy(() => import("../pages/NotFound.tsx"));

// Simple loading fallback for route transitions
function RouteLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-navy-deep">
      <div className="animate-pulse text-xs font-semibold uppercase tracking-[0.2em] text-white/70">
        Cargando 11Eleven…
      </div>
    </div>
  );
}

/** Hard guard so runtime errors never leave the preview as a blank page. */
class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string; stack: string }
> {
  state = { hasError: false, message: "", stack: "" };
  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error.message || "Unknown runtime error",
      stack: error.stack || "",
    };
  }
  componentDidCatch(err: Error) {
    console.error("[WebContainer preview] Root crash:", err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-6">
          <div className="max-w-lg text-center">
            <p className="text-sm font-semibold">No pudimos cargar esta sección</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {accessError(new Error(this.state.message)) ?? "Vuelve a cargar la sección. Tu sesión se conservará."}
            </p>
            <button type="button" className="mt-4 rounded border px-4 py-2" onClick={() => window.location.reload()}>
              Reintentar
            </button>
            {import.meta.env.DEV && this.state.stack && (
              <pre className="mt-3 text-left text-xs leading-4 text-muted-foreground/80 max-h-40 overflow-auto rounded border border-border/60 p-2">
                {this.state.stack}
              </pre>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}


// GitHub Pages serves the build under /11eleven/ (vite --base), dev serves it
// at /. BASE_URL covers both without branching on environment.
const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, "") || "/";



export function App() {
  return (
  <StrictMode>
    <RootErrorBoundary>
      <BackendAuthProvider>
        <BrowserRouter basename={routerBasename}>
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route
                path="/auth"
                element={<AuthPage redirectAfterAuth="/dashboard" />}
              />
              <Route
                path="/dashboard"
                element={
                  <RequireAuth>
                    <DashboardLayout />
                  </RequireAuth>
                }
              >
                <Route index element={<HomePage />} />
                <Route path="club" element={<ClubPage />} />
                <Route path="club/plantilla" element={<SquadPage />} />
                <Route path="club/estado" element={<PlayerStatusPage />} />
                <Route path="formacion" element={<FormationPage />} />
                <Route path="mercado" element={<MarketPage />} />
                <Route
                  path="mercado/negociaciones"
                  element={<NegotiationsPage />}
                />
                <Route path="draft" element={<DraftPage />} />
                <Route path="competicion" element={<CompetitionPage />} />
                <Route path="transmision" element={<BroadcastPage />} />
                <Route path="equipos" element={<TeamsPage />} />
                <Route path="reglas" element={<RulesPage />} />
                <Route path="perfil" element={<ProfilePage />} />
                <Route path="chat" element={<ChatPage />} />
                <Route path="admin" element={<AdminPage />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        <Toaster />
      </BackendAuthProvider>
    </RootErrorBoundary>
  </StrictMode>
  );
}
