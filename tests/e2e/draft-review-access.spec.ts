import { expect, test } from "@playwright/test";
import { id, mockBackend } from "./fixtures";

for (const width of [375, 1440]) {
  for (const profile of ["revisor", "coAdmin", "principal"] as const) {
    test(`Revisión del Draft para ${profile} a ${width}px`, async ({
      page,
    }) => {
      const principal = profile === "principal";
      const reviewer = profile === "revisor";
      await page.setViewportSize({ width, height: 812 });
      await mockBackend(page, {
        authenticated: true,
        role: reviewer ? undefined : profile,
        draftAccess: profile === "coAdmin",
        draftStatus: "borrador",
      });
      const lists = ["Propio", "Visitante", "Sin enviar", "Finalizado"].map(
        (club, i) => ({
          club,
          president: "Presidente " + club,
          presidentId: id(22 + i),
          status: ["submitted", "submitted", "draft", "reviewed"][i],
          revision: 1,
          outgoing: [],
          entries: [
            {
              id: id(410 + i),
              kind: "new",
              name: "Alta " + club,
              positions: ["MC"],
              reviewStatus: i === 3 ? "approved" : "pending",
              price: 500000,
              sofifaUrl: "",
            },
          ],
        }),
      );
      const teams = lists.slice(0, 2).map((list, i) => ({
        id: id(80 + i),
        club: list.club,
        manager: list.president,
        players: [
          {
            name: "Salida " + list.club,
            playerId: id(710 + i),
            presidentId: list.presidentId,
            revision: "1",
            pending: false,
            approved: false,
            destination: null,
          },
        ],
      }));
      const responses: Record<string, unknown> = {
        draft_review_state: {
          isAdmin: principal,
          reviewers: [],
          presidents: [],
          lists,
        },
        review_departures: teams,
        draft_prelist_state: {
          canReview: true,
          entries: [],
          outgoing: [],
          players: [],
          ownPlayers: [],
          clubs: [],
          limit: 6,
          locked: false,
          status: "draft",
          revision: 0,
        },
        draft_outgoing_state: { players: [], receipts: [], locked: false },
      };
      await page.route("**/rpc/*", (route) => {
        const name = new URL(route.request().url()).pathname.split("/").pop()!;
        return Object.hasOwn(responses, name)
          ? route.fulfill({ json: responses[name] })
          : route.fallback();
      });
      await page.goto(
        reviewer ? "/dashboard/club#prelista" : "/dashboard/admin?tab=draft",
      );
      const panel = page.getByRole("region", { name: "Revisión de prelistas" });
      await expect(panel.getByText(/3 prelistas · 2 enviadas/)).toBeVisible();
      await expect(panel.getByText(/Sin enviar|Borrador/i)).toHaveCount(0);
      for (const [index, club] of ["Propio", "Visitante"].entries()) {
        const allowed = principal || index !== 0;
        for (const action of ["alta", "baja"]) {
          const section = panel
            .locator("details")
            .filter({ hasText: club + " · 1 " + action });
          await section.locator("summary").click();
          const approve = section.getByRole("button", {
            name: action === "alta" ? "Aprobar" : "Aprobar baja",
            exact: true,
          });
          if (allowed) await expect(approve).toBeEnabled();
          else {
            await expect(approve).toHaveCount(0);
            await expect(
              section.getByText(/Otro revisor debe aprobar/),
            ).toBeVisible();
          }
        }
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await panel.getByText(/Finalizado · 1 alta/).click();
      await expect(panel.getByText(/Aprobada/).first()).toBeVisible();
      await expect(
        panel
          .locator("details")
          .filter({ hasText: "Finalizado" })
          .getByRole("button"),
      ).toHaveCount(0);
      const search = panel.getByRole("searchbox");
      await search.fill("Sin enviar");
      await expect(
        panel.getByText("Sin prelistas para esa búsqueda."),
      ).toBeVisible();
      await expect(panel.getByText(/0 prelistas · 0 enviadas/)).toBeVisible();
      await search.fill("");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    });
  }
}
