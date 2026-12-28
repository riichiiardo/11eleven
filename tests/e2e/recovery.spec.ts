import { test, expect } from "@playwright/test";
import { mockBackend, session } from "./fixtures";

test("El enlace de recuperación permite elegir contraseña", async ({ page }) => {
  await mockBackend(page);
  const { access_token, refresh_token } = session();
  const params = new URLSearchParams({ access_token, refresh_token, type: "recovery", expires_in: "3600", token_type: "bearer" });
  await page.goto("/auth/#" + params);
  await expect(page.getByRole("heading", {name: "Define tu contraseña"})).toBeVisible();
});

test("Un enlace vencido permite solicitar otro", async ({ page }) => {
  await mockBackend(page);
  await page.goto("/auth/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  await expect(page.getByText(/enlace venció/)).toBeVisible();
  await expect(page.getByLabel("Correo electrónico", {exact:true})).toBeVisible();
});
