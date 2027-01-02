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
    const operation=page.locator("details").filter({hasText:"Corregir operación de Jugador A QA"});
    await expect(operation).toHaveCount(1);
    await operation.locator("summary").click();
    const row=operation.locator("..");
    await expect(row).toContainText("Jugador B QA");
    await expect(row).toContainText("Club rival QA");
    await expect(row).toContainText("Club QA");
    await operation.getByRole("combobox",{name:"Operación"}).selectOption("cancelar");
    await operation.getByLabel(/Motivo obligatorio/).fill("Reserva duplicada");
    const confirm=operation.getByRole("button",{name:"Revisar y confirmar"});
    const reversals=()=>calls.filter(c=>c.rpc==="admin_operation");
    page.once("dialog",async dialog=>{
      expect(dialog.message()).toContain("Jugador A QA");
      expect(dialog.message()).toContain("Reserva duplicada");
      await dialog.dismiss();
    });
    await confirm.click();
    expect(reversals()).toHaveLength(0);
    page.once("dialog",dialog=>dialog.accept());
    await confirm.click();
    await expect(operation).toHaveCount(0);
    expect(reversals().map(c=>c.data)).toEqual([expect.objectContaining({
      p_action:"cancelar",p_reason:"Reserva duplicada",p_data:expect.objectContaining({id:id(55)})
    })]);
    expect(calls.some((c) => c.rpc.includes("execute_reserved"))).toBe(false);
  });
}
