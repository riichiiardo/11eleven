import { expect, test } from "@playwright/test";
import { competitionId, mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Resumen: consultar convocados por rol a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    const { calls } = await mockBackend(page, {
      authenticated: true,
      squadChampions: true,
    });
    await page.goto("/dashboard/club");
    const competition = page.getByRole("combobox", {
      name: "Competición",
      exact: true,
    });
    const list = page.getByRole("button", {
      name: "Lista por rol",
      exact: true,
    });
    await list.click({ timeout: 6000 });
    await expect(list).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("region", { name: "Titulares" }).getByRole("button"),
    ).toHaveCount(11);
    await expect(
      page.getByRole("region", { name: "Suplentes" }).getByRole("button"),
    ).toHaveCount(1);
    const search = page.getByLabel("Buscar jugador en la convocatoria");
    await search.fill("suplente champions");
    await expect(
      page.getByText("1 de 12 jugadores", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: /Suplente Champions QA/ }).click();
    await expect(
      page.getByRole("dialog", {
        name: /Ficha detallada de Suplente Champions QA/,
      }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await search.fill("xxxxnoresult");
    await expect(
      page.getByText("Sin coincidencias", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Limpiar búsqueda", exact: true })
      .click();
    await expect(
      page.getByText("12 de 12 jugadores", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await competition.selectOption(competitionId);
    await expect(
      page.getByText("Aún no hay una formación guardada para Primera."),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Editar táctica" }),
    ).toHaveAttribute("href", new RegExp(competitionId));
    await competition.selectOption({ label: "Champions" });
    await page.getByRole("button", { name: "Campo", exact: true }).click();
    await expect(
      page.getByRole("group", { name: /Alineación titular/ }),
    ).toBeVisible();
    expect(
      calls.some((call) => call.rpc === "save_competition_match_squad"),
    ).toBe(false);
  });
}
