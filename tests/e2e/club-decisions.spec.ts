import { test, expect } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Cambio de titular en borrador y revisión a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    const { calls } = await mockBackend(page, { authenticated: true, squadChampions: true });
    await page.goto("/dashboard/formacion");
    await page.getByRole("button", { name: /^Jugador QA 1,/ }).first().click({ timeout: 5000 });
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(/Sale del once/)).toBeVisible();
    await dialog.getByRole("button", { name: /Entra Suplente Champions QA/ }).click({ timeout: 4000 });
    await expect(page.getByRole("group", { name: /Alineación titular/ }).locator("button[data-slot]").first()).toHaveAccessibleName(/Suplente Champions QA/);
    await expect(page.getByRole("button", { name: "Guardar formación", exact: true })).toBeInViewport();
    await page.getByRole("button", { name: "Vista previa automática" }).click();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("group", { name: /Alineación titular/ }).locator("button[data-slot]").first()).toHaveAccessibleName(/Suplente Champions QA/);
    expect(calls.some(call => call.rpc === "save_competition_match_squad")).toBe(false);
  });
  test("Negociaciones prioriza actividad y respeta enlaces a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, sentOffer: true });
    await page.goto("/dashboard/mercado/negociaciones");
    await expect(page.getByRole("button", { name: /Enviadas/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(/Esperando al otro club/)).toBeVisible();
    await page.getByText(/Cómo se calcula mi saldo/).click();
    await expect(page.getByText(/El disponible ya descuenta/)).toBeVisible();
    await page.goto("/dashboard/mercado/negociaciones?tab=recibidas");
    await expect(page.getByRole("button", { name: /Recibidas/ })).toHaveAttribute("aria-pressed", "true");
  });
}
