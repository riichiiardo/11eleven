import { Crest } from "@/components/eleven/Crest";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rpc } from "@/infrastructure/supabase/client";
import { errorMessage } from "@/lib/errors";
import { queryStore } from "@/services/backend/query-store";

type Club = { id: string; name: string; crestUrl?: string | null };

export function UniverseSettings({
  name,
  membershipKey,
}: {
  name: string;
  membershipKey: string;
}) {
  const [newName, setNewName] = useState(name);
  const [pool, setPool] = useState<Club[]>([]);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [poolError, setPoolError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    rpc<Club[]>("admin_universe_pool").then(
      (clubs) => {
        if (active) {
          setPool(clubs);
          setPoolError("");
        }
      },
      (cause) => {
        if (active) setPoolError(errorMessage(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, membershipKey]);

  async function save(
    event: FormEvent<HTMLFormElement>,
    action: "name" | "club",
  ) {
    event.preventDefault();
    setBusy(true);
    try {
      if (action === "name") {
        await rpc("admin_rename_universe", { p_name: newName.trim() });
        toast.success("Nombre del universo guardado");
      } else {
        await rpc("admin_include_universe_club", { p_club: selected });
        setPool((clubs) => clubs.filter((club) => club.id !== selected));
        setSelected("");
        toast.success("Club incorporado al universo");
      }
      queryStore.invalidateAll();
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard title="Configuración del universo">
      <div className="space-y-4">
        <form
          onSubmit={(event) => void save(event, "name")}
          className="flex flex-wrap items-end gap-2"
        >
          <label className="space-y-1">
            Nombre del universo
            <Input
              required
              maxLength={100}
              value={newName}
              disabled={busy}
              onChange={(event) => setNewName(event.target.value)}
            />
          </label>
          <Button disabled={busy || !newName.trim() || newName.trim() === name}>
            Guardar nombre
          </Button>
        </form>
        <form
          onSubmit={(event) => void save(event, "club")}
          className="flex flex-wrap items-end gap-2"
        >
          <div className="grid min-w-0 gap-1">
            <label htmlFor="universe-pool">Club fuera del universo</label>
            <Select value={selected} disabled={busy || !pool.length} onValueChange={setSelected}>
              <SelectTrigger id="universe-pool" className="min-h-11 w-full">
                <SelectValue placeholder="Selecciona un club del pool" />
              </SelectTrigger>
              <SelectContent>
                {pool.map(club => (
                  <SelectItem key={club.id} value={club.id}>
                    <span className="flex min-w-0 items-center gap-2">
                      <Crest name={club.name} size="sm" crestUrl={club.crestUrl} decorative />
                      <span className="truncate">{club.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button disabled={busy || !selected}>Incorporar al universo</Button>
        </form>
        {poolError && (
          <div className="flex items-center gap-2">
            <p role="alert">{poolError}</p>
            <Button
              variant="outline"
              onClick={() => {
                setPoolError("");
                setAttempt((n) => n + 1);
              }}
            >
              Reintentar
            </Button>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
