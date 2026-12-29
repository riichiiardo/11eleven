import { searchKey } from "@/lib/club-search";
import { useState, useRef, useEffect } from "react";
import type { AppStateView } from "@/domain/appTypes";
import { api } from "@/services/backend/api";
import { formatMoney } from "@/domain/rulesEngine";
import { errorMessage, formatDate } from "@/lib/errors";
import { COACH_AVATARS } from "@/lib/coachAvatars";
import { fileToAvatarDataUrl } from "@/lib/images";
import { useAuth } from "@/hooks/use-auth";
import { useMutation } from "@/services/backend/react";
import { toast } from "sonner";
import { useNavigate, useOutletContext } from "react-router";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Crest } from "@/components/eleven/Crest";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Camera,
  Crown,
  Loader2,
  LogOut,
  Shield,
  ShieldCheck,
  Upload,
  User,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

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

export default function Profile() {
  const state = useOutletContext<AppStateView>();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const updateProfile = useMutation(api.tournament.updateProfile);
  const updateAvatar = useMutation(api.tournament.updateAvatar);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set());
  const [coachSearch, setCoachSearch] = useState("");
  const [preview, setPreview] = useState<{
    image: string | null;
    label: string;
  } | null>(null);
  const previewPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preview) previewPanel.current?.focus();
  }, [preview]);
  const coaches = COACH_AVATARS.filter((coach) =>
    searchKey(coach.name).includes(searchKey(coachSearch)),
  );
  const photo = preview ? preview.image : state.user.image;
  const loadFailed = (url: string) =>
    setUnavailable((previous) => new Set(previous).add(url));

  const serverNickname = (
    state.president?.nickname ?? state.user.nickname
  ).replace("@", "");
  const [nickname, setNickname] = useState(serverNickname);
  const [displayName, setDisplayName] = useState(state.user.name);
  const [saving, setSaving] = useState(false);

  // Adjust the form when the server profile changes, without an effect.
  const serverKey = `${serverNickname}|${state.user.name}`;
  const [draftKey, setDraftKey] = useState(serverKey);
  if (draftKey !== serverKey) {
    setDraftKey(serverKey);
    setNickname(serverNickname);
    setDisplayName(state.user.name);
  }

  const changed =
    nickname !== serverNickname || displayName !== state.user.name;
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!changed || saving) return;
    setSaving(true);
    try {
      await updateProfile({ nickname, displayName });
      toast.success("Perfil actualizado", {
        description:
          "Tu nombre público y tu nickname ya están visibles para el torneo.",
      });
    } catch (cause) {
      toast.error("No se pudo guardar el perfil", {
        description: errorMessage(cause),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const initials =
    state.user.name
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "P";

  const saveAvatar = async (image: string, description: string) => {
    setAvatarBusy(true);
    try {
      await updateAvatar({ image });
      setPreview(null);
      toast.success("Foto de perfil actualizada", { description });
    } catch (cause) {
      toast.error("No se pudo actualizar la foto", {
        description: errorMessage(cause),
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setAvatarBusy(true);
    try {
      const dataUrl = await fileToAvatarDataUrl(file);
      setPreview({ image: dataUrl, label: "Foto de tu dispositivo" });
    } catch (cause) {
      toast.error("No se pudo usar esa imagen", {
        description: errorMessage(cause),
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  const clearAvatar = async () => {
    setAvatarBusy(true);
    try {
      await updateAvatar({ image: undefined });
      setPreview(null);
      toast.success("Foto eliminada", {
        description: "Vuelves a mostrar tus iniciales.",
      });
    } catch (cause) {
      toast.error("No se pudo quitar la foto", {
        description: errorMessage(cause),
      });
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <header>
        <h1 className="display text-2xl">Perfil</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Tu cuenta es única; puedes presidir clubes distintos en torneos
          distintos con la misma cuenta y el mismo nickname.
        </p>
      </header>

      <nav aria-label="Secciones del perfil" className="flex flex-wrap gap-2">
        <Button asChild variant="outline" className="min-h-11">
          <a href="#cuenta">Cuenta y rol</a>
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <a href="#foto">Foto de perfil</a>
        </Button>
        {state.club && state.president && (
          <Button asChild variant="outline" className="min-h-11">
            <a href="#presidencia">Presidencia</a>
          </Button>
        )}
      </nav>
      <div
        id="cuenta"
        className="grid min-w-0 scroll-mt-24 gap-5 lg:grid-cols-3"
      >
        <SectionCard
          title="Cuenta"
          icon={User}
          className="lg:col-span-2"
          bodyClassName="p-4"
        >
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="displayName">Nombre real</Label>
                <Input
                  id="displayName"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  className="h-11"
                  maxLength={60}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Se usa en la auditoría del torneo y en tu perfil de
                  Presidente.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="nickname">Nickname público</Label>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-muted-foreground">
                    @
                  </span>
                  <Input
                    id="nickname"
                    value={nickname}
                    onChange={(event) => setNickname(event.target.value)}
                    className="h-11"
                    minLength={3}
                    maxLength={20}
                    required
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Así te ven los demás Presidentes en el mercado y en las
                  negociaciones.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                className="min-h-11"
                disabled={saving || !changed}
              >
                {saving ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Guardando…
                  </>
                ) : (
                  "Guardar cambios"
                )}
              </Button>
              {changed && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={saving}
                  onClick={() => {
                    setNickname(serverNickname);
                    setDisplayName(state.user.name);
                  }}
                >
                  Descartar cambios
                </Button>
              )}
              <span role="status" className="text-sm text-muted-foreground">
                {changed ? "Cambios sin guardar" : "Sin cambios"}
              </span>
            </div>
            <div className="break-all text-xs text-muted-foreground">
              {state.user.email}
            </div>
          </form>
        </SectionCard>

        <SectionCard title="Rol en el torneo" icon={ShieldCheck}>
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className="border-brand/30 bg-brand/10 text-primary"
              >
                Presidente
              </Badge>
              {state.isAdmin ? (
                <Badge
                  variant="outline"
                  className="border-gold/40 bg-gold/15 text-amber-800 dark:text-amber-300"
                >
                  <Crown className="size-3" aria-hidden="true" />
                  {state.adminRole === "principal"
                    ? "Administrador principal"
                    : "Co-Administrador"}
                </Badge>
              ) : null}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {state.isAdmin
                ? "Tu cuenta acumula ambos roles: presides un club y además administras el torneo. Las acciones administrativas quedan registradas con tu nombre."
                : "Los roles administrativos son un permiso dentro del torneo, no una cuenta distinta: puedes ser Presidente y Administrador a la vez."}
            </p>
            {state.isAdmin ? (
              <ul className="flex flex-wrap gap-1.5">
                {Object.entries(PERMISSION_LABELS).map(([key, label]) => (
                  <li
                    key={key}
                    className="rounded-md border bg-muted/50 px-2 py-0.5 text-xs font-medium text-muted-foreground"
                  >
                    {label}
                  </li>
                ))}
              </ul>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={handleSignOut}
            >
              <LogOut className="size-4" aria-hidden="true" />
              Cerrar sesión
            </Button>
          </div>
        </SectionCard>
      </div>

      <div id="foto" className="min-w-0 scroll-mt-24">
        <SectionCard
          title="Foto de perfil"
          icon={Camera}
          bodyClassName="flex flex-col gap-4"
        >
          <p className="max-w-3xl text-sm text-muted-foreground">
            Elige una foto de tu dispositivo o de la galería. Revisa la vista
            previa y pulsa «Guardar foto» para publicarla.
          </p>

          <div className="flex flex-wrap items-center gap-4">
            {photo && !unavailable.has(photo) ? (
              <img
                key={photo}
                src={photo}
                alt={`Foto de ${state.user.name}`}
                onError={() => loadFailed(photo)}
                className="size-20 rounded-full object-cover ring-2 ring-gold/50"
              />
            ) : (
              <span className="display flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-brand to-navy text-xl font-bold text-white ring-2 ring-gold/50">
                {initials}
              </span>
            )}

            <div className="flex min-w-0 w-full flex-col gap-2 sm:flex-1">
              <p className="text-xs text-muted-foreground">
                Formatos admitidos: JPG, PNG o WEBP. Las imágenes se procesan en
                tu navegador y solo se envía la versión ya recortada de 320 px.
              </p>
              <div className="flex flex-wrap gap-2">
                <label
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
                    avatarBusy && "pointer-events-none opacity-60",
                  )}
                >
                  <Upload className="size-4" aria-hidden="true" />
                  Subir desde mi dispositivo
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(event) => void handleFile(event)}
                    disabled={avatarBusy}
                  />
                </label>
                {state.user.image && photo ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={avatarBusy}
                    onClick={() =>
                      setPreview({ image: null, label: "Usar mis iniciales" })
                    }
                  >
                    <X className="size-4" aria-hidden="true" />
                    Quitar foto
                  </Button>
                ) : null}
                {avatarBusy ? (
                  <span className="inline-flex min-h-11 items-center gap-2 px-2 text-xs text-muted-foreground">
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Guardando…
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {preview && (
            <div
              ref={previewPanel}
              tabIndex={-1}
              aria-label="Vista previa de foto"
              role="group"
              className="scroll-mt-28 flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3"
            >
              <p role="status" className="w-full text-sm font-medium">
                Vista previa · {preview.label}
                {preview.image &&
                  unavailable.has(preview.image) &&
                  " · No se pudo cargar. Elige otra imagen."}
              </p>
              <Button
                type="button"
                className="min-h-11"
                disabled={
                  avatarBusy ||
                  (!!preview.image && unavailable.has(preview.image))
                }
                onClick={() =>
                  void (preview.image
                    ? saveAvatar(preview.image, preview.label)
                    : clearAvatar())
                }
              >
                {preview.image ? "Guardar foto" : "Confirmar eliminación"}
              </Button>
              <Button
                type="button"
                className="min-h-11"
                variant="outline"
                disabled={avatarBusy}
                onClick={() => setPreview(null)}
              >
                Cancelar
              </Button>
            </div>
          )}
          <fieldset className="min-w-0 rounded-xl border p-3">
            <legend className="mb-2 px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Galería de técnicos reales
            </legend>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Input
                type="search"
                aria-label="Buscar técnico"
                placeholder="Buscar técnico"
                value={coachSearch}
                onChange={(event) => setCoachSearch(event.target.value)}
                className="min-h-11 w-full sm:w-64"
              />
              <span role="status" className="text-sm text-muted-foreground">
                {coaches.length
                  ? `${coaches.length} de ${COACH_AVATARS.length} técnicos`
                  : "Sin coincidencias"}
              </span>
              <Button
                type="button"
                variant="ghost"
                disabled={!coachSearch}
                className="min-h-11"
                onClick={() => setCoachSearch("")}
              >
                Limpiar búsqueda
              </Button>
            </div>
            <ul className="grid grid-cols-2 min-[420px]:grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {coaches.map((coach) => {
                const selected = photo === coach.photo;
                const broken = unavailable.has(coach.photo);
                return (
                  <li key={coach.id} className="min-w-0 break-words">
                    <button
                      type="button"
                      disabled={avatarBusy}
                      aria-pressed={selected}
                      title={`Vista previa de ${coach.name}`}
                      onClick={() =>
                        setPreview(
                          coach.photo === state.user.image
                            ? null
                            : {
                                image: coach.photo,
                                label: coach.name,
                              },
                        )
                      }
                      className={cn(
                        "flex w-full flex-col items-center gap-1.5 rounded-lg border p-2 transition-colors",
                        selected
                          ? "border-primary bg-primary/10 ring-1 ring-primary"
                          : "hover:bg-accent",
                      )}
                    >
                      {broken ? (
                        <span className="display flex size-12 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
                          {coach.name
                            .split(/\s+/)
                            .map((part) => part[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                      ) : (
                        <img
                          src={coach.photo}
                          alt={coach.name}
                          loading="lazy"
                          onError={() => loadFailed(coach.photo)}
                          className="size-12 rounded-full bg-muted object-cover"
                        />
                      )}
                      <span className="w-full text-center text-xs font-semibold">
                        {coach.name}
                      </span>
                    </button>
                    <p className="mt-1 break-words text-center text-xs text-muted-foreground">
                      <a
                        className="underline"
                        href={coach.page}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {coach.author}
                      </a>
                      {" · "}
                      {coach.licenseUrl ? (
                        <a
                          className="underline"
                          href={coach.licenseUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {coach.license}
                        </a>
                      ) : coach.license === "Public domain" ? (
                        "Dominio público"
                      ) : (
                        coach.license
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              La galería muestra miniaturas recortadas. Los créditos enlazan al
              archivo original de Wikimedia Commons.
            </p>
          </fieldset>
        </SectionCard>
      </div>

      {state.club && state.president ? (
        <div id="presidencia" className="min-w-0 scroll-mt-24">
          <SectionCard title="Presidencia actual" icon={Shield}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <Crest
                name={state.club.name}
                shortName={state.club.shortName}
                colors={[state.club.colorPrimary, state.club.colorSecondary]}
                crestUrl={state.club.crestUrl}
                size="lg"
              />
              <div className="flex-1">
                <p className="display text-lg">{state.club.name}</p>
                <p className="text-sm text-muted-foreground">
                  {state.tournament?.name} · {state.tournament?.season}
                </p>
              </div>
              <dl className="num grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Desde
                  </dt>
                  <dd className="font-semibold">
                    {formatDate(state.president.joinedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Plantilla
                  </dt>
                  <dd className="font-semibold">
                    {state.president.squadSize} jugadores
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Presupuesto
                  </dt>
                  <dd className="font-semibold">
                    {formatMoney(state.budget.available)}
                  </dd>
                </div>
              </dl>
            </div>
          </SectionCard>
        </div>
      ) : null}
    </div>
  );
}
