import { expect, test } from "@playwright/test";
import { mockBackend, competitionId, id } from "./fixtures";

for (const width of [375, 1440]) {
  test(
    "Consultar cuotas del XI sin activar otra competición a " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      const { calls } = await mockBackend(page, {
        authenticated: true,
        ruleSummary: true,
      });
      await page.goto("/dashboard/reglas");
      const summary = page.getByRole("region", {
        name: "Resumen del reglamento",
      });
      await expect(summary.getByText("6 altas y bajas")).toBeVisible({
        timeout: 7000,
      });
      const league = summary.getByRole("article", {
        name: "Primera",
        exact: true,
      });
      await expect(league.getByText("Sub-21")).toBeVisible();
      await expect(league.getByText("De 2 a 4")).toBeVisible();
      await expect(league.getByText("Regla activa del XI")).toBeVisible();
      const cup = summary.getByRole("article", { name: "Copa QA" });
      await expect(cup.getByText("De 1 a 2")).toBeVisible();
      await expect(cup.getByText("Sin restricción")).toHaveCount(2);
      await page
        .getByRole("button", { name: "Plantilla y presupuesto", exact: true })
        .click();
      await cup.getByRole("button").click();
      const picker = page.getByRole("combobox", {
        name: "Competición",
        exact: true,
      });
      await expect(picker).toHaveValue(id(32));
      await expect(page.getByLabel("Nombre de competición")).toBeDisabled();
      await expect(league.getByText("Regla activa del XI")).toBeVisible();
      await league.getByRole("button").click();
      await expect(picker).toHaveValue(competitionId);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect(calls.some((c) => /save|update|set_/.test(c.rpc))).toBe(false);
    },
  );
}
