import { TRANSFER_MODES } from "@/domain/transfer-modes";
import { useEffect, useState } from "react";
import { rpc } from "@/infrastructure/supabase/client";
import {
  DRAFT_POSITIONS,
  validSofifaUrl,
  prelistEntrySchema,
  validatePrelist,
  type PrelistData,
} from "@/lib/draft-prelist";
import { SectionCard } from "@/components/eleven/SectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ClipboardList } from "lucide-react";
import { formatMoney } from "@/domain/rulesEngine";
import { DraftReviews } from "./DraftReviews";
import { DraftOutgoing } from "./DraftOutgoing";

type PoolMatch = { name: string; sofifa_id: number; value: number; nationality: string; ovr: number; position: string; source: string };
const selectClass = "w-full min-h-11 rounded-md border bg-background p-2";

function DraftReplacements() {
  const [entries, setEntries] = useState<{id:string;name:string;reviewNote:string}[]>([]);
  const [values,setValues] = useState<Record<string,string>>({});
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => void rpc<typeof entries>("draft_replacement_entries").then(rows=>{if(active)setEntries(rows);}).catch(()=>{});
    refresh();
    const timer=window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 10000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[]);
  if(!entries.length && !message) return null;
  return <section className="space-y-2 rounded border p-3" aria-label="Altas devueltas">
    <h3 className="font-semibold">Altas devueltas</h3>
    {entries.map(entry=><form key={entry.id} className="flex flex-wrap items-end gap-2" onSubmit={async e=>{
      e.preventDefault();setBusy(true);setMessage("");
      try {
        await rpc("draft_submit_replacement",{p_entry:entry.id,p_sofifa:values[entry.id]});
        setEntries(current=>current.filter(x=>x.id!==entry.id));setMessage("Reemplazo enviado para revisión.");
      } catch(cause){setMessage(cause instanceof Error?cause.message:"No se pudo enviar el reemplazo.");}
      finally{setBusy(false);}
    }}>
      <p className="w-full">{entry.reviewNote || entry.name}</p>
      <label>ID de SoFIFA del agente libre<Input required inputMode="numeric" pattern="[1-9][0-9]*" value={values[entry.id]??""} onChange={e=>setValues({...values,[entry.id]:e.target.value})}/></label>
      <Button type="submit" disabled={busy}>Enviar reemplazo</Button>
    </form>)}
    {message && <p role="status">{message}</p>}
  </section>;
}

export function DraftPrelist({ presidentId }: { presidentId: string | null }) {
  const [data, setData] = useState<PrelistData | null>(null);
  const [saved, setSaved] = useState<PrelistData | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState<"owned" | "new">("owned");
  const [transferMode, setTransferMode] = useState<"purchase" | "exchange" | "exchange_cash">("purchase");
  const [offeredPlayerId, setOfferedPlayerId] = useState("");
  const [clubId, setClubId] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [price, setPrice] = useState("");
  const [sofifaUrl, setSofifaUrl] = useState("");
  const [name, setName] = useState("");
  const [ovr, setOvr] = useState("");
  const [nationality, setNationality] = useState("");
  const [positions, setPositions] = useState<string[]>([]);
  const [offerTargets,setOfferTargets] = useState<{playerId:string;clubId:string;name:string;price:number;offeredPlayerId:string|null;sofifaId:number|null;status:string}[]>([]);
  useEffect(() => {
    let active=true;
    const refresh=()=>rpc<typeof offerTargets>("prelist_offer_players").then(rows=>{if(active)setOfferTargets(rows);}).catch(e=>{if(active)setError(e instanceof Error ? e.message : "No se pudieron consultar las ofertas.");});
    void refresh();
    const timer=window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[]);
  const unlistedOffers=offerTargets.filter(o=>!data?.entries.some(e=>e.kind==="owned" && e.playerId===o.playerId));
  const [term,setTerm] = useState("");
  const [matches,setMatches] = useState<PoolMatch[]>([]);
  const [lookupMessage,setLookupMessage] = useState("");
  useEffect(() => {
    let current = true;
    if (kind !== "new" || term.trim().length < 2) return;
    const timer = window.setTimeout(() => {
      rpc<PoolMatch[]>("prelist_pool_search", {term: term.trim()}).then(rows => {
        if (current) { setMatches(rows); setLookupMessage(rows.length ? "" : "Sin coincidencias. Completa la ficha con el enlace de SoFIFA."); }
      }).catch(() => { if (current) setLookupMessage("No se pudo consultar el catálogo."); });
    },250);
    return () => { current = false; window.clearTimeout(timer); };
  },[term,kind]);
  const [editingId, setEditingId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    rpc<PrelistData>("draft_prelist_state")
      .then((result) => {
        if (active) {
          setData(result);
          setSaved(result);
          setError("");
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "No se pudo cargar la prelista.",
          );
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  const player = data?.players.find(
    (p) => p.id === playerId && p.clubId === clubId,
  );
  const dirty =
    JSON.stringify([data?.entries, data?.outgoing]) !==
    JSON.stringify([saved?.entries, saved?.outgoing]);
  const resetForm = () => {
    setTerm(""); setMatches([]); setLookupMessage("");
    setTransferMode("purchase");
    setOfferedPlayerId("");
    setEditingId(null);
    setPlayerId("");
    setPrice("");
    setSofifaUrl("");
    setName("");
    setOvr("");
    setNationality("");
    setPositions([]);
  };
  const hasData = data !== null;
  useEffect(() => {
    if (!hasData || dirty || busy) return;
    let active = true;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      rpc<PrelistData>("draft_prelist_state")
        .then((result) => {
          if (active) {
            setData(result);
            setSaved(result);
          }
        })
        .catch(() => {
          /* Keep the saved list visible during a transient network failure. */
        });
    }, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [hasData, dirty, busy]);
  const add = () => {
    if (!data) return;
    const parsed = prelistEntrySchema.safeParse(
      kind === "owned"
        ? { kind, clubId, playerId, price: transferMode === "exchange" ? 0 : Number(price), sofifaUrl, transferMode, ...(transferMode !== "purchase" ? {offeredPlayerId} : {}) }
        : {
            kind,
            transferMode: "free",
            name,
            price: Number(price),
            ovr: Number(ovr),
            nationality,
            positions,
            sofifaUrl,
          },
    );
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join(" "));
      return;
    }
    if (kind === "owned" && !player) {
      setError("Selecciona un jugador del equipo indicado.");
      return;
    }
    try {
      const item = {
        ...parsed.data,
        id: editingId ?? crypto.randomUUID(),
        reviewStatus: "pending" as const,
        reviewNote: "",
      };
      const entries = editingId
        ? data.entries.map((e) => (e.id === editingId ? item : e))
        : [...data.entries, item];
      const outgoing = kind === "owned" && transferMode !== "purchase" ? [...new Set([...data.outgoing, offeredPlayerId])] : data.outgoing;
      validatePrelist(entries, outgoing, data.limit);
      setData({ ...data, entries, outgoing });
      setError("");
      setNotice("");
      resetForm();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revisa los datos.");
    }
  };
  const save = async (submit = false) => {
    if (!data) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (submit && data.entries.length + unlistedOffers.length !== data.outgoing.length) throw new Error("Selecciona una baja por cada alta antes de enviar.");
      validatePrelist(data.entries, data.outgoing, data.limit);
      await rpc<number>("save_draft_prelist", {
        p_entries: data.entries,
        p_outgoing: data.outgoing,
        p_revision: data.revision,
        p_submit: submit,
      });
      const next = await rpc<PrelistData>("draft_prelist_state");
      setData(next);
      setSaved(next);
      setNotice(
        submit
          ? "Prelista enviada a revisión. Recibirás aquí la aprobación o los motivos del rechazo."
          : "Prelista guardada. Bajas publicadas como transferibles. No se ha ejecutado ningún fichaje ni rescisión.",
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo guardar. Tus cambios siguen aquí.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <SectionCard title="Mi prelista del draft" icon={ClipboardList}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          La prelista expresa una intención; la aprobación del administrador no sustituye la aceptación del propietario en Negociaciones. Las altas son privadas para tu presidencia y sus revisores. Las bajas
          se publican como transferibles al guardar. Su rescisión se procesa en
          la primera apertura del draft, si no hay un acuerdo aceptado o
          reservado.
        </p>
        <DraftReplacements />
        {error && (
          <p role="alert" className="rounded border border-destructive p-3">
            {error}
          </p>
        )}
        {!data ? (
          error ? (
            <Button variant="outline" onClick={() => setAttempt((v) => v + 1)}>
              Reintentar prelista
            </Button>
          ) : (
            <p role="status">Cargando prelista…</p>
          )
        ) : (
          <>
            <p>
              Altas: {data.entries.length + unlistedOffers.length}/{Math.min(6,data.limit)} · Bajas:{" "}
              {data.outgoing.length}/{Math.min(6, data.limit)}
            </p>
            {unlistedOffers.length>0 && <section aria-label="Altas por ofertas"><h3 className="font-semibold">Ofertas que ocupan un cupo</h3>{unlistedOffers.map(o=><div className="flex items-center justify-between border-b py-2" key={o.playerId}><span>{o.name} · {o.status}</span><Button type="button" variant="outline" disabled={busy || data.locked} onClick={()=>{
              resetForm();setKind("owned");setClubId(o.clubId);setPlayerId(o.playerId);setPrice(String(o.price));
              setTransferMode(o.offeredPlayerId ? o.price>0 ? "exchange_cash":"exchange":"purchase");setOfferedPlayerId(o.offeredPlayerId ?? "");
              if(o.sofifaId)setSofifaUrl("https://sofifa.com/player/"+o.sofifaId);
            }}>Completar selección</Button></div>)}</section>}
            <p role="status">
              {data.status === "submitted"
                ? "En revisión. Puedes actualizar tu prelista hasta que abra el draft."
                : data.status === "reviewed"
                  ? "Revisión recibida: consulta el resultado de cada jugador. Modifica los rechazados y vuelve a enviar."
                  : "Borrador: guarda y envía tu prelista para revisión."}
            </p>
            <fieldset
              disabled={busy || data.locked}
              className="space-y-4"
            >
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1">
                  Tipo de jugador
                  <select
                    className={selectClass}
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value as "owned" | "new");
                      resetForm();
                    }}
                  >
                    <option value="owned">De otro presidente</option>
                    <option value="new">Jugador nuevo</option>
                  </select>
                </label>
                {kind === "owned" ? <>
                  <label className="space-y-1">Motivo del ingreso<select className={selectClass} value={transferMode} onChange={e=>{setTransferMode(e.target.value as typeof transferMode);setPrice("");}}>{(["purchase","exchange","exchange_cash"] as const).map(mode=><option key={mode} value={mode}>{TRANSFER_MODES[mode]}</option>)}</select></label>
                  {transferMode !== "purchase" ? <label className="space-y-1">Jugador propio que entregarás (baja)<select className={selectClass} value={offeredPlayerId} onChange={e=>setOfferedPlayerId(e.target.value)}><option value="">Selecciona tu jugador</option>{data.ownPlayers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>:null}
                </> : <p>Motivo del ingreso: Jugador libre. Propuesta pendiente de revisión; no registra un fichaje.</p>}
                {kind === "owned" ? (
                  <>
                    <label className="space-y-1">
                      Equipo vendedor
                      <select
                        className={selectClass}
                        value={clubId}
                        onChange={(e) => {
                          setClubId(e.target.value);
                          setPlayerId("");
                          setSofifaUrl("");
                        }}
                      >
                        <option value="">Selecciona un equipo</option>
                        {data.clubs.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1">
                      Jugador a comprar
                      <select
                        className={selectClass}
                        disabled={!clubId}
                        value={playerId}
                        onChange={(e) => {
                          setPlayerId(e.target.value);
                          setSofifaUrl("");
                        }}
                      >
                        <option value="">Selecciona un jugador</option>
                        {data.players
                          .filter((p) => p.clubId === clubId)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {player && (
                      <p className="rounded border p-3 md:col-span-2">
                        Datos de la BD:{" "}
                        {player.nationality || "Nacionalidad no registrada"} ·{" "}
                        {player.position} · Media {player.ovr}
                      </p>
                    )}
                    {data.clubs.length === 0 && (
                      <p>
                        Aún no hay otros equipos con presidente para
                        seleccionar.
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <label className="space-y-1">
                      Buscar por nombre o ID de SoFIFA
                      <Input type="search" value={term} onChange={e=>{setTerm(e.target.value);setMatches([]);setLookupMessage("");}} />
                    </label>
                    {lookupMessage && <p role="status">{lookupMessage}</p>}
                    {matches.length > 0 && <label>Resultados<select className={selectClass} value="" onChange={e=>{
                      const match = matches.find(m=>String(m.sofifa_id)===e.target.value);
                      if (!match) return;
                      setName(match.name); setOvr(String(match.ovr ?? "")); setNationality(match.nationality ?? "");
                      setPrice(String(match.value ?? "")); setPositions((match.position ?? "").split(/[, /]+/).filter(pos=>DRAFT_POSITIONS.some(p=>p===pos)));
                      setSofifaUrl("https://sofifa.com/player/"+match.sofifa_id);
                    }}><option value="">Elegir jugador</option>{matches.map(m=><option key={m.sofifa_id} value={m.sofifa_id}>{m.name} · {m.nationality} · {m.source}</option>)}</select></label>}
                    <label className="space-y-1">
                      Nombre y apellido
                      <Input
                        value={name}
                        maxLength={150}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </label>
                    <label className="space-y-1">
                      Valoración media
                      <Input
                        type="number"
                        min={1}
                        max={99}
                        step={1}
                        value={ovr}
                        onChange={(e) => setOvr(e.target.value)}
                      />
                    </label>
                    <label className="space-y-1">
                      Nacionalidad
                      <Input
                        value={nationality}
                        maxLength={80}
                        onChange={(e) => setNationality(e.target.value)}
                      />
                    </label>
                    <fieldset className="space-y-2 md:col-span-2">
                      <legend>Posiciones del jugador</legend>
                      <div className="flex flex-wrap gap-3">
                        {DRAFT_POSITIONS.map((p) => (
                          <label key={p} className="flex items-center gap-1">
                            <input
                              type="checkbox"
                              checked={positions.includes(p)}
                              onChange={(e) =>
                                setPositions(
                                  e.target.checked
                                    ? [...positions, p]
                                    : positions.filter((v) => v !== p),
                                )
                              }
                            />
                            {p}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <p className="text-sm text-muted-foreground md:col-span-2">
                      Datos propuestos por el presidente, pendientes de
                      revisión. No se añade al catálogo oficial.
                    </p>
                  </>
                )}
                <label className="space-y-1">
                  Enlace actual de SoFIFA
                  <Input
                    type="url"
                    required
                    maxLength={500}
                    value={sofifaUrl}
                    onChange={(e) => setSofifaUrl(e.target.value)}
                    placeholder="https://sofifa.com/player/…"
                  />
                </label>
                <label className="space-y-1">
                  {kind === "owned" && transferMode !== "purchase" ? "Dinero adicional que entregarás (€)" : "Precio de adquisición (€)"}
                  <Input
                    type="number"
                    min={kind === "owned" && transferMode === "exchange" ? "0" : "0.01"}
                    disabled={kind === "owned" && transferMode === "exchange"}
                    max="2000000000"
                    step="0.01"
                    value={kind === "owned" && transferMode === "exchange" ? "0" : price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </label>
              </div>
              <Button
                type="button"
                disabled={!editingId && data.entries.length + unlistedOffers.filter(o=>o.playerId!==playerId).length >= Math.min(6,data.limit)}
                onClick={add}
              >
                {editingId ? "Actualizar selección" : "Añadir a la prelista"}
              </Button>
              {editingId && (
                <Button type="button" variant="outline" onClick={resetForm}>
                  Cancelar edición de selección
                </Button>
              )}
              <ul className="space-y-2" aria-label="Altas preseleccionadas">
                {data.entries.map((entry, index) => {
                  const existing =
                    entry.kind === "owned"
                      ? data.players.find((p) => p.id === entry.playerId)
                      : null;
                  return (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded border p-3"
                    >
                      <div>
                        {index + 1}.{" "}
                        {entry.kind === "new"
                          ? entry.name
                          : (existing?.name ??
                            "Jugador ya no disponible: elimina o revisa esta selección")}{" "}
                        · {TRANSFER_MODES[entry.transferMode ?? (entry.kind === "new" ? "free" : "purchase")]} · {formatMoney(entry.price)}
                        {entry.kind === "owned" && entry.offeredPlayerId ? <p className="text-sm">Sale por intercambio: {data.ownPlayers.find(p=>p.id===entry.offeredPlayerId)?.name ?? "Jugador ya no disponible"}</p> : null}
                        <p className="text-sm text-muted-foreground">
                          {entry.kind === "new"
                            ? `${entry.nationality} · ${entry.positions.join(" / ")} · Media ${entry.ovr} · Datos propuestos`
                            : existing
                              ? `${existing.nationality} · ${existing.position} · Media ${existing.ovr}`
                              : "La propiedad del jugador ha cambiado"}
                        </p>
                        {validSofifaUrl(entry.sofifaUrl) && (
                          <a
                            className="text-sm underline"
                            href={entry.sofifaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Ficha en SoFIFA
                          </a>
                        )}
                        <p className="text-sm font-semibold">
                          {entry.reviewStatus === "approved"
                            ? "Aprobada"
                            : entry.reviewStatus === "rejected"
                              ? "Rechazada"
                              : "Pendiente de aprobación"}
                          {entry.reviewNote ? `: ${entry.reviewNote}` : ""}
                        </p>
                      </div>
                      <div className="flex gap-2">{[-1,1].map(delta=><Button type="button" variant="outline" key={delta} disabled={!data.entries[index+delta]} onClick={()=>{
                        const entries=[...data.entries];
                        [entries[index],entries[index+delta]]=[entries[index+delta],entries[index]];
                        setData({...data,entries});
                      }}>{delta<0?"Subir":"Bajar"} prioridad</Button>)}</div>
                      {(entry.reviewStatus !== "approved" ||
                        !validSofifaUrl(entry.sofifaUrl)) && (
                        <Button
                          variant="outline"
                          type="button"
                          onClick={() => {
                            resetForm();
                            setEditingId(entry.id);
                            setKind(entry.kind);
                            setTransferMode(entry.kind === "owned" ? entry.transferMode ?? "purchase" : "purchase");
                            setOfferedPlayerId(entry.kind === "owned" ? entry.offeredPlayerId ?? "" : "");
                            setPrice(String(entry.price));
                            setSofifaUrl(entry.sofifaUrl ?? "");
                            if (entry.kind === "owned") {
                              setClubId(entry.clubId);
                              setPlayerId(entry.playerId);
                            } else {
                              setName(entry.name);
                              setOvr(String(entry.ovr));
                              setNationality(entry.nationality);
                              setPositions(entry.positions);
                            }
                          }}
                        >
                          Modificar selección {index + 1}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        type="button"
                        aria-label={`Quitar alta ${index + 1}`}
                        onClick={() => {
                          setData({
                            ...data,
                            entries: data.entries.filter((_, i) => i !== index),
                          });
                          setNotice("");
                        }}
                      >
                        Quitar
                      </Button>
                    </li>
                  );
                })}
              </ul>
              <DraftOutgoing
              reasons={Object.fromEntries(data.entries.filter(e => e.kind === "owned" && e.offeredPlayerId).map(e => [e.kind === "owned" ? e.offeredPlayerId! : "", TRANSFER_MODES[e.transferMode ?? "purchase"]]))}
                players={data.ownPlayers}
                selected={data.outgoing}
                limit={data.limit}
                revision={data.revision}
                onChange={(outgoing) => {
                  setData({ ...data, outgoing });
                  setNotice("");
                }}
              />
              <div className="flex gap-3">
                <Button
                  type="button"
                  disabled={!dirty || Boolean(editingId)}
                  onClick={() => void save()}
                >
                  {busy ? "Guardando…" : "Guardar prelista"}
                </Button>
                <Button
                  type="button"
                  disabled={
                    !data.entries.some((e) => e.reviewStatus === "pending") ||
                    data.entries.some((e) => e.reviewStatus === "rejected") ||
                    Boolean(editingId)
                  }
                  onClick={() => void save(true)}
                >
                  Enviar a revisión
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!dirty}
                  onClick={() => {
                    setData(saved);
                    setError("");
                    setNotice("");
                    resetForm();
                  }}
                >
                  Cancelar cambios
                </Button>
              </div>
            </fieldset>
          </>
        )}
        {notice && <p role="status">{notice}</p>}
        {data?.canReview && <DraftReviews presidentId={presidentId} />}
      </div>
    </SectionCard>
  );
}
