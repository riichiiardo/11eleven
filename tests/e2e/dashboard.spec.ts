import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { club, competitionId, id, mockBackend, token } from "./fixtures";

async function assertAccessibility(page: Page, selector: string) {
  const result = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(result.violations.map(({ id, nodes }) => ({
    id, targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
  }))).toEqual([]);
}

test("acceso con etiquetas, contraseña visible a petición y alta neutra", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/auth");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { name: "Entra al centro de control" })).toBeVisible();
  await page.getByRole("button", { name: "Crear una cuenta nueva" }).click();
  await expect(page.getByText(/Mínimo 6 caracteres/)).toBeVisible();
  await page.getByLabel("Correo electrónico", { exact: true }).fill("president@example.invalid");
  const password = page.getByLabel("Contraseña", { exact: true });
  await password.fill("Test9!Access");
  await page.getByRole("button", { name: "Mostrar contraseña" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar contraseña" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await assertAccessibility(page, "main");
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await expect(page.getByText(/Si el registro puede completarse/)).toBeVisible();
});

test("invitación explícita, elección de club y guardado de once completo", async ({ page }) => {
  const { calls } = await mockBackend(page, { onboarding: true });
  await page.goto(`/dashboard?invitar=${token}`);
  await page.getByLabel("Correo electrónico", { exact: true }).fill("president@example.invalid");
  await page.getByLabel("Contraseña", { exact: true }).fill("Test9!Access");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const join = page.getByRole("button", { name: "Unirme", exact: true });
  await expect(join).toBeEnabled();
  expect(calls.some(({ rpc }) => rpc === "redeem_universe_invite")).toBe(false);
  await join.click();
  await page.getByRole("button", { name: "Seleccionar equipo" }).click();
  await page.getByRole("button", { name: "Confirmar equipo" }).click();
  await page.getByRole("heading", { name: "Inicio de Club QA", exact: true }).waitFor();
  await page.getByRole("link", { name: "Revisar once" }).click();
  await expect(page).toHaveURL(new RegExp(`competicion=${competitionId}`));
  await page.getByRole("button", { name: "Vista previa automática" }).click();
  expect(calls.some(({ rpc }) => rpc === "save_competition_match_squad")).toBe(false);
  await page.getByRole("button", { name: "Confirmar y guardar once" }).click();
  await expect(page.getByText("Alineación automática aplicada")).toBeVisible();
  const pitch = page.getByRole("group", { name: /Alineación titular/ });
  await expect(pitch.getByRole("button", { name: /19 años.*posición LI/ })).toBeVisible();
  await expect(pitch.getByText("LI · 19", { exact: true })).toBeVisible();
  const saved = calls.find(({ rpc }) => rpc === "save_competition_match_squad");
  expect(saved?.data.p_competition).toBe(competitionId);
  expect((saved?.data.p_slots as { playerId: string | null }[]).every(({ playerId }) => Boolean(playerId))).toBe(true);
  expect(saved?.data.p_slots).toHaveLength(11);
});

test("Inicio y Mercado con contraste y controles accesibles", async ({ page }) => {
  await mockBackend(page, { authenticated: true });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Mi temporada" })).toBeVisible();
  await assertAccessibility(page, "main");
  await page.goto("/dashboard/mercado");
  await expect(page.getByRole("heading", { name: "Mercado de jugadores" })).toBeVisible();
  await expect(page.getByText(/0–0 de 0 jugadores/)).toBeVisible();
  await assertAccessibility(page, "main");
});

test("Administración registra un acta y muestra auditoría legible", async ({ page }) => {
  const { calls } = await mockBackend(page, { authenticated: true, role: "principal" });
  await page.goto("/dashboard/admin?tab=jornadas");
  await expect(page.getByRole("heading", { name: "Actas de competiciones" })).toBeVisible();
  await page.getByLabel("Jornada", { exact: true }).fill("1");
  await page.getByLabel("Equipo local").selectOption(id(20));
  await page.getByLabel("Equipo visitante").selectOption(id(21));
  await page.getByLabel("Goles local").fill("2");
  await page.getByLabel("Goles visitante").fill("1");
  await page.getByRole("combobox", { name: "Estado", exact: true }).selectOption({ label: "Verificado" });
  await assertAccessibility(page, "main");
  await page.getByRole("button", { name: "Guardar acta" }).click();
  await expect(page.getByText("Acta guardada")).toBeVisible();
  expect(calls.find(({ rpc }) => rpc === "admin_save_competition_report")?.data.p_report)
    .toMatchObject({ verified: true, homeGoals: 2, awayGoals: 1 });
  const navigation = page.getByRole("navigation", { name: "Secciones administrativas" });
  await expect(navigation.getByRole("link", { name: "Jornadas y actas" })).toHaveAttribute("aria-current", "page");
  const security = navigation.getByRole("group", { name: "Personas y seguridad" });
  const auditTab = security.getByRole("link", { name: "Auditoría" });
  await auditTab.click();
  await expect(auditTab).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Auditoría", exact: true })).toBeVisible();
  await expect(page.getByText("Presidente QA ejecutó un fichaje")).toBeVisible();
  await expect(page.getByText(/€52,58 M/)).toBeVisible();
  await expect(page.getByText(id(55), { exact: false })).toHaveCount(0);
  await assertAccessibility(page, "main");
});

test("permisos de navegación en móvil y acceso directo de presidente", async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockBackend(page, { authenticated: true, role: "coAdmin" });
  await page.goto("/dashboard/admin?tab=auditoria");
  await expect(page.getByLabel("Sección administrativa")).toHaveValue("jornadas");
  await expect(page.getByRole("heading", { name: "Jornadas y actas", exact: true })).toBeVisible();
  await expect(page.getByLabel("Sección administrativa").getByRole("option", { name: "Auditoría" })).toHaveCount(0);
  const other = await browser.newPage();
  try {
    const { calls } = await mockBackend(other, { authenticated: true });
    await other.goto("/dashboard/admin?tab=auditoria");
    await expect(other.getByRole("heading", { name: "Solo para Administradores" })).toBeVisible();
    expect(calls.some(({ rpc }) => rpc === "admin_overview")).toBe(false);
  } finally {
    await other.close();
  }
});

test("reserva un acuerdo recibido y lo encuentra entre los reservados", async ({ page }) => {
  const { calls } = await mockBackend(page, { authenticated: true, incomingOffer: true });
  await page.goto("/dashboard/mercado/negociaciones");
  page.once("dialog",async dialog=>{
    expect(dialog.message()).toMatch(/reserva activa/i);
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Reservar y avisar" }).click();
  const received=page.getByRole('article').filter({hasText:"Club rival QA"});
  await expect(received).toContainText(/Reservada/);
  await expect(received).toContainText(/52[,.]58/);
  await expect(received.getByRole("button",{name:"Vendido",exact:true})).toBeVisible();
  expect(calls.find(({ rpc }) => rpc === "respond_offer")?.data)
    .toMatchObject({ p_offer_id: id(55), p_action: "aceptar" });
});

test("abre el panel con una sesión cuyo perfil no tiene nombre", async ({ page }) => {
  await mockBackend(page, { authenticated: true, missingProfileName: true });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Mi temporada" })).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole("button", { name: /Presidente QA/ })).toBeVisible();
});

test("Inicio cambia el once y muestra solo el calendario de la competición elegida", async ({ page }) => {
  await mockBackend(page, { authenticated: true, homeCalendar: true, incomingOffer: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  const selector = page.getByLabel("Competición", { exact: true });
  await expect(selector).toHaveValue(id(32));
  await selector.selectOption(competitionId);
  await expect(page.getByRole("heading", { name: "Próximo partido" })).toBeVisible();
  await expect(page.getByText("Rival de Primera QA", { exact: true })).toBeVisible();
  await expect(page.getByText("1 oferta por responder")).toBeVisible();
  await selector.selectOption({ label: "Champions" });
  await expect(page.getByText("Rival de Primera QA", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Aún no hay partidos programados ni resultados disponibles.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Revisar once" })).toHaveAttribute("href", new RegExp(`competicion=${id(32)}$`));
  expect(await page.locator("body").evaluate((body) => body.scrollWidth <= window.innerWidth)).toBe(true);
  await assertAccessibility(page, "main");
});

test("un coadministrador con Equipos consulta el once por competición", async ({ page }) => {
  const { calls } = await mockBackend(page, { authenticated: true, role: "coAdmin", teamAccess: true });
  await page.goto("/dashboard/equipos");
  await page.getByRole("button", { name: "Plantilla de Club QA" }).click();
  const dialog = page.getByRole("dialog", { name: "Club QA" });
  await dialog.getByRole("tab", { name: "Formaciones" }).click();
  const picker = dialog.getByLabel("Competición");
  await expect(picker).toHaveValue(competitionId);
  await expect(dialog.getByRole("heading", { name: "Banca guardada" })).toBeVisible();
  await picker.selectOption({ label: "Champions" });
  await expect(dialog.getByText("El equipo aún no ha guardado una formación para Champions.")).toBeVisible();
  expect(calls.find(({ rpc }) => rpc === "admin_team_formations")?.data).toEqual({ p_club_id: id(20) });
});

test("Plantilla muestra de entrada el LI y la banca guardados en Champions", async ({ page }) => {
  await mockBackend(page, { authenticated: true, squadChampions: true });
  await page.goto("/dashboard/club/plantilla");
  const picker = page.getByRole("combobox", { name: "Competición", exact: true });
  await expect(picker).toHaveValue(id(32));
  const field = page.getByRole("tabpanel", { name: "Vista campo" });
  await expect(field.getByText(/Lateral izquierdo.*Jugador QA/)).toHaveCount(1);
  await expect(field.getByRole("button", { name: /Suplente Champions QA/ })).toBeVisible();
  await picker.selectOption({ label: "Primera" });
  await expect(field.getByText("No hay una formación guardada para Primera.")).toBeVisible();
  await expect(field.getByRole("button", { name: /Suplente Champions QA/ })).toHaveCount(0);
});

test("un coadministrador sin Equipos solo ve la plantilla pública", async ({ page }) => {
  const { calls } = await mockBackend(page, { authenticated: true, role: "coAdmin" });
  await page.goto("/dashboard/equipos");
  await page.getByRole("button", { name: "Plantilla de Club QA" }).click();
  const dialog = page.getByRole("dialog", { name: "Club QA" });
  await expect(dialog.getByRole("table")).toBeVisible();
  await expect(dialog.getByRole("tab", { name: "Formaciones" })).toHaveCount(0);
  expect(calls.some(({ rpc }) => rpc === "admin_team_formations")).toBe(false);
});

test("relevo directo de un club con cuentas sin nombre de perfil", async ({ page }) => {
  const { calls } = await mockBackend(page, { authenticated: true, role: "principal", succession: true });
  await page.goto("/dashboard/admin?tab=presidentes");

  const outgoing = page.getByRole("row").filter({ hasText: "saliente@example.invalid" });
  await expect(outgoing.locator(".font-semibold").first()).toHaveText("Presidente de Club QA");
  await outgoing.getByRole("button", { name: "Liberar equipo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Retirar presidencia" })).toBeDisabled();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();

  await outgoing.getByRole("button", { name: "Relevar presidente" }).click();
  const dialog = page.getByRole("dialog", { name: "Relevar presidente de Club QA" });
  await expect(dialog.getByRole("button", { name: "Confirmar relevo" })).toBeDisabled();
  await dialog.getByLabel("Nuevo presidente").selectOption({ label: "sucesor@example.invalid" });
  await dialog.getByRole("button", { name: "Confirmar relevo" }).click();
  await expect(page.getByText("Presidencia transferida")).toBeVisible();
  expect(calls.filter(({ rpc }) => rpc === "remove_president").map(({ data }) => data)).toEqual([
    { p_president_id: id(71), p_successor_id: id(72) },
  ]);
});

test("escudos y retiro reversible de un club en Administración", async ({ page }) => {
  const { calls } = await mockBackend(page, { authenticated: true, role: "principal", universeClubs: true });
  await page.goto("/dashboard/admin?tab=torneo");
  const clubRow = page.getByRole("row").filter({ hasText: club.name });
  await expect(clubRow.getByRole("img", { name: `Escudo de ${club.name}` })).toBeVisible();
  await clubRow.getByRole("button", { name: `Quitar del universo a ${club.name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();

  await page.goto("/dashboard/admin?tab=plantillas");
  await page.getByRole("combobox", { name: "Selecciona un club" }).click();
  const option = page.getByRole("option", { name: new RegExp(club.name) });
  await expect(option.getByRole("img", { name: `Escudo de ${club.name}` })).toBeVisible();
  await option.click();
  const rosters = page.getByRole("heading", { name: "Plantillas de clubes" }).locator("../..");
  await rosters.getByRole("button", { name: `Quitar del universo a ${club.name}` }).click();
  await page.getByRole("button", { name: "Confirmar retiro" }).click();
  await expect(page.getByText(`${club.name} pasó al pool de clubes.`)).toBeVisible();

  await page.goto("/dashboard/admin?tab=torneo");
  await page.getByRole("combobox", { name: "Club fuera del universo" }).click();
  const returned = page.getByRole("option", { name: club.name, exact: true });
  await expect(returned).toBeVisible();
  await expect(returned.locator('[title^="' + club.name + '"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(clubRow).toHaveCount(0);
  expect(calls.filter(({ rpc }) => rpc === "admin_exclude_universe_club").map(({ data }) => data))
    .toEqual([{ p_club: club.id }]);
});

test("Plantilla muestra las posiciones de la ficha y conserva la posición de fichas anteriores", async ({ page }) => {
  await mockBackend(page, { authenticated: true, cataloguePositions: true });
  await page.goto("/dashboard/club/plantilla");
  await page.getByRole("tab", { name: "Lista completa" }).click();
  const list = page.getByRole("tabpanel", { name: "Lista completa" });
  const row = list.getByRole("row").filter({ has: page.getByText("Jugador QA 2", { exact: true }) });
  await expect(list.getByRole("columnheader", { name: "Principal" })).toBeVisible();
  await expect(list.getByRole("columnheader", { name: "Secundarias" })).toBeVisible();
  await expect(row.getByRole("cell").nth(2)).toHaveText("MD");
  await expect(row.getByRole("cell").nth(3)).toHaveText("ED");
  await expect(row.getByText("MC", { exact: true })).toHaveCount(0);
  const keeper = list.getByRole("row").filter({ has: page.getByText("Jugador QA 1", { exact: true }) });
  await expect(keeper.getByText("POR", { exact: true })).toBeVisible();
  await expect(keeper.getByText("Sin secundarias")).toBeVisible();
});

test("Todos los jugadores muestra la plantilla completa y ordena todas las columnas de datos", async ({ page }) => {
  await mockBackend(page, { authenticated: true, cataloguePositions: true });
  await page.goto("/dashboard/club/plantilla?tab=lista");
  const table = page.getByRole("tabpanel", { name: "Lista completa" }).getByRole("table");
  const players = table.locator("tbody tr");
  await expect(players).toHaveCount(11);
  for (const label of ["Jugador", "Principal", "Secundarias", "Nacionalidad", "OVR", "Edad", "Valor", "Estado", "Ordenar por número"]) {
    const button = table.getByRole("button", { name: label, exact: true });
    await button.click();
    await expect(button.locator("..")).toHaveAttribute("aria-sort", "ascending");
    if (label === "Jugador") await expect(players.first()).toContainText("Jugador QA 1");
    await button.click();
    await expect(button.locator("..")).toHaveAttribute("aria-sort", "descending");
    if (label === "Jugador") await expect(players.first()).toContainText("Jugador QA 11");
    await expect(players).toHaveCount(11);
  }
  await expect(table.getByRole("button", { name: "Ver ficha" })).toHaveCount(11);
});

test("Plantilla muestra la bandera plana junto al avatar con la nacionalidad en texto", async ({ page }) => {
  await mockBackend(page, { authenticated: true });
  await page.route("https://flagcdn.com/**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="13"/>' }),
  );
  await page.goto("/dashboard/club/plantilla?tab=lista");
  const row = page.getByRole("tabpanel", { name: "Lista completa" })
    .getByRole("row").filter({ has: page.getByText("Jugador QA 1", { exact: true }) });
  const identity = row.getByRole("cell").nth(1);
  await expect(identity.getByText("J1", { exact: true })).toBeVisible();
  await expect(identity.locator('img[src="https://flagcdn.com/es.svg"]')).toBeVisible();
  await expect(row.getByRole("cell", { name: "España", exact: true })).toBeVisible();
});

test("Resumen muestra el código guardado de la competición seleccionada", async ({ page }) => {
  await mockBackend(page, { authenticated: true, squadChampions: true });
  await page.goto("/dashboard/club");
  const competition = page.getByRole("combobox").filter({ has: page.getByRole("option", { name: "Champions", exact: true }) });
  await expect(page.getByText("CHAMPIONS-QA", { exact: true })).toBeVisible();
  await competition.selectOption(competitionId);
  await expect(page.getByText("PRIMERA-QA", { exact: true })).toBeVisible();
  await expect(page.getByText("CHAMPIONS-QA", { exact: true })).toHaveCount(0);
});
