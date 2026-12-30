import { test, expect } from "@playwright/test";
import { mockBackend, competitionId } from "./fixtures";

for (const width of [375, 1440]) {
  test("Competición y controles visibles a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, squadChampions: true });
    await page.goto("/dashboard");
    const selector = page.getByRole("combobox", { name: "Competición", exact: true });
    await expect(selector).toHaveValue(/32$/);
    await selector.selectOption(competitionId);
    for (const route of ["club", "club/plantilla", "formacion"]) {
      await page.goto("/dashboard/" + route);
      await expect(selector).toHaveValue(competitionId);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await expect(page.locator("main button[data-slot]").first()).toBeInViewport();
    await page.getByText(/Código e instrucciones · Primera/).click();
    await expect(page.locator("#fc-tactics-code")).toBeVisible();
    await page.goto("/dashboard/mercado");
    await expect(page.locator("#market-search")).toBeInViewport();
    await expect(page.locator('[aria-label="Resultados del mercado"]')).toBeInViewport();
    await page.getByText(/Filtros ·/).click();
    await expect(page.getByRole("tab", { name: "Agentes libres" })).toBeVisible();
  });
}
