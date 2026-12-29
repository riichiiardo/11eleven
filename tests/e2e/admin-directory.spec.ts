import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Consultar administración a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, role: "principal", succession: true });
    const openSection = async (tab: string) => {
      await page.goto("/dashboard/admin?tab=" + tab);
      await expect(page.getByRole("button", { name: "Limpiar filtros", exact: true })).toBeVisible({ timeout: 7000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    const clear = page.getByRole("button", { name: "Limpiar filtros", exact: true });
    await openSection("presidentes");
    await page.getByLabel("Asignación de equipo").selectOption({ label: "Sin equipo" });
    await expect(page.getByText("1 de 2", { exact: true })).toBeVisible();
    await expect(page.getByText(/sucesor@example.invalid/)).toBeVisible();
    await page.getByLabel("Nombre, correo o club").fill("saliente");
    await expect(page.getByText("Sin coincidencias", { exact: true })).toBeVisible();
    await clear.click();
    await expect(page.getByText("2 de 2", { exact: true })).toBeVisible();
    await openSection("torneo");
    await page.getByLabel("Presidencia del club").selectOption({ label: "Con presidente" });
    await expect(page.getByText("Sin coincidencias", { exact: true })).toBeVisible();
    await clear.click();
    await expect(page.getByText("1 de 1", { exact: true })).toBeVisible();
    await openSection("auditoria");
    await page.getByLabel("Tipo de operación").selectOption("oferta.ejecutada");
    await page.getByLabel("Buscar en el registro visible").fill("fichaje");
    await expect(page.getByText("Ver registro")).toBeVisible();
    await page.getByLabel("Buscar en el registro visible").fill("sin coincidencia QA");
    await expect(page.getByText("Sin coincidencias", { exact: true })).toBeVisible();
    await clear.click();
    await expect(page.getByText("Ver registro")).toBeVisible();
  });
}
