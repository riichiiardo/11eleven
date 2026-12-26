import { accessError, expiredSessionMessage } from "@/lib/access-error";
import { supabase } from "@/infrastructure/supabase/client";
import { Link } from "react-router";

export function DashboardUnavailable({ title, onRetry, cause }: { title: string; cause?: Error; onRetry?: () => void }) {
  const message = accessError(cause);
  return (
    <section role="status" className="card-soft mx-auto flex max-w-[900px] flex-col gap-3 p-6">
      <h1 className="display text-2xl">{title}</h1>
      <p>{message ?? "No se pudieron cargar los datos de esta sección. Puedes reintentar o revisar tu liga y equipo."}</p>
      {message === expiredSessionMessage ? (
        <button type="button" className="underline" onClick={() => void supabase.auth.signOut({ scope: "local" })}>
          Volver a iniciar sesión
        </button>
      ) : (
      <div className="flex gap-4">
        <button type="button" onClick={onRetry ?? (() => window.location.reload())} className="underline">Reintentar</button>
        {!message && <Link to="/dashboard/perfil" className="underline">Revisar mi perfil</Link>}
      </div>
      )}
    </section>
  );
}
