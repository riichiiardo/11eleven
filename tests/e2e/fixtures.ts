import type { Page } from "@playwright/test";
import { DEFAULT_RULES, FORMATIONS, autoLineup, computeSquadStats } from "../../src/domain/rulesEngine";

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const token = "ab".repeat(32);
export const tournament = {
  resultsVisible: true, resultsPublished: true,
  id: id(11), name: "Universo QA", season: "2026", status: "inscripciones",
  statusLabel: "Inscripciones", statusHint: "", currentMatchday: 1, totalMatchdays: 0, marketOpen: true,
};
export const club = {
  id: id(20), name: "Club QA", shortName: "QA", country: "España", league: "Primera",
  colorPrimary: "#0b1a30", colorSecondary: "#ffffff",
};
const user = {
  id: id(1), aud: "authenticated", role: "authenticated", email: "president@example.invalid",
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z",
};
const profile = { id: user.id, email: user.email, name: "Presidente QA", nickname: "Presidente QA", image: null };

export function session() {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return {
    access_token: `${encoded({ alg: "HS256", typ: "JWT" })}.${encoded({ sub: user.id, exp: expires_at, role: "authenticated" })}.test`,
    refresh_token: "test-refresh", expires_at, expires_in: 3600, token_type: "bearer", user,
  };
}

const code = "4-2-3-1";
const squad = FORMATIONS[code].slots.map((slot, index) => {
  const position = slot.accepts[0];
  return {
    squadPlayerId: id(100 + index), playerId: id(200 + index), name: `Jugador QA ${index + 1}`,
    position, positions: [position], group: slot.group, ovr: 80, age: 19,
    nationality: "España", value: 1000000, availability: "neutro",
  };
});
const rules = { ...DEFAULT_RULES, squadSize: squad.length, budget: 500000000, minClubNationXi: 0 };
const competition = { available: false, leader: null, previousMatch: null, myMatch: null, matchdays: [], standings: [], currentMatchday: 1, totalMatchdays: 0 };
const market = { open: true, freeAgents: 0, received: 0, sent: 0, reserved: 0, executed: 0, committedCash: 0 };
export const competitionId = id(31);
export const draft = {
  status: "borrador", statusLabel: "Borrador", order: [], history: [], round: 1,
  totalRounds: 3, poolSize: 0, reservedPending: 0, orderSize: 1, eligible: [],
};

export async function mockBackend(page: Page, options: { clubBadge?: { name: string; crestUrl: string | null }; draftAccess?: boolean; draftStatus?: string; ruleSummary?: boolean; adminReservation?: boolean; chatDirectory?: boolean; leagueViews?: boolean; archivedDraft?: boolean; emptyDraft?: boolean; closedMarket?: boolean; sentOffer?: boolean; dashboardError?: number; authenticated?: boolean; role?: "principal" | "coAdmin"; onboarding?: boolean; incomingOffer?: boolean; missingProfileName?: boolean; homeCalendar?: boolean; squadChampions?: boolean; teamAccess?: boolean; succession?: boolean; universeClubs?: boolean; cataloguePositions?: boolean } = {}) {
  const range = { enabled: false, min: 0, max: 11 };
  const leagueRules = {
    id: competitionId, name: "Primera", kind: "league", rounds: 2, playoffTeams: 0,
    promotions: 0, relegations: 0, promotionTarget: "", relegationTarget: "", customRules: [],
    u20: { enabled: true, min: 2, max: 4 }, youthAgeLimit: 21,
    nationals: { enabled: true, min: 3, max: 3 }, nationality: "España",
  };
  const withSummary = {
    ...rules,
    configuration: {
      budget: rules.budget, squadSize: rules.squadSize, lineupLockHours: 3,
      groups: { GK: range, DEF: range, MID: range, FWD: range }, realClub: range,
      draft: { maxTransfers: 5, extraPlayer: true }, activeCompetitionId: competitionId,
      competitions: [leagueRules, {
        ...leagueRules, id: id(32), kind: "cup", name: "Copa QA",
        u20: range, nationals: range, extraNationals: { enabled: true, min: 1, max: 2 },
      }], customRules: [],
    },
  };
  const currentProfile = options.missingProfileName ? { ...profile, name: null } : profile;
  const substitute = { ...squad[0], squadPlayerId: id(299), playerId: id(399), name: "Suplente Champions QA" };
  const currentSquad = options.cataloguePositions
    ? squad.map((player, index) => index === 1
        ? { ...player, position: "MC", positions: ["MD", "ED"] }
        : index === 0 ? { ...player, position: "POR", positions: [] } : player)
    : options.squadChampions ? [...squad, substitute] : squad;
  const calls: { rpc: string; data: Record<string, unknown> }[] = [];
  let joined = !options.onboarding;
  let ownsClub = !options.onboarding;
  let saved = false;
  let reserved = false;
  let succeeded = false;
  let clubInUniverse = true;
  const successionPresidents = [
    { id: id(71), userId: id(73), displayName: "Presidente", nickname: "Presidente",
      email: "saliente@example.invalid", clubId: club.id, clubName: club.name,
      squadSize: squad.length, budget: rules.budget, budgetExtra: 0, joinedAt: Date.now() },
    { id: id(72), userId: id(74), displayName: "Presidente", nickname: "Presidente",
      email: "sucesor@example.invalid", clubId: null, clubName: null,
      squadSize: 0, budget: 0, budgetExtra: 0, joinedAt: Date.now() },
  ];
  const offer = {
    id: id(55), side: "recibida", bidderIsMe: false, bidderNickname: "Rival QA",
    bidderClubName: "Club rival QA", bidderClubColors: ["#0b1a30", "#ffffff"],
    sellerNickname: profile.nickname, sellerClubName: club.name,
    sellerClubColors: ["#0b1a30", "#ffffff"], requested: [], offered: [], blockers: [],
    checks: [], cash: 52580000, updatedAt: Date.now(),
  };
  let reversed = false;
  const deal = {
    ...offer, status: "reservada", type: "intercambio", agreedAt: Date.now(),
    requested: [{ ...squad[0], name: "Jugador A QA" }],
    offered: [{ ...squad[1], name: "Jugador B QA" }],
  };
  const role = options.role ?? null;
  if (options.authenticated) {
    await page.addInitScript((value) => {
      localStorage.setItem("sb-fixture-auth-token", JSON.stringify(value));
    }, session());
  }
  await page.routeWebSocket("wss://fixture.supabase.co/**", (socket) => socket.close());
  await page.route("https://**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "fixture.supabase.co") return route.abort();
    const json = (value: unknown, status = 200) => route.fulfill({
      status, json: value, headers: { "access-control-allow-origin": "*" },
    });
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: {
        "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": "*",
      } });
    }
    if (url.pathname.endsWith("/health")) return json({ ok: true });
    if (url.pathname.endsWith("/signup")) return json({ ...user, identities: [] });
    if (url.pathname.endsWith("/token")) return json(session());
    if (url.pathname.endsWith("/user")) return json(user);
    if (url.pathname.endsWith("/profiles")) return json(currentProfile);
    if (!url.pathname.startsWith("/rest/v1/rpc/")) return json(null, 404);
    const rpc = url.pathname.split("/").pop()!;
    const data = route.request().postDataJSON() ?? {};
    calls.push({ rpc, data });
    switch (rpc) {
      case "preview_universe_invite": return json(data.p_token === token ? tournament.name : null);
      case "redeem_universe_invite": joined = true; return json({ id: tournament.id, name: tournament.name });
      case "choose_catalog_team": ownsClub = true; return json(club.id);
      case "save_competition_match_squad": saved = true; return json(null);
      case "tournament_state":
        if (options.dashboardError) return json({ message: "Backend unavailable" }, options.dashboardError);
        if (!joined) return json({ needsLeague: true, user: currentProfile, leagues: [] });
        if (!ownsClub) return json({
          needsClub: true, user: currentProfile, tournament, rules, isAdmin: false, leagues: [],
          teamCatalog: [{ ...club, colors: [club.colorPrimary, club.colorSecondary], playerCount: 11, takenByMe: false, takenByOther: false }],
        });
        return json({
          user: currentProfile, needsLeague: false, needsClub: false, tournament: { ...tournament, ...(options.draftStatus && { status: "draft_abierto", statusLabel: "Draft abierto" }), marketOpen: !options.closedMarket }, club: { ...club, ...options.clubBadge }, clubs: options.leagueViews ? [club, {
            ...club, id: id(902), name: "Atlético QA", shortName: "ATQ", league: "Ascenso", presidentNickname: "José QA",
          }] : [{ ...club, ...options.clubBadge }], leagues: [], rules: options.ruleSummary ? withSummary : options.onboarding ? { ...rules, gkMin: 1, defMin: 1, midMin: 1, fwdMin: 1, maxU21: 11 } : rules,
          president: { id: id(22), nickname: profile.nickname, clubId: club.id, isAdmin: !!role },
          stats: computeSquadStats(currentSquad as never), squad: currentSquad, budget: { initial: rules.budget, committed: 0, available: rules.budget },
          market, competition, draft: options.draftStatus ? { ...draft, status: options.draftStatus } : null, actions: [], activity: [], availability: {},
          isAdmin: !!role, adminRole: role, nextEvent: options.homeCalendar ? {
            matchday: 2, kickoffAt: Date.UTC(2027, 0, 9, 21), lockAt: Date.UTC(2027, 0, 9, 20),
            locked: false, rivalName: "Rival de Primera QA", rivalShortName: "RP", rivalColors: ["#0b1a30", "#ffffff"],
          } : null,
        });
      case "team_squad": return json({
        clubId: club.id, clubName: club.name, squad, formation: code,
        stats: computeSquadStats(squad as never), xi: [], xiOvr: 0,
      });
      case "admin_team_formations":
        if ((role !== "principal" && !options.teamAccess) || data.p_club_id !== club.id) return json({ message: "Sin acceso" }, 403);
        return json([
          { id: competitionId, name: "Primera", ruleId: "primera", lineup: autoLineup(squad as never, code), bench: [] },
          { id: id(32), name: "Champions", ruleId: "champions", lineup: null, bench: [] },
        ]);
      case "formation_competitions": return json([
        { id: competitionId, name: "Primera", ruleId: null, lineup: saved ? autoLineup(squad as never, code) : null, bench: [] },
        ...(options.homeCalendar || options.squadChampions ? [{
          id: id(32), name: "Champions", ruleId: "champions",
          lineup: options.squadChampions ? autoLineup(squad as never, code) : null,
          bench: options.squadChampions ? [substitute.playerId] : [],
        }] : []),
      ]);
      case "draft_check": return json({ archive: options.archivedDraft ? { agreements: 12, entries: Array.from({ length: 37 }, (_, i) => ({ id: id(800 + i), playerName: "Histórico QA " + (i+1), clubName: "Club QA", source: i < 21 ? "Alta administrativa" : "Acuerdo reservado", pickedAt: Date.now() })) } : null, summary: { ...draft, status: "cerrado" }, turnOrder: [null, { presidentId: id(900), nickname: "Presidente de Club Atlético de Madrid", clubName: null, clubShortName: null, clubColors: [null, null], picks: 0, budget: 0 }], picks: options.emptyDraft || options.archivedDraft ? [] : [null, ...Array.from({ length: 26 }, (_, index) => ({
        id: id(500 + index), pickNumber: index + 1, playerName: "Alta QA " + (index + 1), clubName: "Club QA", nickname: "Presidente QA",
        group: "FWD", position: "DC", round: 1, price: 1000000, pickedAt: new Date().toISOString(),
      }))] });
      case "draft_replacement_entries":
      case "prelist_offer_players": return json([]);
      case "competition_tactics": return json({
        code: data.p_competition === id(32) ? "CHAMPIONS-QA" : "PRIMERA-QA",
        instructions: "", previous: null,
      });
      case "squad_tactics": return json({ code: "", instructions: "" });
      case "competition_archive": return json(options.leagueViews ? [{
        id: competitionId, name: "Primera QA", season: "2026", slug: "primera", format: "league",
        verifiedMatches: 2, latestRound: 2, videoCount: 0, standings: [],
        matches: [1, 2].map(round => ({
          id: id(910 + round), home: round === 1 ? "Atlético QA" : "Club QA",
          away: round === 1 ? "Club QA" : "Atlético QA", round, homeGoals: 1, awayGoals: 0,
          verified: true, videoId: null, homePenalties: null, goals: null, assists: null, yellowCards: null, redCards: null, evidenceSecond: null,
        })),
        players: [{ name: "Luis QA", team: "Club QA", goals: 4 }, { name: "Ángel QA", team: "Atlético QA", goals: 2 }],
      }] : []);
      case "market_search": return json({ players: [], total: 0, nationalities: [] });
      case "market_board": {
        const outbound = !!options.sentOffer;
        const adminDeal = options.adminReservation && !reversed;
        const pending = options.incomingOffer || outbound || adminDeal;
        const sale = {
          id: deal.id, player: id(200), name: deal.requested[0].name,
          seller: outbound ? offer.bidderClubName : club.name,
          buyer: outbound ? club.name : offer.bidderClubName,
          buyerId: outbound ? club.id : id(21), sellerId: outbound ? id(21) : club.id,
          cash: offer.cash, exchange: adminDeal ? deal.offered[0].name : null,
          status: reserved || adminDeal ? "reservada" : "enviada"
        };
        return json({
          phase: options.draftStatus ?? (options.closedMarket ? "cerrado" : "borrador"),
          club: club.id, cycle: 0, admin:role==="principal", directory: [],
          balance:100000000, available:outbound ? 100000000-offer.cash : 100000000,
          bids:[], sales:pending?[sale]:[]
        });
      }
      case "cycle_preview":return json({sales:[],departures:[]});
      case "admin_operation":
        if(role!=="principal" || !options.adminReservation || reversed || data.p_action!=="cancelar" ||
          (data.p_data as {id?:string})?.id!==deal.id || !data.p_reason) return json({message:"Corrección inválida"},400);
        reversed=true;
        return json({id:deal.id,status:"cancelada"});
      case "market_overview": return json({
        received: options.incomingOffer && !reserved ? [{ ...offer, status: "enviada", canRespond: true }] : [],
        sent: options.sentOffer ? [{ ...offer, status: "enviada", side: "enviada", bidderIsMe: true, canRespond: false }] : [], reserved: reserved ? [{ ...offer, status: "reservada", canRespond: false }] : [], history: [],
      });
      case "respond_offer":
        if (!options.incomingOffer || data.p_offer_id !== offer.id || data.p_action !== "aceptar") {
          return json({ message: "Operación inesperada" }, 400);
        }
        reserved = true;
        return json(null);
      case "remove_president":
        if (!options.succession || data.p_president_id !== id(71) || data.p_successor_id !== id(72)) {
          return json({ message: "Operación inesperada" }, 400);
        }
        succeeded = true;
        return json(null);
      case "admin_exclude_universe_club":
        if (!options.universeClubs || data.p_club !== club.id) {
          return json({ message: "Operación inesperada" }, 400);
        }
        clubInUniverse = false;
        return json(null);
      case "admin_universe_pool":
        return json(clubInUniverse ? [] : [club]);
      case "admin_roster_state":
        return json({ clubs: [club], players: [], free: [] });
      case "admin_competition_enrollment":
        return json({ competitions: [{ id: competitionId, name: "Primera" }], clubs: [{ ...club, competitions: [] }] });
      case "admin_reverse_reserved_offer":
        if (data.p_offer_id !== deal.id || reversed || role !== "principal") return json({ message: "Reserva no válida" }, 400);
        reversed = true;
        return json(deal.id);
      case "draft_reserved_players": return json(options.adminReservation && !reversed ? [
        { offerId: deal.id, playerId: id(200), name: deal.requested[0].name, destination: "Club rival QA", exchange: true },
        { offerId: deal.id, playerId: id(201), name: "Jugador B QA", destination: club.name, exchange: true },
      ] : []);
      case "admin_overview":
        if (!role) return json({ message: "Sin acceso" }, 403);
        return json({
          tournament: options.draftStatus ? { ...tournament, status: "draft_abierto", statusLabel: "Draft abierto" } : tournament, rules, clubs: clubInUniverse ? [club] : [],
          presidents: options.succession
            ? succeeded
              ? [{ ...successionPresidents[1], clubId: club.id, clubName: club.name }]
              : successionPresidents
            : [],
          admins: [{ id: id(50), userId: user.id, role,
            permissions: role === "coAdmin" ? ["calendario", ...(options.draftAccess ? ["draft"] : []), ...(options.teamAccess ? ["equipos"] : [])] : [] }],
          market: { open: true, reserved: options.adminReservation && !reversed ? [deal] : [] }, draft: options.draftStatus ? { ...draft, status: options.draftStatus } : draft, competition,
          activity: [{ id: id(54), action: "oferta.ejecutada", entity: "offers", actorName: profile.nickname,
            detail: `Acuerdo ${id(55)} por 52580000 €.`, createdAt: Date.UTC(2026, 0, 1) }],
        });
      case "admin_competition_report_options":
        return json([{ id: competitionId, name: "Primera", teams: [{ id: club.id, name: club.name }, { id: id(21), name: "Rival QA" }] }]);
      case "admin_save_competition_report": return json({ id: id(90), version: 1 });
      case "chat_moderation_queue": return json([]);
      case "chat_history": return json({ messages: [], hasMore: false, offer: null });
      case "chat_inbox": return json(options.chatDirectory ? {
        presidentId: id(22), unread: 2, contacts: [{ id: id(700), club: "Atlético QA", name: "José QA" }],
        threads: [
          { id: id(701), kind: "direct", targetId: id(700), title: "José QA", unread: 2, preview: "Prueba" },
          { id: id(702), kind: "offer", targetId: id(703), title: "Oferta QA", unread: 0, preview: "Negociación" },
        ],
      } : { presidentId: id(22), contacts: [], threads: [], unread: 0 });
      default: return json(null);
    }
  });
  return { calls };
}
