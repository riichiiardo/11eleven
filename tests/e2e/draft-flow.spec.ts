import { expect, test } from "@playwright/test";
import { mockBackend, draft } from "./fixtures";

for (const width of [375, 1440]) {
  for (const isMyTurn of [false, true]) {
    test(`Draft a ${width} con turno propio ${isMyTurn}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      await mockBackend(page, { authenticated: true });
      const player = {
        playerId: "00000000-0000-4000-8000-000000000001", name: "Jugador de prueba",
        position: "ED", group: "FWD", price: 5000000, ovr: 80, age: 23,
        offerable: true, nationality: "España", flag: "ES",
      };
      let picks = 0;
      await page.route("**/rpc/draft_check*", route => route.fulfill({ json: {
        summary: { ...draft, status: "en_curso", isMyTurn, currentDeadline: Date.now() + 120000,
          currentNickname: "Presidente QA", totalPicks: 0, myBudget: 50000000, squadSize: 20, squadSizeLimit: 28 },
        turnOrder: [], picks: [],
      } }));
      await page.route("**/rpc/next_prelist_pick*", route => route.fulfill({ body: JSON.stringify(isMyTurn ? { id: player.playerId, name: player.name } : null), contentType: "application/json" }));
      await page.route("**/rpc/draft_pool*", route => route.fulfill({ json: { players: [player], total: 1 } }));
      await page.route("**/rpc/draft_pick*", route => {
        picks++;
        return route.abort();
      });
      await page.goto("/dashboard/draft");
      await page.locator("#draft-search").fill("Jugador");
      await expect(page.getByRole("button", { name: /^Jugador de prueba/ })).toBeDisabled();
      if (isMyTurn) {
        await page.getByRole("button", { name: /Revisar primera alta/ }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("button", { name: /Confirmar/ })).toBeEnabled();
        await dialog.getByText("Cancelar").click();
      } else {
        await expect(page.getByText(/Explora jugadores mientras esperas/)).toBeVisible();
      }
      expect(picks).toBe(0);
      await page.getByRole("link", { name: /Ver historial/ }).click();
      await expect(page.getByLabel("Buscar en adquisiciones")).toBeInViewport();
    });
  }
}
