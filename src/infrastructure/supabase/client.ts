import type { DatabaseProjection } from "./schema.generated";
import {
  createClient,
  type SupabaseClient,
  type Session,
} from "@supabase/supabase-js";

/**
 * 11Eleven — capa de acceso a datos (Supabase).
 *
 * Reemplaza a Convex: lecturas directas del navegador con la anon key
 * (RLS limita cada tabla a miembros/administradores de la liga) y escrituras
 * exclusivamente por RPCs security definer (supabase/rpc.sql).
 */

// Normaliza los valores: quita comillas envolventes, espacios, y a la URL le
// añade https:// si falta y le quita la barra final.
const clean = (v: string) =>
  v
    .trim()
    .replace(/^["']+/, "")
    .replace(/["',;]+$/, "");

// Variables inyectadas por la plataforma durante el build.
const envUrl = clean((import.meta.env.VITE_SUPABASE_URL ?? "") as string);
const envKey = clean((import.meta.env.VITE_SUPABASE_ANON_KEY ?? "") as string);

const rawUrl = envUrl;
const anonKey = envKey;

/** Health-check real de Auth contra el proyecto dado (o el actual). */
export async function testSupabaseConnection(
  projectUrl?: string,
  anonKeyValue?: string,
): Promise<{ ok: boolean; detail: string }> {
  const base = projectUrl ? normalizeProjectUrl(projectUrl) : supabaseUrl;
  const key = anonKeyValue || anonKey;
  const host = base.replace(/^https?:\/\//, "");
  if (!/^https:\/\//i.test(base)) {
    return { ok: false, detail: "Sin Project URL configurada todavía." };
  }
  if (!key) {
    return { ok: false, detail: "Falta la anon key." };
  }
  try {
    const res = await fetch(`${base}/auth/v1/health`, {
      headers: { apikey: key },
    });
    if (res.ok) return { ok: true, detail: `${host} responde correctamente.` };
    const text = await res.text();
    return {
      ok: false,
      detail: `HTTP ${res.status} desde ${host}: ${text.slice(0, 160)}`,
    };
  } catch (cause) {
    return {
      ok: false,
      detail: `No se pudo conectar con ${host}: ${cause instanceof Error ? cause.message : "error de red"}`,
    };
  }
}

/** Normaliza la Project URL: comillas/espacios fuera, https://, sin barra final.
 *  Si se pegó el link del dashboard o una ruta interna del API, la reduce a la
 *  raíz del proyecto: https://<ref>.supabase.co */
function normalizeProjectUrl(raw: string): string {
  let u = clean(raw);
  if (!u) return "";
  // Link del dashboard (https://supabase.com/dashboard/project/<ref>) → ref.
  const dash = u.match(
    /^https?:\/\/[^/]*supabase\.com\/(?:dashboard\/)?project\/([a-z0-9]+)/i,
  );
  if (dash) return `https://${dash[1]}.supabase.co`;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  // Rutas internas pegadas por error (/rest/v1, /auth/v1, ...).
  u = u.replace(/\/(?:rest|auth|realtime|storage|functions)\/v1$/i, "");
  return u.replace(/\/+$/, "");
}

const url = normalizeProjectUrl(rawUrl);

/** Motivo por el que Supabase no está listo, o null si la configuración es correcta. */
export const supabaseConfigError: string | null =
  !url || !anonKey
    ? "El servicio de acceso no está configurado. Contacta con soporte."
    : null;

if (supabaseConfigError) {
  // En preview sin variables, no romper el render: los hooks devolverán error.
  console.warn(`[11Eleven] ${supabaseConfigError}`);
} else {
  if (import.meta.env.DEV) console.info("[11Eleven] Supabase conectado.");
}

// Capture the result before the lazy auth page mounts. Never retain URL tokens.
const recoveryError = typeof window === "undefined" ? null :
  new URLSearchParams(window.location.hash.slice(1)).get("error_code")
  ?? new URLSearchParams(window.location.search).get("error_code");
let recoveryState: "expired" | "verified" | null = recoveryError === "otp_expired" ? "expired" : null;

export function getRecoveryState() {
  return recoveryState;
}

export function clearRecoveryState() {
  recoveryState = null;
}

export const supabase: SupabaseClient<DatabaseProjection> = createClient<DatabaseProjection>(
  url || "http://localhost:54321",
  anonKey || "missing-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);

supabase.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" && session) recoveryState = "verified";
  if (event === "SIGNED_OUT" || event === "USER_UPDATED") clearRecoveryState();
});

/** URL efectiva que usa el cliente (para diagnóstico). */
export const supabaseUrl = url || "http://localhost:54321";

/** URL pública donde Supabase debe devolver al usuario tras recuperar acceso. */
export function getAuthRedirectUrl(): string {
  const configuredOrigin = clean(
    (import.meta.env.VITE_PUBLIC_APP_URL ?? "") as string,
  ).replace(/\/+$/, "");
  if (configuredOrigin) return `${configuredOrigin}/auth`;
  // Recovery links must never point to a transient local preview. The public
  // deployment is the canonical callback unless an environment explicitly
  // overrides it with VITE_PUBLIC_APP_URL.
  return "https://riichiiardo.github.io/11eleven/auth";
}

/* ------------------------------------------------------------------ *
 * Auth: sesión y helpers
 * ------------------------------------------------------------------ */

export async function getSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/** Ejecuta un RPC security definer y devuelve data o lanza con el mensaje. */
export async function rpc<T = unknown>(
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error, status } = await supabase.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { status, code: error.code });
  return data as T;
}

/** Ejecuta una lectura y lanza con el mensaje si falla (patrón uniforme). */
export async function select<T>(
  query: PromiseLike<{ data: T | null; error: { message: string } | null }>,
): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
