import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Archivo de transmisiones a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true });
    await page.goto("/dashboard/transmision?video=EUpPyzN-sTU&t=4193");
    const video = page.getByLabel("Seleccionar transmisión o grabación");
    const search = page.getByRole("searchbox", { name: "Buscar grabación" });
    const league = page.getByRole("combobox", {
      name: "Competición",
      exact: true,
    });
    const round = page.getByLabel("Jornada o fase");
    await page.getByText("Explorar grabaciones").click({ timeout: 6000 });
    await expect(search).toBeFocused();
    await league.selectOption("primera");
    await round.selectOption("11");
    await expect(page.getByText("1 de 17 grabaciones")).toBeVisible();
    await search.fill("noexisteqa");
    await expect(page.getByText("Sin coincidencias")).toBeVisible();
    await expect(video).toHaveValue("EUpPyzN-sTU");
    await expect(page.locator("#transmision iframe")).toHaveAttribute(
      "src",
      /start=4193/,
    );
    await page.getByText("Limpiar filtros").click();
    await expect(page.getByText("17 de 17 grabaciones")).toBeVisible();
    await league.selectOption("fa-cup");
    await expect(page.getByText("2 de 17 grabaciones")).toBeVisible();
    await expect(round).toHaveValue("");
    await page.getByRole("button", { name: /4Tos FA CUP.*1 min 16 s/ }).click();
    await expect(video).toHaveValue("RTZJHD2pLu0");
    await expect(page.locator("#transmision iframe")).toHaveAttribute(
      "src",
      /RTZJHD2pLu0/,
    );
    await page.getByRole("button", { name: "Directo del canal" }).click();
    await expect(video).toHaveValue("live");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}
