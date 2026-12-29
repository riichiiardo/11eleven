import { test, expect } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test(
    "Perfil: filtrar y cancelar sin guardar a " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      const { calls } = await mockBackend(page, { authenticated: true });
      await page.goto("/dashboard/perfil");
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await expect(button("Guardar cambios")).toBeDisabled();
      const name = page.getByLabel("Nombre real");
      const original = await name.inputValue();
      await name.fill("Borrador QA");
      await expect(button("Guardar cambios")).toBeEnabled();
      await button("Descartar cambios").click();
      await expect(name).toHaveValue(original);
      await page
        .getByRole("link", { name: "Foto de perfil", exact: true })
        .click();
      const search = page.getByLabel("Buscar técnico");
      await search.fill("jose mourinho");
      await expect(
        page.getByText("José Mourinho", { exact: true }),
      ).toBeVisible();
      await page.locator('[title="Vista previa de José Mourinho"]').click();
      await expect(
        page.getByText(/Vista previa · José Mourinho/),
      ).toBeVisible();
      await button("Cancelar").click();
      await expect(button("Guardar foto")).toHaveCount(0);
      await search.fill("xyzqanoexiste");
      await expect(
        page.getByText("Sin coincidencias", { exact: true }),
      ).toBeVisible();
      await button("Limpiar búsqueda").click();
      await expect(
        page.getByText("Pep Guardiola", { exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect(
        calls.filter((call) => call.rpc === "update_profile"),
      ).toHaveLength(0);
    },
  );
}
