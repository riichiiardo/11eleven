import { formatMoney } from "./rulesEngine";

const displayDate = new Intl.DateTimeFormat("es-CO", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
});
const uuid = /\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi;
const euroInteger = /€\s*(-?\d+)(?![\d.,])|(?<![\d.,])(-?\d+)\s*€/g;
export const auditActions: Record<string, string> = {
  "alineacion.guardada": "guardó un once titular",
  "tactica.guardada": "actualizó la táctica",
  "liga.creada": "creó el universo",
  "liga.unirse": "aceptó una invitación",
  "liga.reiniciada": "reinició el universo",
  "universo.renombrado": "cambió el nombre del universo",
  "universo.club_incluido": "incorporó un club",
  "club.elegido": "eligió un club",
  "club.presidente_desasignado": "liberó una presidencia",
  "presidente.movido": "reasignó una presidencia",
  "presidente.libre": "liberó un club",
  "cuenta.creada": "creó una cuenta de presidente",
  "cuenta.actualizada": "actualizó una cuenta de presidente",
  "admin.otorgado": "asignó un rol administrativo",
  "admin.revocado": "retiró un rol administrativo",
  "competicion.inscripciones": "actualizó las inscripciones",
  "presupuesto.equipo": "actualizó el presupuesto de un club",
  "presupuesto.extra": "otorgó presupuesto adicional",
  "resultado.acta_guardada": "guardó un acta de partido",
  "draft.baja_aprobada": "aprobó una baja del draft",
  "draft.baja_aprobacion_revocada": "revocó la aprobación de una baja",
  "draft.rescision": "registró una rescisión",
  "oferta.enviada": "envió una oferta",
  "oferta.reservada": "reservó un acuerdo",
  "oferta.ejecutada": "ejecutó un fichaje",
  "oferta.cancelada": "canceló una oferta",
  "oferta.rechazada": "rechazó una oferta",
  "venta.cancelada": "canceló una venta",
  "venta.anunciada": "anunció una venta",
  "mercado.elegibilidad": "cambió la disponibilidad de fichaje",
  "chat.hide": "retiró un mensaje",
  "chat.dismiss": "descartó un reporte de chat",
  "chat.mute": "silenció temporalmente a una cuenta",
};

export function formatDateTime(value: number | string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Fecha sin confirmar" : displayDate.format(date);
}

export function formatEurosInText(value: string) {
  return value.replace(euroInteger, (_match, leading, trailing) => formatMoney(Number(leading ?? trailing)));
}

export function auditPresentation(action: string, actor: string, detail: string, entity: string) {
  const actorName = actor.includes("@") && /\S+@\S+\.\S+/.test(actor) ? "Usuario" : actor;
  const title = `${actorName} ${Object.prototype.hasOwnProperty.call(auditActions, action) ? auditActions[action] : "registró una operación"}`;
  const id = detail.match(uuid)?.[0];
  const offerLink = entity === "offers" && id ? `/dashboard/mercado/negociaciones?tab=historial#oferta-${id}` : null;
  const links: Record<string, string> = {
    squads: "/dashboard/formacion",
    competitionResults: "/dashboard/admin?tab=jornadas",
    tournamentAdmins: "/dashboard/admin?tab=presidentes",
    chatMessages: "/dashboard/admin?tab=auditoria",
  };
  return { title, detail: formatEurosInText(detail).replace(uuid, "registro"), link: offerLink ?? links[entity] ?? null };
}

export function competitionLabel(value: string) {
  const name = value.trim();
  if (/^clubes$/i.test(name)) return "Sin competición asignada";
  if (/^(primera|1era|primera liga)$/i.test(name)) return "Primera";
  if (/^(ascenso|2da divisi[oó]n)$/i.test(name)) return "Ascenso";
  return name;
}
