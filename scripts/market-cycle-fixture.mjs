import { readFileSync } from "node:fs";

export const id = (n) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export async function prepareCycleFixture(db) {
  await db.exec(
    "create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid$$;create role authenticated;create role anon;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;",
  );
  for (const file of [
    "schema",
    "rpc",
    "sheet-sync",
    "views",
    "rules-configuration",
    "club-budgets",
    "rule-edit-session",
    "draft-prelists",
    "draft-outgoing",
    "draft-bids",
    "market-availability",
    "market-draft-availability",
    "market-sold",
    "transfer-modes",
    "chat",
    "competitions-archive",
  ]) {
    let source = readFileSync(`supabase/${file}.sql`, "utf8");
    // Rehearse updating the installed pre-feature JSON functions.
    if (file === "views")
      source = source
        .replace(
          "'availability', case when sp.availability='vendido' then 'intransferible' else sp.availability end, 'saleStatus',case when sp.availability='vendido' then 'vendido' else null end,",
          "'availability', sp.availability,",
        )
        .replace(
          "'availability', case when pool.availability='vendido' then 'intransferible' else coalesce(pool.availability,'libre') end, 'saleStatus',case when pool.availability='vendido' then 'vendido' else null end,",
          "'availability', coalesce(pool.availability, 'libre'),",
        )
        .replace(
          "sp.squad_id = v_squad.id and sp.availability in ('intransferible','vendido')",
          "sp.squad_id = v_squad.id and sp.availability = 'intransferible'",
        )
        .replace(
          /\s*'soldToClubId', sp\.sold_to_club_id, 'soldToClubName', \(select name from public\.clubs where id=sp\.sold_to_club_id\),/g,
          "",
        )
        .replace(
          /\s*union all select 'vendido', count\(\*\) from public\.squad_players sp where sp\.squad_id = v_squad\.id and sp\.availability = 'vendido'/g,
          "",
        )
        .replace(
          " sp.sold_to_club_id, (select name from public.clubs where id=sp.sold_to_club_id) as sold_to_club_name,",
          "",
        )
        .replace(
          / 'soldToClubId',pool\.sold_to_club_id,'soldToClubName',pool\.sold_to_club_name,/g,
          "",
        )
        .replace(
          "or sp.availability in ('transferible','vendido')",
          "or sp.availability = 'transferible'",
        )
        .replace(
          /when pool\.availability = 'vendido' then 'Vendido a '\|\|coalesce\(pool\.sold_to_club_name,'otro equipo'\)\s*/g,
          "",
        );
    if (file === "rpc")
      source = source.replace(
        /when sp\.availability = 'vendido' then \(select name from public\.players where id = sp\.player_id\) \|\| ' está marcado como vendido\.'\s*/g,
        "",
      );
    await db.exec(source);
  }
  await db.exec(
    `insert into auth.users(id,email)values('${id(1)}','one@example.invalid'),('${id(2)}','two@example.invalid');insert into public.tournaments(id,code,name,season)values('${id(10)}','TACT','Tactics','2026'),('${id(11)}','OTHER','Other','2026');insert into public.tournament_rules(tournament_id)values('${id(10)}');update public.profiles set active_tournament_id='${id(10)}';insert into public.clubs(id,tournament_id,name,short_name,league,country)values('${id(20)}','${id(10)}','One','ONE','L','España'),('${id(21)}','${id(10)}','Two','TWO','L','España');insert into public.presidents(id,tournament_id,user_id,club_id,nickname,display_name,budget)values('${id(30)}','${id(10)}','${id(1)}','${id(20)}','One','One',0),('${id(31)}','${id(10)}','${id(2)}','${id(21)}','Two','Two',0);insert into public.squads(id,tournament_id,club_id,president_id,formation,lineup)values('${id(40)}','${id(10)}','${id(20)}','${id(30)}','4-2-3-1','[]'),('${id(41)}','${id(10)}','${id(21)}','${id(31)}','4-3-3','[]');`,
  );

  await db.exec(
    `insert into public.players(id,name,position,"group",ovr,age,value,nationality)values('${id(50)}','Player One','MC','MID',80,25,1000,'España'),('${id(51)}','Player Two','DC','FWD',81,26,2000,'España');insert into public.squad_players(id,tournament_id,club_id,squad_id,player_id,president_id,value_at_join)values('${id(60)}','${id(10)}','${id(20)}','${id(40)}','${id(50)}','${id(30)}',1000),('${id(61)}','${id(10)}','${id(21)}','${id(41)}','${id(51)}','${id(31)}',2000);`,
  );
  await db.exec(
    `insert into public.league_members(tournament_id,user_id,role)values('${id(10)}','${id(1)}','presidente'),('${id(10)}','${id(2)}','presidente');`,
  );

  await db.exec(
    `insert into public.offers(id,tournament_id,type,bidder_president_id,bidder_club_id,seller_president_id,seller_club_id,requested_player_ids,cash,status)values('${id(70)}','${id(10)}','cash','${id(31)}','${id(21)}','${id(30)}','${id(20)}',array['${id(50)}']::uuid[],100,'negociacion'),('${id(71)}','${id(10)}','cash','${id(31)}','${id(21)}','${id(30)}','${id(20)}',array['${id(50)}']::uuid[],200,'cancelada'),('${id(72)}','${id(11)}','cash','${id(31)}','${id(21)}','${id(30)}','${id(20)}',array['${id(50)}']::uuid[],200,'negociacion');`,
  );

  const migration = readFileSync("supabase/transfer-modes.sql", "utf8");
  await db.exec(migration);
  await db.exec(migration);
  await db.exec(`delete from public.offers; update public.tournaments set market_open=true where id='${id(10)}';update public.presidents set budget=100000;
   insert into auth.users(id,email)values('${id(3)}','three@example.invalid');update public.profiles set active_tournament_id='${id(10)}' where id='${id(3)}';
   insert into public.league_members(tournament_id,user_id,role)values('${id(10)}','${id(3)}','presidente');
   insert into public.clubs(id,tournament_id,name,short_name,league,country)values('${id(22)}','${id(10)}','Three','THR','L','España');
   insert into public.presidents(id,tournament_id,user_id,club_id,nickname,display_name,budget)values('${id(32)}','${id(10)}','${id(3)}','${id(22)}','Three','Three',100000);
   insert into public.squads(id,tournament_id,club_id,president_id)values('${id(42)}','${id(10)}','${id(22)}','${id(32)}');
   insert into public.players(id,name,position,"group",ovr,age,value,nationality)values('${id(52)}','Free Player','MC','MID',80,25,3456,'España'),('${id(53)}','Third Player','DC','FWD',80,25,2500,'España');
   insert into public.squad_players(tournament_id,club_id,squad_id,player_id,president_id)values('${id(10)}','${id(22)}','${id(42)}','${id(53)}','${id(32)}');`);

  const migrationSql = readFileSync(
    "supabase/migrations/20270102120000_market_draft_cycles.sql",
    "utf8",
  );

  await db.exec("create schema if not exists app");
  await db.exec(
    readFileSync("supabase/admin-role-assignment.sql", "utf8").split(
      "do $$",
    )[0],
  );
  await db.exec(`alter table public.players add column if not exists sofifa_id bigint,add column if not exists catalog_active boolean default true;
  create table if not exists app.competition_lineups(club_id uuid,competition_id text,slots jsonb);
  insert into public.tournament_admins(tournament_id,user_id,role) values('${id(10)}','${id(3)}','principal') on conflict do nothing;
  update public.presidents set budget=10000;
  insert into public.drafts(tournament_id,"order",pick_seconds) values('${id(10)}',array['${id(30)}'::uuid,'${id(31)}'],60) on conflict do nothing;`);
  await db.exec(
    "create function app.free_agent_count(uuid) returns bigint language sql as $$select count(*) from players p where not exists(select from squad_players where tournament_id=$1 and player_id=p.id)$$",
  );
  // Estructura instalada tras habilitar clubes sin presidente.
  await db.exec(
    "alter table public.squads alter column president_id drop not null;alter table public.squad_players alter column president_id drop not null",
  );
  await db.exec(
    "create table app.draft_deferred_turns(\n draft_id uuid references public.drafts(id) on delete cascade,\n cycle_id uuid not null,\n round integer not null,\n turn_index integer not null,\n president_id uuid not null references public.presidents(id),\n primary key(draft_id,cycle_id,round,turn_index)\n);\ncreate or replace function app.is_draft_bot_slot(tid uuid,slot_id uuid)\nreturns boolean language sql stable set search_path='' as $$\n select exists(select from public.clubs c where c.tournament_id=tid and c.id=slot_id)\n and not exists(select from public.presidents p where p.tournament_id=tid and p.id=slot_id);\n$$;",
  );
  await db.exec(
    readFileSync("supabase/draft-prelist-turns.sql", "utf8").split(
      "create table app.draft_deferred_turns",
    )[0],
  );
  await db.exec(migrationSql);
  await db.exec("commit");
}
