import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const login = async (n, role = "authenticated") => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify(n ? { sub: id(n) } : {}),
  ]);
  await db.exec("set role " + role);
};
try {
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
    "transfer-modes","chat","competitions-archive",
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

  const migrationSql=readFileSync('supabase/migrations/20270102120000_market_draft_cycles.sql','utf8');

  await db.exec("create schema if not exists app");
  await db.exec(readFileSync("supabase/admin-role-assignment.sql","utf8").split("do $$")[0]);
  await db.exec(`alter table public.players add column if not exists sofifa_id bigint,add column if not exists catalog_active boolean default true;
  create table if not exists app.competition_lineups(club_id uuid,competition_id text,slots jsonb);
  insert into public.tournament_admins(tournament_id,user_id,role) values('${id(10)}','${id(3)}','principal') on conflict do nothing;
  update public.presidents set budget=10000;
  insert into public.drafts(tournament_id,"order",pick_seconds) values('${id(10)}',array['${id(30)}'::uuid,'${id(31)}'],60) on conflict do nothing;`);
  await db.exec("create function app.free_agent_count(uuid) returns bigint language sql as $$select count(*) from players p where not exists(select from squad_players where tournament_id=$1 and player_id=p.id)$$");
  // Estructura instalada tras habilitar clubes sin presidente.
  await db.exec("alter table public.squads alter column president_id drop not null;alter table public.squad_players alter column president_id drop not null");
  await db.exec("create table app.draft_deferred_turns(\n draft_id uuid references public.drafts(id) on delete cascade,\n cycle_id uuid not null,\n round integer not null,\n turn_index integer not null,\n president_id uuid not null references public.presidents(id),\n primary key(draft_id,cycle_id,round,turn_index)\n);\ncreate or replace function app.is_draft_bot_slot(tid uuid,slot_id uuid)\nreturns boolean language sql stable set search_path='' as $$\n select exists(select from public.clubs c where c.tournament_id=tid and c.id=slot_id)\n and not exists(select from public.presidents p where p.tournament_id=tid and p.id=slot_id);\n$$;");
  await db.exec(migrationSql);
  await db.exec("commit");
  const value = async (sql,args=[]) => Object.values((await db.query(sql,args)).rows[0])[0];
  const action = (offer,choice) => value('select public.respond_offer($1,$2)',[offer,choice]);
  const control = (op,cycle=0) => value("select public.cycle_control($1,'Control de prueba','{}',jsonb_build_object('cycle',$2::int))",[op,cycle]);
  const bid = (amount=4000) => value("select public.create_offer('cash',array[$1::uuid],'{}', $2,null)",[id(51),amount]);
  const board = () => value("select public.market_board()");
  const owner = async () => {await db.exec("reset role");return value("select club_id from squad_players where player_id=$1",[id(51)]);};
  const balances = async () => {await db.exec("reset role");return (await db.query("select budget::int as n from presidents order by id")).rows.map(x=>x.n)};
  const start = async () => {await db.exec('begin')};
  const rollback = async () => {await db.exec('rollback')};
  const denied = async fn => {
    await db.exec("savepoint attempt");
    await assert.rejects(fn);
    await db.exec("rollback to attempt");
  };
  await start();
  await login(1);
  const ref=await bid();
  assert.equal((await board()).available,6000);
  await denied(()=>action(ref,'vender'));
  await login(2);
  await action(ref,'aceptar');
  await action(ref,'aceptar');
  assert.deepEqual(await balances(),[10000,10000,10000]);
  assert.equal(await value('select count(*)::int from app.transfer_notifications where offer_id=$1 and message like $2',[ref,'Reserva activa%']),3);
  await login(3);
  assert.equal((await board()).bids[0].best,4000);
  await denied(()=>bid(4000));
  await denied(()=>bid(3999));
  const rival=await bid(5000);
  await denied(()=>action(ref,'vender'));
  await login(2);
  await action(rival,'aceptar');
  await action(rival,'liberar');
  await action(ref,'aceptar');
  await action(ref,'vender');
  await action(ref,'vender');
  assert.deepEqual(await balances(),[6000,14000,10000]);
  assert.equal(await owner(),id(21));
  await login(3);
  assert.equal((await board()).available,10000);
  await denied(()=>bid(6000));
  await control('abrir');
  await denied(()=>control('abrir'));
  assert.equal(await owner(),id(21));
  await login(3);
  await control('pausar');
  await control('reanudar');
  assert.equal(await owner(),id(21));
  await login(3);
  await control('cerrar');
  await denied(()=>control('cerrar'));
  assert.equal(await owner(),id(20));
  assert.deepEqual(await balances(),[6000,14000,10000]);
  await login(3);
  await control('reabrir');
  await control('cerrar');
  await control('negociar');
  assert.deepEqual(await balances(),[6000,14000,10000]);
  await rollback();
  async function scenario(test){
    await start();
    try{await login(1);await test()}finally{await rollback()}
  }
  for(const choice of ["cancelar","rechazar"]){
    await scenario(async()=>{
     for(let i=0;i<7;i++){
       await login(1);
       const offer=await bid();
       if(choice==="rechazar")await login(2);
       await action(offer,choice);
     }
     await login(1);
     assert.equal((await board()).available,10000);
     assert.deepEqual(await balances(),[10000,10000,10000]);
     assert.equal(await owner(),id(21));
    });
  }
  const correct=(ref,choice,details={})=>value("select public.admin_operation($1,'Corregir compraventa',$2)",[choice,{id:ref,...details}]);
  for(const amount of [0,4000]){
   await scenario(async()=>{
    const offer=await value("select public.create_offer('trade',array[$1::uuid],array[$2::uuid],$3,null)",[id(51),id(50),amount]);
    await login(2);
    await action(offer,"aceptar");
    await login(3);
    await control("abrir");
    assert.deepEqual(await balances(),[10000-amount,10000+amount,10000]);
    assert.equal(await owner(),id(21));
    await login(3);
    await control("cerrar");
    assert.equal(await owner(),id(20));
    assert.equal(await value("select club_id from squad_players where player_id=$1",[id(50)]),id(21));
    await login(3);
    await correct(offer,"revertir");
    assert.equal(await owner(),id(21));
    assert.deepEqual(await balances(),[10000,10000,10000]);
   });
  }
  await scenario(async()=>{
    const offer=await bid();
    await login(2);
    await action(offer,'aceptar');
    await denied(()=>action(offer,'cancelar'));
    await login(1);
    await denied(()=>action(offer,'cancelar'));
    await denied(()=>correct(offer,'vender'));
    await denied(()=>control('abrir'));
    assert.equal(await bid(4500),offer);
    assert.equal((await board()).available,5500);
    await login(3);
    await control('abrir');
    assert.equal(await owner(),id(21));
    await login(3);
    await correct(offer,"revertir");
    assert.deepEqual(await balances(),[10000,10000,10000]);
    assert.equal(await owner(),id(21));
  });
  await scenario(async()=>{
    await login(3);
    await control("abrir");
    await login(1);
    const ref=await bid();
    await login(2);
    await action(ref,"aceptar");
    await login(3);
    await control("pausar");
    await control("reanudar");
    await control("cerrar");
    assert.equal(await owner(),id(21));
    assert.equal(await value("select status from offers where id=$1",[ref]),"expirada");
    assert.deepEqual(await balances(),[10000,10000,10000]);
    await login(1);await denied(()=>bid());
  });
  await scenario(async()=>{
    const ref=await bid();
    await login(2);await action(ref,"aceptar");
    await db.exec("reset role");
    await db.exec("create function app.fail_credit()returns trigger language plpgsql as $$begin if new.budget>10000 then raise exception 'Fallo simulado';end if;return new;end $$; create trigger fail_credit before update on public.presidents for each row execute function app.fail_credit()");
    await login(2);
    await denied(()=>action(ref,"vender"));
    assert.deepEqual(await balances(),[10000,10000,10000]);
    await login(3);
    assert.equal((await control('abrir')).failed,1);
    assert.equal(await owner(),id(21));
    assert.equal(await value("select status from offers where id=$1",[ref]),"reservada");
  });
  await scenario(async()=>{
    await login(0,"anon");await denied(()=>board());await denied(()=>bid());await denied(()=>control("cerrar"));
    await login(1);
    assert.deepEqual(await value("select public.competition_archive($1)",[id(10)]),[]);
    await denied(()=>value("select public.set_results_visible(true)"));
    await login(3);assert.equal(await value("select public.set_results_visible(true)"),true);
    await login(1);assert.equal(await value("select app.show_results($1)",[id(10)]),true);
  });
  // Estados del reloj y función de gasto en el momento del turno.
  for (const stage of ["borrador","en_curso","pausado","cerrado"]) {
    await scenario(async()=>{
      await db.exec("reset role");
      await db.query("update public.drafts set status=$1,current_deadline=case when $1='en_curso' then now()+interval '1 minute' end where tournament_id=$2",[stage,id(10)]);
      await login(1);
      if(stage==="cerrado")await denied(()=>bid());
      else {
        const offer=await bid();
        await login(2);await action(offer,"aceptar");
        await login(1);
        assert.equal((await board()).available,6000);
        await denied(()=>action(offer,"vender"));
        await denied(()=>control("cerrar"));
        await denied(()=>value("select public.create_offer('cash',array[$1::uuid],'{}',1000,null)",[id(52)]));
      }
      await login(2);
      await denied(()=>value("select public.draft_pick($1)",[id(52)]));
      await login(1);
      if(stage!=="en_curso")await denied(()=>value("select public.draft_pick($1)",[id(52)]));
      else{
        await db.exec("reset role");
        await db.query("update players set value=8000 where id=$1",[id(52)]);
        await login(1);
        await denied(()=>value("select public.draft_pick($1)",[id(52)]));
        assert.deepEqual(await balances(),[10000,10000,10000]);
      }
    });
  }
  await scenario(async()=>{
    await login(1);
    await denied(()=>value("select public.competition_archive($1)",[id(11)]));
    await denied(()=>value("select public.cycle_preview()"));
    await denied(()=>value("select app.post_cash($1,$2,$3,10,'ajuste')",[id(10),id(21),id(72)]));
    await denied(()=>value("select public.admin_pick_control($1,$2,'Corrección',$3,false)",[id(52),id(20),id(90)]));
    await denied(()=>value("select public.grant_budget_once($1,100,'Asignación',$2)",[id(30),id(98)]));
    await login(3);
    await denied(()=>value("select public.grant_budget_once($1,100,'Asignación',$2)",[id(70),id(98)]));
    const once=()=>value("select public.grant_budget_once($1,100,'Asignación',$2)",[id(30),id(98)]);
    assert.deepEqual(await once(),await once());
    assert.deepEqual(await balances(),[10100,10000,10000]);
  });
  await scenario(async()=>{
    const ref=await bid();
    await login(2);
    await action(ref,"aceptar");
    await db.exec("reset role");
    await db.query("update offers set legacy=true where id=$1",[ref]);
    await login(3);
    await control("abrir");
    assert.deepEqual(await balances(),[10000,10000,10000]);
    assert.equal(await owner(),id(21));
    await login(3);
    await correct(ref,"vender");
    assert.deepEqual(await balances(),[6000,14000,10000]);
    assert.equal(await owner(),id(21));
  });
  await scenario(async()=>{
    const ref=await bid();
    await login(2);await action(ref,'aceptar');
    await login(3);
    await value("select public.cycle_control('abrir','Esperar confirmación',array[$1::uuid],jsonb_build_object('cycle',0))",[ref]);
    assert.deepEqual(await balances(),[10000,10000,10000]);
    assert.equal(await owner(),id(21));
    await login(2);await action(ref,"vender");
    await login(3);await control("cerrar");
    assert.equal(await owner(),id(20));
  });
  for(const replaceNow of [true,false]){
    await scenario(async()=>{
      const sale=await bid();
      await login(2);
      await action(sale,'aceptar');
      await action(sale,'vender');
      await login(3);
      await control('abrir');
      await db.exec("reset role");
      await db.exec(`insert into auth.users(id,email) values('${id(4)}','replacement@example.invalid');
        update public.profiles set active_tournament_id='${id(10)}' where id='${id(4)}';
        insert into public.league_members(tournament_id,user_id,role) values('${id(10)}','${id(4)}','presidente');
        insert into public.presidents(id,tournament_id,user_id,nickname,display_name,budget) values('${id(33)}','${id(10)}','${id(4)}','Relevo','Relevo',0);
      `);
      await login(3);
      await value("select public.remove_president($1,$2)",[id(31),replaceNow?id(33):null]);
      assert.equal(await owner(),id(21));
      assert.equal(await value("select status from public.offers where id=$1",[sale]),"vendida");
      if(!replaceNow)assert.equal(await value("select budget::int from app.vacant_paid_clubs where club_id=$1",[id(21)]),14000);
      await login(3);
      await control("cerrar");
      assert.equal(await owner(),id(20));
      if(!replaceNow)await db.query("update public.presidents set club_id=$1 where id=$2",[id(21),id(33)]);
      assert.equal(await value("select budget::int from public.presidents where club_id=$1",[id(21)]),14000);
      assert.equal(await value("select count(*)::int from app.vacant_paid_clubs"),0);
      assert.equal(await value("select president_id from public.squad_players where player_id=$1",[id(51)]),id(30));
      assert.equal(await value("select count(*)::int from public.presidents where user_id=$1 and club_id is not null",[id(2)]),0);
    });
  }
  await scenario(async()=>{
    await login(3);
    await control('abrir');
    await db.exec('reset role');
    const clock=()=>value('select current_deadline from public.drafts where tournament_id=$1',[id(10)]);
    const stage=()=>value('select status from public.drafts where tournament_id=$1',[id(10)]);
    await db.query(`update public.drafts set total_rounds=1,"order"=array[$1::uuid,$2::uuid],current_deadline=clock_timestamp()-interval \'1 second\' where tournament_id=$3`,[id(30),id(31),id(10)]);
    for(const index of [0,1]){
      await login(1);
      assert.equal(await value("select public.draft_advance_expired()"),true);
      await db.exec("reset role");
      assert.equal(await stage(),"en_curso");
      if(index===0)await db.query("update public.drafts set current_deadline=now()-interval '1 second' where tournament_id=$1",[id(10)]);
    }
    assert.deepEqual(await value('select "order" from public.drafts where tournament_id=$1',[id(10)]),[id(30),id(31)]);
    await login(3);
    await value("select public.draft_skip_turn()");
    await value("select public.draft_skip_turn()");
    await db.exec("reset role");
    assert.equal(await stage(),"en_curso");
    assert.equal(await clock(),null);
    await login(3);
    assert.equal(await value("select public.draft_advance_expired()"),false);
    await denied(()=>value("select public.draft_skip_turn()"));
    await control("cerrar");
    await db.exec("reset role");
    assert.equal(await stage(),"cerrado");
  });
  await scenario(async()=>{
    await login(3);
    await control('abrir');
    await db.exec('reset role');
    await db.query(`update public.drafts set "order"=array[$1::uuid,$2::uuid],current_deadline=now()+interval '30 seconds' where tournament_id=$3`,[id(22),id(30),id(10)]);
    await login(2);
    const advance=()=>value("select public.draft_advance_expired()");
    assert.equal(await advance(),true,"El bot cede su turno.");
    assert.equal(await advance(),false,"El reloj activo del presidente se respeta.");
    await db.exec("reset role");
    assert.equal(await value("select current_index from public.drafts where tournament_id=$1",[id(10)]),1);
    assert.equal(await value("select count(*)::int from draft_picks where tournament_id=$1",[id(10)]),0);
    await login(3);
    await control('pausar');
    assert.equal(await advance(),false);
    await denied(()=>value("select public.draft_skip_turn()"));
    await control('reanudar');
    await db.exec('reset role');
    assert.equal(await value("select current_index from public.drafts where tournament_id=$1",[id(10)]),1);
    assert.equal(await value("select current_deadline>now() from public.drafts where tournament_id=$1",[id(10)]),true);
  });
  console.log("Mercado: venta diferida, pujas, permisos, privacidad y reversión correctas.");
} catch (error) {
  console.error(error.message, error.position, error.where, error.query?.slice(Number(error.position)-95,Number(error.position)+125))
  process.exitCode=1;
} finally {await db.close();}
