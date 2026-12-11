import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = (file) => readFileSync(`supabase/${file}.sql`, "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const login = async (user) => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: id(user) }),
  ]);
  await db.exec("set role authenticated");
};

try {
  await db.exec(`
    create schema auth;
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$
      select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid
    $$;
    create role authenticated;
    create role anon;
    grant usage on schema auth to authenticated,anon;
  `);
  for (const file of [
    "schema",
    "rpc",
    "sheet-sync",
    "views",
    "rules-configuration",
    "competitions-archive",
    "draft-prelists",
    "draft-outgoing",
    "competition-lineups",
  ])
    await db.exec(sql(file));
  await db.exec(
    sql("admin-role-assignment").slice(
      0,
      sql("admin-role-assignment").indexOf(
        "create function public.grant_admin_by_email",
      ),
    ),
  );
  await db.exec(
    "alter table app.competition_lineups add column bench uuid[] not null default '{}'",
  );
  await db.exec(
    "alter table public.squads alter column president_id drop not null",
  );
  await db.exec(
    "alter table public.clubs add column in_universe boolean not null default true",
  );
  await db.exec(
    "alter table public.squad_players alter column president_id drop not null",
  );
  await db.exec(
    "alter table app.competition_teams add column current_participant boolean not null default true",
  );
  await db.exec(sql("universe-club-management"));
  await db.exec(sql("migrations/20261210200000_presidency_exit_options"));
  await db.exec(sql("migrations/20261211140000_remove_club_from_universe"));
  await db.exec(`
    insert into auth.users(id,email)
    select ('00000000-0000-4000-8000-'|| lpad(i::text,12,'0'))::uuid, i::text||'@example.invalid'
    from generate_series(1,3) i;
    insert into public.tournaments(id,code,name,season) values('${id(10)}','TEST','Liga','2026');
    insert into public.tournament_rules(tournament_id) values('${id(10)}');
    insert into public.league_members(tournament_id,user_id,role)
    select '${id(10)}',id,'presidente' from auth.users;
    update public.profiles set active_tournament_id='${id(10)}';
    insert into public.tournament_admins(tournament_id,user_id,role,permissions)
    values ('${id(10)}','${id(1)}','coAdmin',array['presidentes']);
    insert into public.clubs(id,tournament_id,name,short_name,league,country)
    values ('${id(20)}','${id(10)}','Club','CLU','Liga','España');
    insert into public.presidents(id,tournament_id,user_id,nickname,display_name,club_id,budget)
    values ('${id(30)}','${id(10)}','${id(2)}','Uno','Uno','${id(20)}',100),
           ('${id(31)}','${id(10)}','${id(3)}','Dos','Dos',null,0);
    insert into public.squads(id,tournament_id,club_id,president_id,lineup)
    values ('${id(40)}','${id(10)}','${id(20)}','${id(30)}','[{"slotId":"MC","playerId":"${id(50)}"}]');
    insert into public.players(id,name,position,"group",ovr,age,value,nationality)
    values ('${id(50)}','Jugador','MC','MID',75,22,100,'España');
    insert into public.squad_players(tournament_id,club_id,squad_id,player_id,president_id,value_at_join)
    values ('${id(10)}','${id(20)}','${id(40)}','${id(50)}','${id(30)}',100);
    insert into app.competition_lineups(club_id,competition_id,formation,slots,bench)
    values ('${id(20)}','champions','4-3-3','[]',array['${id(50)}'::uuid]);
  `);
  const remove = (outgoing, successor) =>
    db.query("select public.remove_president($1,$2)", [
      id(outgoing),
      successor ? id(successor) : null,
    ]);
  await login(2);
  await assert.rejects(remove(30, 31), /permiso Presidentes/);
  await login(1);
  await assert.rejects(remove(30, 30), /sin club/);
  await remove(30, 31);
  await db.exec("reset role");
  const replacement = (
    await db.query(`
    select p.club_id,p.budget,s.president_id,sp.player_id,
      (select count(*)::int from public.league_members where user_id='${id(2)}') outgoing_membership,
      (select cardinality(bench) from app.competition_lineups) bench
    from public.presidents p join public.squads s on s.club_id=p.club_id
    join public.squad_players sp on sp.squad_id=s.id where p.id='${id(31)}'
  `)
  ).rows[0];
  assert.deepEqual(replacement, {
    club_id: id(20),
    budget: "100",
    president_id: id(31),
    player_id: id(50),
    outgoing_membership: 0,
    bench: 1,
  });
  await login(1);
  await assert.rejects(remove(30, null), /ya no pertenece/);
  await remove(31, null);
  await db.exec("reset role");
  const release = (
    await db.query(`
    select president_id,lineup,
      (select count(*)::int from public.squad_players) squad_players,
      (select count(*)::int from public.players) player_catalog,
      (select count(*)::int from app.competition_lineups) formations,
      (select count(*)::int from public.presidents) historical_presidents
    from public.squads where id='${id(40)}'
  `)
  ).rows[0];
  assert.deepEqual(release, {
    president_id: null,
    lineup: [],
    squad_players: 0,
    player_catalog: 1,
    formations: 0,
    historical_presidents: 2,
  });
  const exclude = () =>
    db.query("select public.admin_exclude_universe_club($1)", [id(20)]);
  await login(1);
  await assert.rejects(exclude(), /permiso/);
  await db.exec("reset role");
  await db.exec(`
    update public.tournament_admins set permissions = array['presidentes','configuracion'];
    update public.presidents set club_id = '${id(20)}' where id = '${id(31)}';
  `);
  await login(1);
  await assert.rejects(exclude(), /aún tiene presidente/);
  await db.exec("reset role");
  await db.exec(`
    update public.presidents set club_id = null where id = '${id(31)}';
    insert into public.squad_players(tournament_id,club_id,squad_id,player_id,value_at_join)
    values ('${id(10)}','${id(20)}','${id(40)}','${id(50)}',100);
  `);
  await login(1);
  await exclude();
  assert.deepEqual(
    (await db.query("select public.admin_universe_pool() as pool")).rows[0]
      .pool,
    [{ id: id(20), name: "Club" }],
  );
  await db.query("select public.admin_include_universe_club($1)", [id(20)]);
  assert.deepEqual(
    (await db.query("select public.admin_universe_pool() as pool")).rows[0]
      .pool,
    [],
  );
  await db.exec("reset role");
  assert.equal(
    (await db.query("select player_id from public.squad_players")).rows[0]
      .player_id,
    id(50),
  );
  console.log(
    "PASS presidency exit: permission, handover, roster release, history and reversible club exclusion.",
  );
} finally {
  await db.close();
}
