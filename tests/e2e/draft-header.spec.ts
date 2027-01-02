import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  for (const [status, label] of Object.entries({
    borrador: "Draft en negociación",
    en_curso: "Draft abierto",
    pausado: "Draft abierto · reloj en pausa",
    cerrado: "Draft cerrado",
  })) {
    test(`Encabezado real a ${width} con ${status}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await mockBackend(page, { authenticated: true, role: "principal", draftStatus: status });
      await page.goto("/dashboard/admin");
      await expect(page.locator("header").getByText(label, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByText("Fase actual · " + label, { exact: true })).toBeVisible();
      if (status !== "en_curso") await expect(page.getByText("Draft abierto", { exact: true })).toHaveCount(0);
    });
  }
}
