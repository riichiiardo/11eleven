import { supabaseUrl } from "@/infrastructure/supabase/client";

/** Envuelve fallos de red en un mensaje accionable con la URL real usada. */
export function throwNetwork(cause: unknown): never {
  if (cause instanceof TypeError && /fetch/i.test(cause.message)) {
    throw new Error(
      `No se pudo conectar con Supabase (${supabaseUrl}). Comprueba tu conexión o que la URL del proyecto sea correcta.`,
    );
  }
  throw cause;
}
