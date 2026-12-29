import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Equipos y resultados por club a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, leagueViews: true });
    await page.goto("/dashboard/equipos");
    await page.getByLabel("Buscar club o presidente").fill("jose");
    await expect(page.getByText("1 de 2 clubes")).toBeVisible();
    await page.getByLabel("Liga del club").selectOption({ label: "Primera" });
    await expect(page.getByText("0 de 2 clubes")).toBeVisible();
    await page.getByLabel("Liga del club").selectOption("");
    await page.getByLabel("Gestión del club").selectOption("bot");
    await expect(page.getByText("0 de 2 clubes")).toBeVisible();
    await page.getByText("Limpiar filtros").click();
    await expect(page.getByText("2 de 2 clubes")).toBeVisible();
    await page.goto("/dashboard/competicion");
    const team = page.getByLabel("Buscar equipo local o visitante");
    await team.fill("atletico", { timeout: 5000 });
    await expect(page.getByRole("status").filter({ hasText: "2 de 2" })).toBeVisible();
    await page.getByLabel("Filtrar resultados por jornada o fase").selectOption("round-1");
    await expect(page.getByRole("status").filter({ hasText: "1 de 2" })).toBeVisible();
    await team.fill("inexistente");
    await expect(page.getByText("Sin coincidencias")).toBeVisible();
    await page.getByText("Limpiar filtros").click();
    await page.getByRole("button", { name: "Estadísticas de jugadores" }).click();
    await page.getByLabel("Buscar jugador o equipo en actas").fill("angel");
    const row = page.getByRole("row").filter({ hasText: "Ángel QA" });
    await expect(row.getByRole("rowheader")).toContainText("2");
    await expect(page.getByText("Luis QA")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
