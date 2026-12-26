import { test, expect } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test("Ingreso y recarga a " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await mockBackend(page);
    await page.goto("/auth");
    await page.locator("#auth-email").fill("president@example.invalid");
    await page.locator("#auth-password").fill("Test9!Access");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("Mi temporada", { exact: true }).first()).toBeVisible();
    await expect(page.locator("#boot-fail")).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Mi temporada", { exact: true }).first()).toBeVisible();
  });
}

test("Recarga disponible si falla el módulo de arranque", async ({ page }) => {
  await page.route("**/src/main.tsx*", route => route.abort());
  await page.goto("/");
  await expect(page.locator("#boot-fail")).toBeHidden();
  await expect(page.getByRole("button", { name: "Recargar página" })).toBeVisible({ timeout: 15000 });
});

for (const status of [500, 503, 401]) {
  test("Inicio explica el error " + status, async ({ page }) => {
    await mockBackend(page, { authenticated: true, dashboardError: status });
    await page.goto("/dashboard");
    await expect(page.getByText(status === 401 ? /Tu sesión venció/ : /El servicio tarda en responder/)).toBeVisible();
    await expect(page.getByRole("button", { name: status === 401 ? "Volver a iniciar sesión" : "Reintentar" })).toBeVisible();
  });
}

test("Acceso avisa cuando falta conexión", async ({ page, context }) => {
  await mockBackend(page);
  await page.goto("/auth");
  await page.locator("#auth-email").fill("president@example.invalid");
  await page.locator("#auth-password").fill("Test9!Access");
  await page.route("**/auth/v1/token*", route => route.abort());
  await context.setOffline(true);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText(/Revisa tu red/)).toBeVisible();
});
