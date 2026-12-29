import { test, expect } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Estados: filtrar sin editar a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    const { calls } = await mockBackend(page, {
      authenticated: true,
      cataloguePositions: true,
    });
    await page.goto("/dashboard/club/plantilla?tab=estados");
    const tab = page.getByRole("tabpanel", { name: "Estados" });
    await expect(
      page.getByRole("heading", { name: "Estado de jugadores" }),
    ).toBeVisible();
    await expect(
      page.getByRole("searchbox", { name: "Nombre o nacionalidad" }),
    ).toHaveCount(1);
    const button = (name: string) =>
      tab.getByRole("button", { name, exact: true });
    await expect(
      tab.getByText("11 de 11 jugadores", { exact: true }),
    ).toBeVisible();
    await button("Filtrar por Neutro").click();
    await expect(button("Filtrar por Neutro")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await tab.getByLabel("Posición principal o secundaria").selectOption("ED");
    await tab.getByLabel("Nombre o nacionalidad").fill("espana");
    await expect(
      tab.getByLabel("Situación de Jugador QA 2", { exact: true }),
    ).toBeVisible();
    await button("Filtrar por Vendido").click();
    await expect(tab.getByText(/Sin coincidencias/)).toBeVisible();
    await button("Limpiar filtros").click();
    await expect(
      tab.getByText("11 de 11 jugadores", { exact: true }),
    ).toBeVisible();
    await expect(button("Filtrar por Vendido")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    expect(calls.some((c) => c.rpc === "change_squad_availability")).toBe(
      false,
    );
  });
}
