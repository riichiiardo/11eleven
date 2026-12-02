const ADMIN_AREAS = [
  {
    label: "Operar",
    tabs: [
      {
        id: "jornadas",
        label: "Jornadas y actas",
        permissions: ["calendario"],
      },
      { id: "mercado", label: "Mercado", permissions: ["mercado"] },
      { id: "draft", label: "Draft", permissions: ["draft"] },
      {
        id: "plantillas",
        label: "Plantillas",
        permissions: ["jugadores", "calendario"],
      },
    ],
  },
  {
    label: "Configurar",
    tabs: [
      {
        id: "torneo",
        label: "Torneo y competiciones",
        permissions: ["configuracion"],
      },
      { id: "reglas", label: "Reglas", permissions: ["configuracion"] },
      { id: "premios", label: "Premios", permissions: ["configuracion"] },
      {
        id: "catalogo",
        label: "Catálogo",
        permissions: ["jugadores", "mercado"],
      },
    ],
  },
  {
    label: "Personas y seguridad",
    tabs: [
      {
        id: "presidentes",
        label: "Presidentes y roles",
        permissions: ["presidentes"],
      },
      { id: "auditoria", label: "Auditoría", permissions: ["auditoria"] },
      { id: "riesgo", label: "Zona de riesgo", permissions: ["presidentes"] },
    ],
  },
];

export function visibleAdminAreas(
  isPrincipal: boolean,
  permissions: readonly string[],
) {
  return ADMIN_AREAS.map((area) => ({
    ...area,
    tabs: area.tabs.filter(
      (tab) =>
        isPrincipal ||
        tab.permissions.some((permission) => permissions.includes(permission)),
    ),
  })).filter((area) => area.tabs.length > 0);
}
