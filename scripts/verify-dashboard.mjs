import assert from "node:assert/strict";
import { createServer } from "vite";
import React from "react";
import { renderToString } from "react-dom/server";

const server = await createServer({
  server: { middlewareMode: true },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { adaptTournamentState, adaptDraftPool } = await server.ssrLoadModule(
    "/src/infrastructure/supabase/adapters.ts",
  );
  assert.deepEqual(adaptDraftPool({ players: [], total: 0 }), []);
  assert.deepEqual(
    adaptDraftPool({ players: [{ playerId: "test" }], total: 1 }),
    [{ playerId: "test" }],
  );
  assert.throws(() => adaptDraftPool(null), /respuesta no válida/);
  assert.throws(() => adaptDraftPool({ players: {} }), /respuesta no válida/);
  const { DEFAULT_RULES, computeSquadStats } = await server.ssrLoadModule(
    "/src/domain/rulesEngine.ts",
  );
  const raw = {
    needsLeague: false,
    needsClub: false,
    rules: DEFAULT_RULES,
    club: {
      name: "Test Club",
      shortName: "TST",
      country: "España",
      colorPrimary: "#000000",
      colorSecondary: "#ffffff",
    },
    squad: [],
    budget: { available: 350000000 },
    president: { nickname: "Test" },
    tournament: {
      status: "inscripciones",
      name: "Test League",
      currentMatchday: 1,
    },
    stats: computeSquadStats([]),
    activity: [],
    competition: { standings: [], previousMatch: null, myMatch: null },
    market: { freeAgents: 0 },
    draft: null,
    availability: {},
  };
  const { seasonLineupWarnings } = await server.ssrLoadModule("/src/lib/competition-lineup.ts");
  const { FORMATIONS } = await server.ssrLoadModule("/src/domain/rulesEngine.ts");
  const formation = "4-2-3-1";
  const keeperSlot = FORMATIONS[formation].slots.find((slot) => slot.group === "GK").id;
  const lineup = { formation, slots: [{ slotId: keeperSlot, playerId: "keeper" }, { slotId: "other", playerId: "young" }] };
  const primera = { id: "first", ruleId: "primera", name: "Primera", lineup };
  const mx = { id: "mx", ruleId: "liga-mx", name: "Liga MX", lineup };
  const champions = { id: "cup", ruleId: "champions", name: "Champions", lineup };
  const options = [primera, mx, champions];
  const policyState = {
    ...raw,
    club: { ...raw.club, country: "México" },
    squad: [{ playerId: "keeper", age: 25, nationality: "Mexico" }, { playerId: "young", age: 19, nationality: "Argentina" }],
    rules: { configuration: { competitions: [
      { id: "primera", seasonLineup: { under20Min: 2, clubNationMin: 2, oneUnder20ClubNationMin: 3, distinctKeeperFrom: ["liga-mx"], americaMin: 0 } },
      { id: "liga-mx", seasonLineup: { under20Min: 0, clubNationMin: 1, oneUnder20ClubNationMin: 0, distinctKeeperFrom: ["primera"], americaMin: 2, americaDistinct: true } },
      { id: "champions" },
    ] } },
  };
  assert.deepEqual(seasonLineupWarnings(policyState, lineup, options, primera), [
    "Nacionales del club titulares: 1 de 3 requeridos.",
    "El portero titular también está guardado como titular en Liga MX.",
  ]);
  assert.deepEqual(seasonLineupWarnings(policyState, lineup, options, champions), []);
  assert.ok(seasonLineupWarnings(policyState, lineup, options, mx).includes("Titulares de América adicionales a la cuota nacional: 1 de 2 requeridos."));
  const withoutYouth = { ...policyState, squad: policyState.squad.filter((player) => player.age >= 20) };
  assert.ok(seasonLineupWarnings(withoutYouth, lineup, options, primera).includes("Sub-20 titulares: 0 de 2 requeridos."));
  const { additionalChecks } = await server.ssrLoadModule("/src/lib/rule-configuration.ts");
  const youthPlayers = [{ age: 20 }, { age: 21 }];
  const youthRules = { configuration: {
    activeCompetitionId: "primera",
    customRules: [],
    competitions: [{
      ...policyState.rules.configuration.competitions[0],
      youthAgeLimit: 21,
      u20: { enabled: true, min: 2, max: 11 },
      nationals: { enabled: false },
    }],
  } };
  assert.equal(additionalChecks(youthRules, youthPlayers, youthPlayers, "xi")[0].value, "1 / 2–11");
  assert.ok(seasonLineupWarnings(
    { ...policyState, rules: youthRules, squad: [{ playerId: "young", age: 21, nationality: "Argentina" }] },
    lineup, options, primera,
  ).includes("Sub-21 titulares: 0 de 2 requeridos."));
  const ready = adaptTournamentState(raw);
  assert.equal(ready.lineup.slots.length, 11);
  assert.ok(ready.evaluation);
  assert.ok(ready.lineupEvaluation);
  assert.ok(Array.isArray(ready.actions));
  assert.deepEqual(ready.lineupEvaluation.starters, []);
  assert.equal(ready.lineupEvaluation.valid, false);
  const saved = {
    formation: "4-2-3-1",
    slots: [{ slotId: "GK", playerId: null }],
  };
  assert.deepEqual(
    adaptTournamentState({ ...raw, lineup: saved }).lineup,
    saved,
  );
  assert.equal(adaptTournamentState(null), null);
  const gate = { needsClub: true };
  assert.equal(adaptTournamentState(gate), gate);
  const { MemoryRouter } = await server.ssrLoadModule("react-router");
  for (const name of ["Home", "Club", "Squad", "Formation"]) {
    const { default: Page } = await server.ssrLoadModule(
      `/src/pages/app/${name}.tsx`,
    );
    const html = renderToString(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(Page, { state: ready, competitions: [
          {id:"liga",name:"Liga de prueba",ruleId:null,lineup:null},
          {id:"copa",name:"Copa de prueba",ruleId:null,lineup:null},
        ] }),
      ),
    );
    if (name === "Formation") {
      assert.ok(html.includes("Cambiar formación"));
      assert.ok(html.includes("Liga de prueba") && html.includes("Copa de prueba"));
      assert.ok(html.includes('role="img"'));
      assert.ok(!html.includes("Formaciones disponibles"));
    }
    assert.ok(html.length > 500, `${name} must render content`);
    assert.ok(
      !html.includes("No se pudieron cargar"),
      `${name} must render its module rather than an error placeholder`,
    );
    console.log(
      `${name}: rendered successfully with the repaired RPC contract.`,
    );
  }
  console.log(
    "Dashboard contract: missing XI repaired, saved XI preserved, empty roster and onboarding handled.",
  );
} finally {
  await server.close();
}
