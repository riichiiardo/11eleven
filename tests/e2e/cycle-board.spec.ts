import { expect, test } from "@playwright/test";
import { mockBackend, id } from "./fixtures";

for (const width of [375, 1440]) {
  test(
    "Reservas y negociación sin desbordamiento a " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 });
      await mockBackend(page, { authenticated: true, draftStatus: "borrador" });
      await page.route("**/rpc/market_board*", async (route) => {
        if (route.request().method() === "OPTIONS") return route.fallback();
        await route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: {
            phase: "borrador",
            club: id(20),
            cycle: 1,
            balance: 10000,
            available: 6000,
            bids: [
              {
                name: "Jugador de prueba",
                seller: "Club QA",
                reserved: true,
                id: id(303),
                count: 2,
                best: 4000,
                mine: false,
              },
            ],
            sales: [
              {
                id: id(41),
                player: id(303),
                name: "Jugador de prueba",
                seller: "Club QA",
                sellerId: id(20),
                buyer: "Club B",
                buyerId: id(21),
                cash: 4000,
                status: "reservada",
              },
            ],
          },
        });
      });
      await page.goto("/dashboard/mercado");
      await expect(
        page.getByRole("heading", { name: /Reservas activas/ }).first(),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Pujar" }).first(),
      ).toBeVisible();
      await page.goto("/dashboard/mercado/negociaciones");
      await expect(
        page.getByRole("button", { name: "Vendido", exact: true }),
      ).toBeVisible();
      page.once("dialog", (dialog) => dialog.dismiss());
      await page.getByRole("button", { name: "Vendido", exact: true }).click();
      await page.getByRole("button", { name: "Enviadas", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "Vendido", exact: true }),
      ).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    },
  );
}

test("Una reserva se actualiza en dos clientes sin revelar la oferta a terceros", async ({
  browser,
}) => {
  const contexts = await Promise.all(
    [375, 1440].map((width) =>
      browser.newContext({ viewport: { width, height: 840 } }),
    ),
  );
  let reserved = false;
  try {
    const pages = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    for (const [index, page] of pages.entries()) {
      await mockBackend(page, { authenticated: true, draftStatus: "borrador" });
      await page.route("**/rpc/market_board*", async (route) => {
        if (route.request().method() === "OPTIONS") return route.fallback();
        const club = id(20 + index);
        await route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: {
            phase: "borrador",
            club,
            cycle: 1,
            balance: 10000,
            available: 10000,
            bids: [
              {
                id: id(311),
                name: "Delantero QA",
                seller: "Equipo vendedor",
                reserved,
                count: 2,
                best: 5100,
                mine: false,
              },
            ],
            sales: [],
          },
        });
      });
      await page.goto("/dashboard/mercado");
      await expect(
        page.getByText("1. Negociación", { exact: true }).first(),
      ).toBeVisible();
    }
    for (const state of [true, false]) {
      reserved = state;
      for (const page of pages) {
        await page.evaluate(() =>
          window.dispatchEvent(new Event("cycle-update")),
        );
        const notice = page.getByText("Delantero QA", { exact: false }).first();
        if (state) await expect(notice).toBeVisible();
        else await expect(notice).toHaveCount(0);
        await expect(
          page.getByRole("button", { name: "Vendido", exact: true }),
        ).toHaveCount(0);
      }
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
