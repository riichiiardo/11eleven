import { useEffect, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { queryStore } from "@/services/backend/query-store";
import { rpc } from "@/infrastructure/supabase/client";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/domain/rulesEngine";
import { cycleStage } from "@/domain/draftEngine";

type Sale = {
 id:string; status:string; name:string; seller:string; buyer:string; buyerId:string; sellerId:string;
 cash:number; reason?:string; message?:string; exchange?:string; legacy:boolean; player:string;
};
type FreeSigning = {id:string; name:string; club:string; cash:number};
type Board = {
 freeSignings?:FreeSigning[] | null;
 directory?:{id:string;name:string;turn:string;budget:number;available:number}[]; phase:string|null; cycle:number|null; club:string; admin:boolean; balance:number; available:number;
 open?:string; close?:string; sales:Sale[];
 bids:{id:string;name:string;seller:string;count:number;best:number|null;reserved:boolean;mine:boolean}[];
};
type Mode = "market"|"offers"|"squad"|"draft"|"admin"|"home"|"counter";

async function executeCycle(name:string, args:Record<string,unknown>) {
 try {
  const receipt=await rpc<{failed?:number}>(name,args);
  if(receipt?.failed) toast.warning(`${receipt.failed} operaciones requieren revisión`);
  window.dispatchEvent(new Event("cycle-update"));
  queryStore.invalidateAll();
  if(name==="cycle_control")window.location.reload();
 } catch(err) {
  toast.error(err instanceof Error ? err.message : "No se pudo confirmar. Revisa la operación.");
 }
}

export function CycleBoard({mode}:{mode:Mode}) {
 const [board,setBoard]=useState<Board>();
 const [error,setError]=useState("");
 const [tab,setTab]=useState(()=>{
   const requested=new URLSearchParams(globalThis.location?.search).get("tab")?.toLowerCase();
   return ["Recibidas","Enviadas","Historial"].find(label=>label.toLowerCase()===requested);
 });

 useEffect(()=>{
   let active=true;
   let serial=0;
   function refresh(){
    const current=++serial;
    rpc<Board>("market_board").then(value=>{if(active && current===serial){setBoard(value && Array.isArray(value.sales) && Array.isArray(value.bids) ? value : undefined);setError("")}})
     .catch(()=>{if(active)setError("Mercado sin conexión. Reintenta al recuperar el acceso.")});
   }
   refresh();
   window.addEventListener("cycle-update",refresh);
   window.addEventListener("focus",refresh);
   const tick=window.setInterval(()=>{if(!document.hidden)refresh()},45000);
   return ()=>{window.clearInterval(tick);active=false;window.removeEventListener("focus",refresh);window.removeEventListener("cycle-update",refresh)};
 },[]);
 if(error && mode==="counter")return null;
 if(error)return <p role="alert">{error}</p>;
 if(!board)return null;
 const {phase,club,sales,bids}=board;
 const stage=cycleStage(phase);
 const active=bids.filter(b=>b.reserved);
 if(mode==="counter")return active.length ? <span aria-label="Reservas activas" className="rounded-full bg-primary px-2 text-primary-foreground">{active.length}</span> : null;
 if(mode==="squad")return <>{["Llegan al cerrar el draft","Salen al cerrar el draft"].map((label,index)=>{
   const names=sales.filter(s=>s.status==="vendida" && (s.buyerId===club || s.sellerId===club)).flatMap(s=>{
     if(club!==s.buyerId && club!==s.sellerId)return [];
     return [(club===s.buyerId)===(index===0)?s.name:s.exchange].filter(Boolean);
   });
   return names.length?<section key={label} className="rounded-xl border bg-card p-4"><h2 className="font-semibold">{label}</h2>{names.join(" · ")}</section>:null;
 })}</>;
 const open=stage.index===1||stage.index===2;
 const selected=tab??(sales.some(s=>s.sellerId===club&&["enviada","reservada","aceptada"].includes(s.status))?"Recibidas":
   sales.some(s=>s.buyerId===club&&["enviada","reservada","aceptada"].includes(s.status))?"Enviadas":"Recibidas");
 const rows=sales.filter(s=>{
   if(mode==="admin")return true;
   if(mode!=="offers")return false;
   if(selected==="Historial")return !["enviada","reservada","aceptada"].includes(s.status);
   return (selected==="Recibidas"?s.sellerId:s.buyerId)===club && ["enviada","reservada","aceptada"].includes(s.status);
 });
 function decide(s:Sale,action:string){
   const msg=action==="aceptar"?`Avisaremos a la comunidad de que hay una reserva activa por ${s.name} y otros podrán pujar. Todavía no está vendido ni se mueve dinero. ${stage.index===1?"Si no decides antes, quedará Vendido automáticamente al abrir el draft.":"Pulsa Vendido antes del cierre. Si no, se cancelará la reserva."}`:
   action==="vender"?`La venta quedará cerrada y no admitirá más pujas. Recibirás ${formatMoney(s.cash)} ahora y tu saldo será ${formatMoney(board!.balance+s.cash)}. El jugador seguirá contigo hasta que se cierre el draft.`:
   `¿Confirmas la acción sobre ${s.name} por ${formatMoney(s.cash)}?`;
   if(window.confirm(msg))void executeCycle("respond_offer",{p_offer_id:s.id,p_action:action});
 }
 return <section className="min-w-0 space-y-3">
  {mode==="admin" && board.freeSignings?.map(signing=>
    <div key={signing.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
      <span>Agente libre · {signing.name} · {signing.club} · {formatMoney(signing.cash)}</span>
      <Button variant="outline" onClick={()=>{
        const reason=window.prompt("Motivo para anular el fichaje de "+signing.name)?.trim();
        if(reason===undefined)return;
        if(reason.length<3){toast.error("Escribe un motivo de al menos tres caracteres.");return;}
        if(window.confirm("Se liberará a "+signing.name+" y se devolverán "+formatMoney(signing.cash)+" a "+signing.club+". ¿Confirmas?")){
          void executeCycle("admin_operation",{p_action:"revertir",p_reason:reason,p_data:{id:signing.id}});
        }
      }}>Anular fichaje libre</Button>
    </div>)}
  {["market","draft","offers","admin"].includes(mode)&&<div className="rounded-xl border bg-card p-2 sm:p-4">
   <ol className="flex flex-wrap items-center gap-1 text-xs sm:gap-2 sm:text-sm">{["1. Negociación","2. Abierto","3. Cerrado"].map((label,i)=>
     <li key={label} aria-current={stage.index===i+1?"step":undefined} className={stage.index===i+1?"rounded-md bg-primary px-2 py-1 font-bold text-primary-foreground sm:px-3 sm:py-2":"px-1 py-1 text-muted-foreground sm:p-2"}>{label}</li>)}</ol>
   <p className="mt-2 text-sm">{stage.hint}</p>
   {board.open&&<p>Apertura prevista · {new Date(board.open).toLocaleString()}</p>}
   {board.close&&<p>Cierre previsto · {new Date(board.close).toLocaleString()}</p>}
   {club&&<p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums sm:text-sm"><span>Saldo {formatMoney(board.balance)}</span><span>Comprometido {formatMoney(board.balance-board.available)}</span><strong>Disponible {formatMoney(board.available)}</strong></p>}
  </div>}
  {(mode==="home"||mode==="market")&&active.length>0&&<section className="space-y-2 rounded-xl border bg-card p-4">
   <h2 className="font-semibold">Reservas activas ({active.length})</h2>
   {active.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
     <div><strong>{b.name} · {b.seller}</strong><p>Reservado · puja abierta · {b.count} ofertas · Mejor efectivo {b.best?formatMoney(b.best):"—"}</p>
     <p className="text-sm">Puede quedar vendido en cualquier momento{stage.index===1?" y, como máximo, al abrir el draft":""}.</p></div>
     {!b.mine&&open&&<Link className="rounded-md bg-primary px-4 py-2 text-primary-foreground" to={`/dashboard/mercado?puja=${b.id}&nombre=${encodeURIComponent(b.name)}`}>Pujar</Link>}
   </div>)}
  </section>}
  {mode==="offers"&&<details><summary className="cursor-pointer">Cómo se calcula mi saldo</summary>
    El disponible ya descuenta el importe comprometido en ofertas activas y reservas.</details>}
  {mode==="offers"&&<nav aria-label="Negociaciones" className="flex flex-wrap gap-2">{["Recibidas","Enviadas","Historial"].map(t=><Button key={t} variant={t===selected?"default":"outline"} aria-pressed={t===selected} onClick={()=>setTab(t)}>{t}</Button>)}</nav>}
  {mode==="offers"&&!rows.length&&<p>Sin operaciones en esta sección.</p>}
  {[...new Set(rows.map(s=>s.player))].map(player=><section key={player} className="min-w-0 divide-y rounded-xl border bg-card px-4">
   <h2 className="py-3 font-bold">{rows.find(s=>s.player===player)?.name}</h2>
   {rows.filter(s=>s.player===player).map(s=>{
     const reserved=s.status==="reservada";
     const seller=s.sellerId===club;
     const labels:Record<string,string>={enviada:"Activa",reservada:"Reservada",vendida:"Vendido · El jugador se incorpora al cerrar el draft",ejecutada:"Completada"};
     return <article id={"oferta-"+s.id} key={s.id} className="space-y-2 py-4 [overflow-wrap:anywhere]">
       <p className="font-semibold">{s.legacy?"Pendiente del sistema anterior":labels[s.status]??"No concretada"} · {formatMoney(s.cash)} {s.exchange&&`+ ${s.exchange}`}</p>
       <p>{s.buyer} compra a {s.seller}</p>{!seller && s.status==="enviada"&&<p>Esperando al otro club</p>}{s.reason&&<p role="status">{s.reason}</p>}{s.message&&<p>{s.message}</p>}
       {mode==="admin" ? <Correction sale={s} directory={board.directory}/> : open&&!s.legacy&&(reserved||s.status==="enviada")&&<div className="flex flex-wrap gap-2">
       {seller&&reserved&&<><Button onClick={()=>decide(s,"vender")}>Vendido</Button><Button variant="outline" onClick={()=>decide(s,"liberar")}>Quitar reserva</Button></>}
       {seller&&!reserved&&<Button onClick={()=>decide(s,"aceptar")}>{rows.some(x=>x.player===player&&x.status==="reservada")?"Elegir esta oferta":"Reservar y avisar"}</Button>}
       {seller&&<Button variant="outline" onClick={()=>decide(s,"rechazar")}>Rechazar</Button>}
       {!seller&&<Link className="underline" to={`/dashboard/mercado?puja=${player}&nombre=${encodeURIComponent(s.name)}`}>Mejorar oferta</Link>}
       {!seller&&!reserved&&<Button variant="outline" onClick={()=>decide(s,"cancelar")}>Retirar</Button>}
       </div>}
     </article>;
   })}
  </section>)}
 </section>;
}
type Info={id:string;label:string;amount:number;before?:number;after?:number;problem?:string;status?:string};
export function CycleControls(){
 const [preview,setPreview]=useState<{sales:Info[];departures:Info[]}>();
 const [board,setBoard]=useState<Board>();
 const [excluded,setExcluded]=useState<string[]>([]);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
  Promise.all([rpc<Board>("market_board"),rpc<{sales:Info[];departures:Info[]}>("cycle_preview")])
  .then(([b,p])=>{if(b && p && Array.isArray(p.sales)){setBoard(b);setPreview(p)}}).catch(()=>toast.error("No se pudo preparar la vista previa."));
 },[]);
 if(!board||!preview)return <p>Consultando operaciones del ciclo…</p>;
 const {phase,cycle}=board;
 const negotiating=phase==="borrador";
 const closed=!phase||phase==="cerrado";
 const items=negotiating?[...preview.sales,...preview.departures]:preview.sales;
 function apply(action:string,options:Record<string,unknown>={}){
  if(busy)return;
  const reason=prompt("¿Por qué realizas este cambio?");
  if(!reason?.trim()||!confirm([action+" · "+reason,...items.map(x=>(excluded.includes(x.id)?"Excluir · ":"")+x.label+" · "+formatMoney(x.amount)),Object.entries(options).map(([key,val])=>key+" · "+String(val)).join("\n")].join("\n")))return;
  setBusy(true);
  void executeCycle("cycle_control",{p_action:action,p_reason:reason,p_exclude:excluded,p_options:{cycle:cycle??0,...options}}).finally(()=>setBusy(false));
 }
 return <section className="space-y-3 rounded-xl border bg-card p-4">
 <h2 className="font-semibold">Draft actual · ciclo {cycle??0}</h2>
 {items.map(i=><label key={i.id} className="block border-t py-2 text-sm">
 {negotiating&&(!i.status||i.status==="reservada")&&<input className="mr-3" type="checkbox" checked={!excluded.includes(i.id)} onChange={ev=>setExcluded(ev.target.checked?excluded.filter(id=>id!==i.id):[...excluded,i.id])}/>}
 {i.label} · {i.status??"Rescisión al 75 %"} · {formatMoney(i.amount)}
 {i.before!=null&&i.after!=null&&<p>Saldo del comprador {formatMoney(i.before)} → {formatMoney(i.after)}</p>}
 {i.problem&&<p role="alert">{i.problem}</p>}</label>)}
 <div className="flex flex-wrap gap-2">
 <Button disabled={busy} onClick={()=>apply(closed?"negociar":negotiating?"abrir":"cerrar")}>{closed?"Abrir negociación":negotiating?"Abrir draft":"Cerrar draft"}</Button>
 {phase==="cerrado"&&<Button variant="outline" onClick={()=>apply("reabrir")}>Reabrir</Button>}
 {!closed&&!negotiating&&<Button variant="outline" onClick={()=>apply(phase==="pausado"?"reanudar":"pausar")}>{phase==="pausado"?"Reanudar":"Pausar"}</Button>}
 </div>
 {phase&&<details><summary className="cursor-pointer py-2 font-semibold">Ajustar rondas, turnos y fechas previstas</summary>
 <form className="grid gap-3 sm:grid-cols-2" onSubmit={ev=>{
 ev.preventDefault();
 const values=Object.fromEntries(new FormData(ev.currentTarget));
 const options:Record<string,unknown>={};
 for(const [k,v] of Object.entries(values))if(v)options[k]=k==="order"?String(v).trim().split(/[,\s]+/):k==="open"||k==="close"?new Date(String(v)).toISOString():Number(v);
 apply("ajustar",options);
 }}>
 {Object.entries({rounds:"Rondas",seconds:"Segundos por turno",turn:"Turno actual",order:"Orden de presidencias o bots (IDs separados por comas)",open:"Apertura prevista",close:"Cierre previsto"}).map(([k,label])=>
 <label key={k} className="grid gap-1 text-sm">{label}<input className="min-w-0 rounded-md border bg-background p-2" name={k} type={k==="order"?"text":k==="open"||k==="close"?"datetime-local":"number"}/></label>)}
 <Button disabled={busy}>Confirmar ajustes</Button></form></details>}
 {board.admin && board.sales.filter(s=>s.status==="reservada").map(s=><section key={s.id} className="min-w-0 space-y-2 rounded-lg border p-3">
   <h3>{s.name} {s.exchange && " · "+s.exchange}</h3>
   <p>{s.seller} · {s.buyer}</p>
   <Correction sale={s} directory={board.directory}/>
 </section>)}
 <Correction draft directory={board.directory}/>
 </section>;
}
function Correction({sale,draft=false,directory=[]}:{sale?:Sale;draft?:boolean;directory?:Board["directory"]}){
 const actions=sale?({enviada:["anunciar","cancelar","editar"],reservada:["vender","cancelar","anunciar","quitar","editar"],aceptada:["vender","cancelar","anunciar"],vendida:["completar","revertir"],ejecutada:["revertir"]} as Record<string,string[]>)[sale.status]??[]:draft?["asignar","anular"]:["directa","libre"];
 if(!actions.length)return null;
 return <details className="rounded-md border p-3"><summary className="cursor-pointer font-semibold">{sale?"Corregir operación de "+sale.name:draft?"Asignar o anular fichaje":"Registrar compra, intercambio o alta libre"}</summary>
 <form className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2" onSubmit={ev=>{
 ev.preventDefault();
 const fields=new FormData(ev.currentTarget);
 const action=String(fields.get("action"));
 const reason=String(fields.get("reason")??"").trim();
 if(reason.length<3){toast.error("Explica el motivo antes de confirmar.");return;}
 const data={id:sale?.id??crypto.randomUUID(),player:fields.get("player")||null,buyer:fields.get("buyer")||null,seller:fields.get("seller")||null,cash:Number(fields.get("cash")),exchange:fields.get("exchange")||null};
 if(!confirm(`${sale?sale.name+" · "+sale.status+" · "+formatMoney(sale.cash):"Nueva operación"} → ${action}\n${reason}\n${Object.entries(data).filter(([key,val])=>key!=="id"&&val!=null).map(([key,val])=>key==="cash"?formatMoney(Number(val)):directory.find(c=>c.id===val)?.name??String(val)).join(" · ")}`))return;
 if(draft)void executeCycle("admin_pick_control",{p_player:data.player,p_club:data.buyer,p_reason:reason,p_operation:data.id,p_undo:action==="anular"});
 else void executeCycle("admin_operation",{p_action:action,p_reason:reason,p_data:data});
 }}>
 <select name="action" aria-label="Operación" className="rounded border bg-background p-2">{actions.map(a=><option key={a} value={a}>{a==="vender"?"Marcar como Vendido":a==="anunciar"?"Anunciar y abrir puja":a}</option>)}</select>
 {Object.entries({buyer:"Club de destino",seller:"Club de origen",player:"Jugador",exchange:"Intercambio opcional",cash:"Importe en €",reason:"Motivo obligatorio"}).map(([k,label])=>(
 (draft&&["seller","cash","exchange"].includes(k))||(sale&&["seller","buyer"].includes(k))?null:
 k==="buyer"||k==="seller"?<label key={k} className="grid min-w-0 gap-1 text-sm">{label}<select name={k} className="w-full min-w-0 rounded border bg-background p-2">
 <option value="">Elige un club</option>{directory.map(c=><option key={c.id} value={c.id}>{c.name} · {formatMoney(c.budget)} · {formatMoney(c.available)} disponibles</option>)}</select></label>:
 <label key={k} className="grid min-w-0 gap-1 text-sm">{label}<input name={k} defaultValue={k==="cash"?sale?.cash:k==="player"?sale?.player:""} required={k==="reason"} placeholder={k==="cash"?"0":k==="reason"?"Explica el cambio":"ID"} className="w-full min-w-0 rounded border bg-background p-2"/></label>))}
 <Button>Revisar y confirmar</Button>
 </form></details>;
}
function DirectTrade(){
 const [directory, setDirectory]=useState<Board["directory"]>();
 useEffect(()=>{rpc<Board>("market_board").then(b=>setDirectory(b?.directory)).catch(()=>toast.error("Error al consultar clubes."))},[]);
 return <Correction directory={directory}/>;
}
export function MarketTools(){return <><CycleBoard mode="admin"/><DirectTrade/></>}
