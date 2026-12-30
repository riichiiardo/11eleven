import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test(
    "Buscar secciones y recuperar navegación a " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await mockBackend(page, { authenticated: true, role: "principal" });
      await page.goto("/dashboard");
      const trigger = page.getByRole("button", {
        name: width < 1024 ? "Más" : "Buscar sección",
        exact: true,
      });
      await trigger.click({ timeout: 7000 });
      const panel = page.getByRole("dialog", { name: "Navegación" });
      const search = panel.getByRole("searchbox");
      const links = panel.getByRole("link");
      const all = await links.count();
      expect(all).toBeGreaterThan(10);
      await search.fill("administracion");
      await expect(
        panel.getByRole("link", { name: "Administración", exact: true }),
      ).toBeVisible();
      await search.fill("xyzqa12345");
      await expect(panel.getByText(/Sin coincidencias/)).toBeVisible();
      await panel
        .getByRole("button", { name: "Limpiar búsqueda de secciones" })
        .click();
      await expect(links).toHaveCount(all);
      await search.fill("mi club jugadores");
      await expect(links).toHaveCount(1);
      await expect(
        panel.getByRole("link", { name: "Plantilla", exact: true }),
      ).toBeVisible();
      await search.press("Enter");
      await expect(page).toHaveURL(/club\/plantilla/);
      await trigger.click();
      await expect(search).toHaveValue("");
      await search.fill("ofertas");
      await panel
        .getByRole("link", { name: "Negociaciones", exact: true })
        .click();
      await expect(page).toHaveURL(/mercado\/negociaciones/);
      await expect(panel).toHaveCount(0);
    },
  );
}
test("La navegación de un presidente respeta los permisos", async ({
  page,
}) => {
  await mockBackend(page, { authenticated: true });
  await page.setViewportSize({ width: 375, height: 680 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Más", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Navegación" });
  await panel.getByRole("searchbox").fill("administracion");
  await expect(panel.getByText(/Sin coincidencias/)).toBeVisible();
  await expect(panel.getByRole("link", { name: "Administración" })).toHaveCount(
    0,
  );
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});
