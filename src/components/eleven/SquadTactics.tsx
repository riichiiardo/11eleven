import { useEffect, useState } from "react";
import { rpc } from "@/infrastructure/supabase/client";
import { SectionCard } from "./SectionCard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2, Save, Shirt } from "lucide-react";
import { errorMessage } from "@/lib/errors";

type Tactics = { code: string; instructions: string };
type SavedTactics = Tactics & { previous: Tactics | null };

export function SquadTactics({
  clubId,
  competition,
  readOnly = false,
}: {
  clubId: string;
  readOnly?: boolean;
  competition: { id: string; name: string };
}) {
  const [saved, setSaved] = useState<SavedTactics | null>(null);
  const [draft, setDraft] = useState<Tactics>({ code: "", instructions: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    rpc<SavedTactics>("competition_tactics", {
      p_club: clubId,
      p_competition: competition.id,
    })
      .then((value) => {
        if (current) {
          setSaved(value);
          setDraft({ code: value.code, instructions: value.instructions });
        }
      })
      .catch((cause) => {
        if (current) setError(errorMessage(cause));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [clubId, competition.id, retry]);
  const dirty =
    saved !== null &&
    (draft.code.trim() !== saved.code ||
      draft.instructions !== saved.instructions);
  const save = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const value = await rpc<SavedTactics>("save_competition_tactics", {
        p_club: clubId,
        p_competition: competition.id,
        p_code: draft.code.trim(),
        p_instructions: draft.instructions,
      });
      setSaved(value);
      setDraft({ code: value.code, instructions: value.instructions });
      setNotice(`Código e instrucciones guardados para ${competition.name}.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };
  if (readOnly) {
    return (
      <div className="min-w-0 rounded-md border p-3">
        <p className="text-sm font-semibold">Código de táctica FC 27</p>
        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">Cargando código…</p>
        ) : error ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm">No se pudo cargar el código.</p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setError("");
                setLoading(true);
                setRetry((value) => value + 1);
              }}
            >
              Reintentar
            </Button>
          </div>
        ) : saved?.code ? (
          <code className="break-all text-sm">{saved.code}</code>
        ) : (
          <p className="text-sm text-muted-foreground">Sin código guardado.</p>
        )}
      </div>
    );
  }
  return (
    <SectionCard
      title={`Código e instrucciones de FC 27 · ${competition.name}`}
      icon={Shirt}
      accent="pitch"
    >
      <div className="space-y-4">
        <div>
          <label
            htmlFor="fc-tactics-code"
            className="mb-1.5 block text-sm font-semibold"
          >
            Código de táctica FC 27
          </label>
          <div className="flex max-w-md items-center gap-2">
            <Input
              id="fc-tactics-code"
              value={draft.code}
              maxLength={64}
              disabled={loading || busy || !saved}
              onChange={(event) => {
                setDraft({ ...draft, code: event.target.value });
                setNotice("");
              }}
              placeholder="Pega el código del juego"
              aria-describedby="fc-tactics-help"
              className="min-w-0 flex-1 font-mono"
            />
            <Button
              type="button"
              disabled={!dirty || busy || loading}
              onClick={save}
              className="shrink-0"
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              {busy ? "Guardando…" : "Guardar"}
            </Button>
          </div>
          <p
            id="fc-tactics-help"
            className="mt-1.5 text-xs text-muted-foreground"
          >
            Pega aquí el código que usarás para importar la táctica en FC 27. Se
            guarda para la competición seleccionada.
          </p>
        </div>
        <div>
          <label
            htmlFor="fc-tactics-instructions"
            className="mb-1.5 block text-sm font-semibold"
          >
            Instrucciones adicionales
          </label>
          <textarea
            id="fc-tactics-instructions"
            value={draft.instructions}
            maxLength={4000}
            disabled={loading || busy || !saved}
            onChange={(event) => {
              setDraft({ ...draft, instructions: event.target.value });
              setNotice("");
            }}
            rows={4}
            placeholder="Cambios, minutos y ajustes para tu equipo…"
            className="min-h-20 w-full max-w-xl resize-y rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm disabled:opacity-50"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Las instrucciones se guardan junto con el código mediante el botón
            Guardar.
          </p>
        </div>
        {saved?.previous && (
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">
              Código e instrucciones guardados antes del cambio
            </summary>
            <p className="mt-2 break-all font-mono">{saved.previous.code}</p>
            <p className="mt-2 whitespace-pre-wrap break-words">
              {saved.previous.instructions}
            </p>
          </details>
        )}
        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">
            Cargando táctica guardada…
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="text-sm text-destructive">
            {error}
            {!saved && !loading ? (
              <Button
                type="button"
                variant="outline"
                className="ml-2"
                onClick={() => {
                  setLoading(true);
                  setError("");
                  setRetry(retry + 1);
                }}
              >
                Reintentar
              </Button>
            ) : null}
          </div>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm text-emerald-700">
            {notice}
          </p>
        ) : dirty ? (
          <p role="status" className="text-sm text-muted-foreground">
            Cambios sin guardar.
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}
