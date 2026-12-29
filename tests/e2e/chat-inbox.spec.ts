import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test(
    "Bandeja, búsqueda y navegación de chat a " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      const { calls } = await mockBackend(page, {
        authenticated: true,
        chatDirectory: true,
      });
      await page.goto("/dashboard/chat");
      const search = page.getByRole("searchbox");
      await expect(page.getByText("4 de 4 conversaciones")).toBeVisible();
      await page.getByRole("button", { name: "Sin leer", exact: true }).click();
      await search.fill("atletico");
      await expect(page.getByText("1 de 4 conversaciones")).toBeVisible();
      await expect(page.getByRole("link", { name: /José QA/ })).toBeVisible();
      await page.getByRole("button", { name: "Ofertas", exact: true }).click();
      await expect(page.getByText("Sin coincidencias")).toBeVisible();
      await search.fill("");
      await expect(page.getByRole("link", { name: "Oferta QA" })).toBeVisible();
      await page.getByRole("button", { name: "Limpiar filtros" }).click();
      await expect(page.getByText("4 de 4 conversaciones")).toBeVisible();
      expect(
        calls.some((call) =>
          ["chat_history", "chat_mark_read", "chat_send"].includes(call.rpc),
        ),
      ).toBe(false);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.getByRole("link", { name: /José QA/ }).click();
      await expect(
        page.getByRole("heading", { name: "José QA" }),
      ).toBeVisible();
      await page.getByText("Volver a la bandeja").click();
      await expect(page.getByText("4 de 4 conversaciones")).toBeVisible();
      expect(calls.some((call) => call.rpc === "chat_send")).toBe(false);
    },
  );
}
