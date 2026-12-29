import { expect, test } from "@playwright/test";
import { mockBackend, competitionId } from "./fixtures";

for (const width of [375, 1440]) {
  test("Accesos, filtros y adquisiciones a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, homeCalendar: true, cataloguePositions: true });
    await page.goto("/dashboard");
    const nav = page.getByRole("navigation", { name: "Accesos del club" });
    await page.getByLabel("Competición", { exact: true }).selectOption(competitionId);
    await expect(nav.getByText("Formación")).toHaveAttribute("href", new RegExp(competitionId));
    await nav.getByText("Plantilla").click();
    await expect(page).toHaveURL(new RegExp(competitionId));
    await page.getByRole("tab", { name: "Lista completa" }).click();
    const list = page.getByRole("tabpanel", { name: "Lista completa" });
    await list.getByLabel("Posición principal o secundaria").selectOption("ED");
    await expect(list.getByText("Jugador QA 2", { exact: true })).toBeVisible();
    await list.getByLabel("Nombre o nacionalidad").fill("sin resultado");
    await expect(list.getByText("0 de 11 jugadores")).toBeVisible();
    await list.getByText("Limpiar filtros").click();
    await expect(list.getByText("11 de 11 jugadores")).toBeVisible();
    await page.goto("/dashboard/draft");
    await expect(page.getByText("Club sin asignar", { exact: true })).toBeVisible();
    await page.getByText("Ver más adquisiciones").click({ timeout: 5000 });
    await expect(page.getByText("Mostrando 26 de 26 adquisiciones")).toBeVisible();
    await page.getByLabel("Buscar en adquisiciones").fill("Alta QA 26");
    await expect(page.getByText("Mostrando 1 de 1 adquisiciones")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("El historial vacío permite buscar y limpiar en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockBackend(page, { authenticated: true, emptyDraft: true });
  await page.goto("/dashboard/draft");
  const search = page.getByLabel("Buscar en adquisiciones");
  await expect(page.getByText("Todavía no hay adquisiciones en el draft.", { exact: true })).toBeVisible();
  await search.fill("Manchester United");
  await expect(page.getByText(/Sin coincidencias/)).toBeVisible();
  await search.fill("");
  await expect(page.getByText("Todavía no hay adquisiciones en el draft.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const width of [375, 1440]) {
  test("Historial recuperado sin turnos registrados a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, archivedDraft: true });
    await page.goto("/dashboard/draft");
    await expect(page.getByText("Mostrando 25 de 37 adquisiciones")).toBeVisible();
    await page.getByText("Ver más adquisiciones").click();
    await expect(page.getByText("Mostrando 37 de 37 adquisiciones")).toBeVisible();
    await page.getByLabel("Buscar en adquisiciones").fill("Acuerdo reservado");
    await expect(page.getByText("Mostrando 16 de 16 adquisiciones")).toBeVisible();
    await page.getByLabel("Buscar en adquisiciones").fill("Alta administrativa");
    await expect(page.getByText("Mostrando 21 de 21 adquisiciones")).toBeVisible();
  });
}
