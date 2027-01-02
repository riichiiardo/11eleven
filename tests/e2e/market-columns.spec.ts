import { test, expect } from "@playwright/test";
import { mockBackend, id } from "./fixtures";

for (const width of [375, 768, 1440]) {
  test("Mercado conserva las columnas a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page, { authenticated: true, closedMarket: width === 375 });
    await page.route("**/rpc/market_search*", async route => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      const players = ["Leo", "Alexander Arnold de Prueba", "José Pérez"].map((name, index) => ({
        name, playerId: id(300 + index), nationality: "España", age: 25,
        position: "LD", group: "DEF", ovr: 80 + index, value: [500000, 100000000, 2500000][index],
        kind: index ? "club" : "libre", availability: index ? "neutro" : "libre",
        ownerClubName: index ? "Club Deportivo de Prueba" : null,
        offerable: index !== 2, blockedReason: index === 2 ? "Bloqueado" : null,
      }));
      await route.fulfill({ json: { players, total: players.length, nationalities: [] },
        headers: { "access-control-allow-origin": "*" } });
    });
    await page.goto("/dashboard/mercado");
    const rows = page.locator(".market-row");
    await expect(rows).toHaveCount(3);
    const columns = await rows.evaluateAll(items => items.map(row =>
      Array.from(row.children).slice(0, 5).map(cell => {
        const rect = cell.getBoundingClientRect();
        return [Math.round(rect.left), Math.round(rect.right)];
      }),
    ));
    expect(columns[1]).toEqual(columns[0]);
    expect(columns[2]).toEqual(columns[0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole("button",{name:"Fichar",exact:true})).toHaveCount(0);
    await expect(rows.first().getByText(/Solo por turno en Draft/)).toBeVisible();
    if(width===375) await expect(rows.nth(1).getByRole("button",{name:"Enviar oferta"})).toHaveCount(0);
    else await expect(rows.nth(1).getByRole("button",{name:"Enviar oferta"})).toBeVisible();
    await rows.first().getByRole("button", { name: "Comparar" }).click();
    await expect(page.getByRole("dialog").getByText(/Leo · 80/)).toBeVisible();
    await page.getByRole("button", { name: "Volver a resultados" }).click();
    await page.locator("#market-search").fill("Leo");
    await page.getByRole("link", { name: /Ofertas recibidas/ }).first().click();
    await page.getByRole("link", { name: "Explorar mercado" }).first().click();
    await expect(page.locator("#market-search")).toHaveValue("Leo");
  });
}
