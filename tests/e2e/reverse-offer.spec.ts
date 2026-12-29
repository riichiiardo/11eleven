import { expect, test } from "@playwright/test";
import { id, mockBackend } from "./fixtures";

for (const [tab, width] of [
  ["mercado", 1440],
  ["draft", 375],
] as const) {
  test("Reversar solo un acuerdo desde " + tab, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    const { calls } = await mockBackend(page, {
      authenticated: true,
      role: "principal",
      adminReservation: true,
    });
    await page.goto("/dashboard/admin?tab=" + tab);
    const trigger = page.getByRole("button", {
      name: /Reversar acuerdo de Jugador A QA/,
    });
    await expect(trigger).toHaveCount(1, { timeout: 6000 });
    await trigger.click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Jugador A QA");
    await expect(dialog).toContainText("Jugador B QA");
    await expect(dialog).toContainText("Club rival QA");
    await expect(dialog).toContainText("Club QA");
    await dialog.getByText("Mantener reserva").click();
    const reversals = () =>
      calls.filter((c) => c.rpc === "admin_reverse_reserved_offer");
    expect(reversals()).toHaveLength(0);
    await trigger.click();
    await dialog.getByText("Confirmar reversión").click();
    await expect(trigger).toHaveCount(0);
    await expect(
      page.getByText("No hay acuerdos reservados.", { exact: false }).first(),
    ).toBeVisible();
    expect(reversals().map((c) => c.data)).toEqual([{ p_offer_id: id(55) }]);
    expect(calls.some((c) => c.rpc.includes("execute_reserved"))).toBe(false);
  });
}
