import { CycleBoard } from "@/components/eleven/CycleBoard";
import { searchKey } from "@/lib/club-search";
import { Input } from "@/components/ui/input";
import { useVerifiedSeason } from "@/pages/app/use-dashboard-state";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { cn } from "@/lib/utils";
import type { AppStateView } from "@/domain/appTypes";
import { draftHeader } from "@/domain/draftEngine";
import { TOURNAMENT_STATUS_META } from "@/domain/rulesEngine";
import { useAuth } from "@/hooks/use-auth";
import { BrandLockup, ElevenMark } from "./Brand";
import { Crest, ClubName } from "./Crest";
import { LeagueManagerDialog } from "./LeagueManager";
import { Countdown, StatusPill, ToneDot } from "./SectionCard";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  BookOpen,
  Gauge,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Shield,
  Shirt,
  ShoppingBag,
  Search,
  X,
  Swords,
  Trophy,
  Tv,
  User,
  Users,
  UsersRound,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: string;
};

function navigation(state: AppStateView) {

  const groups: Array<{ title: string; items: NavItem[] }> = [
    { title: "Inicio", items: [{ label: "Inicio", to: "/dashboard", icon: LayoutDashboard, end: true }] },
    { title: "Mi club", items: [
      { label: "Resumen", to: "/dashboard/club", icon: Shield, end: true },
      { label: "Plantilla", to: "/dashboard/club/plantilla", icon: Users },
      { label: "Formación", to: "/dashboard/formacion", icon: Shirt },
    ] },
    { title: "Mercado", items: [
      { label: "Explorar", to: "/dashboard/mercado", icon: ShoppingBag, end: true },
      { label: "Negociaciones", to: "/dashboard/mercado/negociaciones", icon: Handshake },
      { label: "Draft", to: "/dashboard/draft", icon: Zap, badge: state.draft?.isMyTurn && state.draft.status === "en_curso" ? "Tu turno" : undefined },
    ] },
    { title: "Competición", items: [
      { label: "Resultados", to: "/dashboard/competicion", icon: Swords },
      { label: "Transmisiones", to: "/dashboard/transmision", icon: Tv },
      { label: "Equipos", to: "/dashboard/equipos", icon: UsersRound },
    ] },
    { title: "Comunidad", items: [
      { label: "Chat", to: "/dashboard/chat", icon: MessageCircle },
      { label: "Reglas del universo", to: "/dashboard/reglas", icon: BookOpen },
    ] },
  ];
  return groups;
}

const MOBILE_NAV: NavItem[] = [
  { label: "Inicio", to: "/dashboard", icon: LayoutDashboard, end: true },
  { label: "Club", to: "/dashboard/club", icon: Shield, end: true },
  { label: "Formación", to: "/dashboard/formacion", icon: Shirt },
  { label: "Mercado", to: "/dashboard/mercado", icon: ShoppingBag, end: true },
];

function navLinkClass({ isActive }: { isActive: boolean }) {
  return cn(
    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors",
    isActive
      ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm"
      : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
  );
}

function UserMenu({
  state,
  variant = "bar",
}: {
  state: AppStateView;
  variant?: "bar" | "inline";
}) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [leaguesOpen, setLeaguesOpen] = useState(false);
  const [brokenImage, setBrokenImage] = useState<string | null>(null);
  const photo = state.user.image;
  const displayName = state.user.name.trim() || state.user.nickname || state.president?.nickname || "Presidente";
  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-left transition-colors",
            variant === "bar"
              ? "hover:bg-accent"
              : "text-sidebar-foreground hover:bg-sidebar-accent",
          )}
        >
          {photo && brokenImage !== photo ? (
            <img
              key={photo}
              src={photo}
              alt=""
              onError={() => setBrokenImage(photo)}
              className="size-9 rounded-full object-cover ring-1 ring-gold/40"
            />
          ) : (
            <span className="display flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-brand to-navy text-sm font-bold text-white">
              {initials || "P"}
            </span>
          )}
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="truncate text-sm font-semibold">{displayName}</span>
            <span className="truncate text-xs text-muted-foreground">
              {state.president?.nickname ?? state.user.nickname} ·{" "}
              {state.isAdmin ? "Administrador" : "Presidente"}
            </span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <span className="block text-sm font-semibold">{displayName}</span>
          <span className="block text-xs font-normal text-muted-foreground">
            {state.user.email || "Cuenta sin correo"}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate("/dashboard/perfil")}>
          <User className="mr-2 size-4" aria-hidden="true" />
          Mi perfil
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate("/dashboard/reglas")}>
          <BookOpen className="mr-2 size-4" aria-hidden="true" />
          Reglas del universo
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setLeaguesOpen(true)}>
          <Trophy className="mr-2 size-4" aria-hidden="true" />
          Mis universos
        </DropdownMenuItem>
        {state.isAdmin ? (
          <DropdownMenuItem onClick={() => navigate("/dashboard/admin")}>
            <Gauge className="mr-2 size-4" aria-hidden="true" />
            Administración
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
          <LogOut className="mr-2 size-4" aria-hidden="true" />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
      <LeagueManagerDialog
        open={leaguesOpen}
        onOpenChange={setLeaguesOpen}
        leagues={state.leagues}
      />
    </DropdownMenu>
  );
}

const terms: Record<string, string> = {
  "/dashboard/club": "mi club resumen táctica convocatoria",
  "/dashboard/club/plantilla": "jugadores reservas banca once",
  "/dashboard/formacion": "alineación táctica titulares esquema",
  "/dashboard/mercado": "fichajes agentes libres pool",
  "/dashboard/mercado/negociaciones":
    "ofertas traspasos acuerdos recibidas enviadas",
  "/dashboard/competicion": "clasificación jornadas estadísticas partidos",
  "/dashboard/transmision": "vídeos grabaciones directo",
  "/dashboard/equipos": "clubes comparar",
  "/dashboard/reglas": "reglamento normas",
  "/dashboard/chat": "mensajes bandeja",
};

function MoreSheet({
  state,
  desktop = false,
}: {
  state: AppStateView;
  desktop?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const groups = navigation(state);
  const access: NavItem[] = [
    { label: "Mi perfil", to: "/dashboard/perfil", icon: User },
  ];
  if (state.isAdmin)
    access.push({
      label: "Administración",
      to: "/dashboard/admin",
      icon: Gauge,
    });
  const words = searchKey(query).split(/\s+/);
  const matches = [...groups, { title: "Cuenta", items: access }]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const index = searchKey(
          [group.title, item.label, terms[item.to]].join(" "),
        );
        return words.every((word) => index.includes(word));
      }),
    }))
    .filter((group) => group.items.length > 0);
  const count = matches.reduce((sum, group) => sum + group.items.length, 0);
  function toggle(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }
  const navigate = useNavigate();
  const first = matches[0]?.items[0];

  return (
    <Sheet open={open} onOpenChange={toggle}>
      <SheetTrigger asChild>
        {desktop ? (
          <button
            type="button"
            className="mt-4 flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-3 text-sm font-semibold text-white hover:bg-white/20"
          >
            <Search className="size-4" aria-hidden="true" /> Buscar sección
          </button>
        ) : (
          <button
            type="button"
            className="flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold text-muted-foreground"
          >
            <Menu className="size-5" aria-hidden="true" /> Más
          </button>
        )}
      </SheetTrigger>
      <SheetContent
        side={desktop ? "right" : "bottom"}
        className={cn(
          "flex min-w-0 flex-col gap-0 overflow-hidden",
          desktop ? "w-full sm:max-w-md" : "max-h-[88dvh] rounded-t-2xl",
        )}
      >
        <SheetHeader className="shrink-0 gap-1 border-b p-4">
          <SheetTitle className="display text-base">Navegación</SheetTitle>
          <SheetDescription className="truncate pr-6">
            {state.president?.clubName ? <ClubName name={state.president.clubName} /> : state.tournament?.name ?? "Torneo"} ·{" "}
            {state.tournament?.season}
          </SheetDescription>
          <div className="relative mt-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              type="search"
              aria-label="Buscar sección"
              placeholder="Buscar sección o tarea"
              className="min-h-11 pl-9 pr-11 text-base [&::-webkit-search-cancel-button]:hidden"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.nativeEvent.isComposing &&
                  first &&
                  count === 1
                ) {
                  event.preventDefault();
                  toggle(false);
                  navigate(first.to);
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="absolute right-0 top-0 grid size-11 place-items-center"
                aria-label="Limpiar búsqueda de secciones"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <p role="status" className="mt-1 text-sm text-muted-foreground">
            {count
              ? count === 1
                ? "1 sección"
                : `${count} secciones`
              : "Sin coincidencias. Prueba con otro término."}
          </p>
        </SheetHeader>
        <nav
          aria-label="Accesos por sección"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {matches.map((group) => (
            <section key={group.title} className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {group.title}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => toggle(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-12 min-w-0 items-center gap-2 rounded-lg border px-2 py-2 text-sm font-semibold hover:bg-accent",
                        isActive
                          ? "border-primary bg-primary/10 text-primary"
                          : "bg-card",
                      )
                    }
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 break-words">{item.label}</span>{item.label==="Mercado" && <CycleBoard mode="counter"/>}{item.label==="Mercado" && <CycleBoard mode="counter"/>}
                  </NavLink>
                ))}
              </div>
            </section>
          ))}
          {!desktop && !query && (
            <div className="border-t pt-3">
              <UserMenu state={state} />
            </div>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

export function AppShell({
  state,
  children,
  notifications,
}: {
  state: AppStateView | null | undefined;
  children: ReactNode;
  notifications?: ReactNode;
}) {
  const verifiedSeason = useVerifiedSeason();
  if (!state) return <AppLoading />;
  const tournament = state.tournament;
  const draftMeta = tournament ? draftHeader(tournament.status, state.draft?.status) : null;
  const statusMeta = draftMeta ?? (tournament ? TOURNAMENT_STATUS_META[tournament.status] : null);
  const lockAt = state.nextEvent?.lockAt ?? null;

  return (
    <div className="min-h-screen bg-background lg:flex">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3 focus:text-foreground"
      >
        Saltar al contenido
      </a>
      {/* Desktop rail */}
      <aside className="rail-surface sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-white/5 px-3 py-5 lg:flex">
        <div className="px-1">
          <BrandLockup />
        </div>

        {state.club ? (
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-3">
            <Crest
              name={state.club.name}
              shortName={state.club.shortName}
              colors={[state.club.colorPrimary, state.club.colorSecondary]}
              crestUrl={state.club.crestUrl}
              size="md"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{state.club.name}</p>
              <p className="truncate text-xs text-white/75">
                {state.president?.nickname} · {state.club.league}
              </p>
            </div>
          </div>
        ) : null}

        <MoreSheet state={state} desktop />
        <nav className="scroll-thin mt-5 min-h-0 flex-1 overflow-y-auto pr-1">
          {navigation(state).map((group) => {
            const items = group.items;
            return (
              <div key={group.title} className="mb-4">
                <p className="px-3 pb-1.5 text-xs font-bold uppercase tracking-[0.18em] text-white/75">
                  {group.title}
                </p>
                <div className="flex flex-col gap-0.5">
                  {items.map((item) => (
                    <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
                      <item.icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
          <div className="flex min-h-16 items-center gap-3 px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
              {state.club ? (
                <Crest name={state.club.name} crestUrl={state.club.crestUrl} size="sm" />
              ) : <ElevenMark className="size-8" />}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">
                  {state.club?.name ?? "11Eleven"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {draftMeta?.label ?? state.president?.nickname ?? state.user.nickname}
                </p>
              </div>
            </div>

            <div className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">
              <div className="min-w-0">
                <p className="display truncate text-sm">{tournament?.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {state.tournament?.resultsVisible && verifiedSeason
                    ? `Liga del club: ${verifiedSeason.name} · ${verifiedSeason.season}${verifiedSeason.round ? ` · Jornada ${verifiedSeason.round}` : ""}`
                    : tournament?.totalMatchdays
                      ? `${tournament.season} · Jornada ${tournament.currentMatchday} de ${tournament.totalMatchdays}`
                      : tournament?.season}
                </p>
              </div>
              {statusMeta ? (
                <StatusPill className={statusMeta.className}>
                  <ToneDot tone={statusMeta.tone} />
                  {statusMeta.label}
                </StatusPill>
              ) : null}
            </div>

            <div className="ml-auto flex items-center gap-2">
              {lockAt ? (
                <span className="hidden items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-xs md:inline-flex">
                  <span className="font-semibold uppercase tracking-wide text-muted-foreground">
                    Cierre de alineación
                  </span>
                  <Countdown target={lockAt} label="" className="text-xs" compact />
                </span>
              ) : null}
              {notifications}
              <UserMenu state={state} />
            </div>
          </div>
        </header>

        <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 px-4 pb-28 pt-4 lg:px-6 lg:pb-8">{children}</main>
      </div>

      {/* Mobile navigation */}
      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-40 flex items-stretch gap-1 border-t bg-card/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur lg:hidden"
      >
        {MOBILE_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                "flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold",
                isActive ? "bg-primary/10 text-primary" : "text-muted-foreground",
              )
            }
          >
            <item.icon className="size-5" aria-hidden="true" />
            {item.label}
          </NavLink>
        ))}
        <MoreSheet state={state} />
      </nav>
    </div>
  );
}

export function AppLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-deep">
      <div className="flex flex-col items-center gap-3 text-white/70">
        <ElevenMark className="size-12 animate-pulse" />
        <p className="text-xs font-semibold uppercase tracking-[0.2em]">
          Cargando el centro de control
        </p>
      </div>
    </div>
  );
}

export function AppError({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md text-center">
        <p className="display text-lg">{title}</p>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
      </div>
    </div>
  );
}
