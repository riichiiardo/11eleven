import { expect, test } from "@playwright/test";
import { mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  test(
    "El catálogo sigue al club en navegación, presidentes e historial a " +
      width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 812 });
      const crestUrl = "/crests/leeds-united.png";
      await mockBackend(page, {
        authenticated: true,
        role: "principal",
        succession: true,
        archivedDraft: true,
        clubBadge: { name: "Club QA", crestUrl },
      });
      for (const path of [
        "/dashboard",
        "/dashboard/admin?tab=presidentes",
        "/dashboard/draft",
      ]) {
        await page.goto(path);
        const roots = page.locator(
          path.includes("presidentes")
            ? "main tr"
            : path.endsWith("draft")
              ? "main li"
              : "header, aside",
        );
        const image = roots
          .locator('img[src$="leeds-united.png"]')
          .filter({ visible: true })
          .first();
        await expect(image).toBeVisible();
        await image.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
          )
          .toBeGreaterThan(0);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      }
    },
  );
}

test("Si el escudo remoto falla se carga la copia local del equipo", async ({
  page,
}) => {
  await mockBackend(page, {
    authenticated: true,
    clubBadge: {
      name: "FC Andorra",
      crestUrl: "https://fixture.supabase.co/no-crest.png",
    },
  });
  await page.goto("/dashboard");
  const shield = page
    .getByRole("img", { name: "Escudo de FC Andorra" })
    .first();
  await expect(shield.locator("img")).toHaveAttribute(
    "src",
    /crests\/fc-andorra\.png$/,
  );
  await expect
    .poll(() =>
      shield
        .locator("img")
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
});

test("Un club sin imagen muestra un escudo provisional sin romper la fila", async ({
  page,
}) => {
  await mockBackend(page, {
    authenticated: true,
    clubBadge: { name: "Club QA", crestUrl: "/archivo-roto.png" },
  });
  await page.route("**/archivo-roto.png", (r) => r.abort());
  await page.goto("/dashboard");
  const shield = page.getByRole("img", { name: "Escudo de Club QA" }).first();
  await expect(shield).toHaveAttribute("title", /Escudo provisional/);
  await expect(shield.locator("img")).toHaveCount(0);
  await expect(shield).toHaveText("QA");
});
