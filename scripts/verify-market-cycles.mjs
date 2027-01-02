import assert from "node:assert/strict";
import { id, prepareCycleFixture } from "./market-cycle-fixture.mjs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const login = async (n, role = "authenticated") => {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claims',$1,false)", [
    JSON.stringify(n ? { sub: id(n) } : {}),
  ]);
  await db.exec("set role " + role);
};
try {
  await prepareCycleFixture(db);
  const value = async (sql, args = []) =>
    Object.values((await db.query(sql, args)).rows[0])[0];
  const action = (offer, choice) =>
    value("select public.respond_offer($1,$2)", [offer, choice]);
  const control = (op, cycle = 0) =>
    value(
      "select public.cycle_control($1,'Control de prueba','{}',jsonb_build_object('cycle',$2::int))",
      [op, cycle],
    );
  const bid = (amount = 4000) =>
    value("select public.create_offer('cash',array[$1::uuid],'{}', $2,null)", [
      id(51),
      amount,
    ]);
  const board = () => value("select public.market_board()");
  const owner = async () => {
    await db.exec("reset role");
    return value("select club_id from squad_players where player_id=$1", [
      id(51),
    ]);
  };
  const balances = async () => {
    await db.exec("reset role");
    return (
      await db.query("select budget::int as n from presidents order by id")
    ).rows.map((x) => x.n);
  };
  const start = async () => {
    await db.exec("begin");
  };
  const rollback = async () => {
    await db.exec("rollback");
  };
  const denied = async (fn) => {
    await db.exec("savepoint attempt");
    await assert.rejects(fn, (error) => {
      assert.ok(
        [
          "P0001",
          "P0002",
          "42501",
          "23505",
          "23514",
          "23503",
          "22023",
          "55000",
          "40001",
          "28000",
          "25006",
          "P0003",
        ].includes(error.code),
        "La operación falló por un error inesperado " +
          error.code +
          " · " +
          error.message,
      );
      return true;
    });
    await db.exec("rollback to attempt");
  };
  await start();
  await login(1);
  const ref = await bid();
  assert.equal((await board()).available, 6000);
  await denied(() => action(ref, "vender"));
  await login(2);
  await action(ref, "aceptar");
  await action(ref, "aceptar");
  assert.deepEqual(await balances(), [10000, 10000, 10000]);
  assert.equal(
    await value(
      "select count(*)::int from app.transfer_notifications where offer_id=$1 and message like $2",
      [ref, "Reserva activa%"],
    ),
    3,
  );
  await login(3);
  assert.equal((await board()).bids[0].best, 4000);
  await denied(() => bid(4000));
  await denied(() => bid(3999));
  const rival = await bid(5000);
  await denied(() => action(ref, "vender"));
  await login(2);
  await action(rival, "aceptar");
  await action(rival, "liberar");
  await action(ref, "aceptar");
  await action(ref, "vender");
  await action(ref, "vender");
  assert.deepEqual(await balances(), [6000, 14000, 10000]);
  assert.equal(await owner(), id(21));
  await login(3);
  assert.equal((await board()).available, 10000);
  await denied(() => bid(6000));
  await control("abrir");
  await denied(() => control("abrir"));
  assert.equal(await owner(), id(21));
  await login(3);
  await control("pausar");
  await control("reanudar");
  assert.equal(await owner(), id(21));
  await login(3);
  await control("cerrar");
  await denied(() => control("cerrar"));
  assert.equal(await owner(), id(20));
  assert.deepEqual(await balances(), [6000, 14000, 10000]);
  await login(3);
  await control("reabrir");
  await control("cerrar");
  await control("negociar");
  assert.deepEqual(await balances(), [6000, 14000, 10000]);
  await rollback();
  async function scenario(test) {
    await start();
    try {
      await login(1);
      await test();
    } finally {
      await rollback();
    }
  }
  for (const choice of ["cancelar", "rechazar"]) {
    await scenario(async () => {
      for (let i = 0; i < 7; i++) {
        await login(1);
        const offer = await bid();
        if (choice === "rechazar") await login(2);
        await action(offer, choice);
      }
      await login(1);
      assert.equal((await board()).available, 10000);
      assert.deepEqual(await balances(), [10000, 10000, 10000]);
      assert.equal(await owner(), id(21));
    });
  }
  const correct = (ref, choice, details = {}) =>
    value("select public.admin_operation($1,'Corregir compraventa',$2)", [
      choice,
      { id: ref, ...details },
    ]);
  for (const amount of [0, 4000]) {
    await scenario(async () => {
      const offer = await value(
        "select public.create_offer('trade',array[$1::uuid],array[$2::uuid],$3,null)",
        [id(51), id(50), amount],
      );
      await login(2);
      await action(offer, "aceptar");
      await login(3);
      await control("abrir");
      assert.deepEqual(await balances(), [
        10000 - amount,
        10000 + amount,
        10000,
      ]);
      assert.equal(await owner(), id(21));
      await login(3);
      await control("cerrar");
      assert.equal(await owner(), id(20));
      assert.equal(
        await value("select club_id from squad_players where player_id=$1", [
          id(50),
        ]),
        id(21),
      );
      await login(3);
      await correct(offer, "revertir");
      assert.equal(await owner(), id(21));
      assert.deepEqual(await balances(), [10000, 10000, 10000]);
    });
  }
  await scenario(async () => {
    const offer = await bid();
    await login(2);
    await action(offer, "aceptar");
    await denied(() => action(offer, "cancelar"));
    await login(1);
    await denied(() => action(offer, "cancelar"));
    await denied(() => correct(offer, "vender"));
    await denied(() => control("abrir"));
    assert.equal(await bid(4500), offer);
    assert.equal((await board()).available, 5500);
    await login(3);
    await control("abrir");
    assert.equal(await owner(), id(21));
    await login(3);
    await correct(offer, "revertir");
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    assert.equal(await owner(), id(21));
  });
  await scenario(async () => {
    await login(3);
    await control("abrir");
    await login(1);
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await login(3);
    await control("pausar");
    await control("reanudar");
    await control("cerrar");
    assert.equal(await owner(), id(21));
    assert.equal(
      await value("select status from offers where id=$1", [ref]),
      "expirada",
    );
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    await login(1);
    await denied(() => bid());
  });
  await scenario(async () => {
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await db.exec("reset role");
    await db.exec(
      "create function app.fail_credit()returns trigger language plpgsql as $$begin if new.budget>10000 then raise exception 'Fallo simulado';end if;return new;end $$; create trigger fail_credit before update on public.presidents for each row execute function app.fail_credit()",
    );
    await login(2);
    await denied(() => action(ref, "vender"));
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    await login(3);
    assert.equal((await control("abrir")).failed, 1);
    assert.equal(await owner(), id(21));
    assert.equal(
      await value("select status from offers where id=$1", [ref]),
      "reservada",
    );
  });
  await scenario(async () => {
    await login(0, "anon");
    await denied(() => board());
    await denied(() => bid());
    await denied(() => control("cerrar"));
    await login(1);
    assert.deepEqual(
      await value("select public.competition_archive($1)", [id(10)]),
      [],
    );
    await denied(() => value("select public.set_results_visible(true)"));
    await login(3);
    assert.equal(await value("select public.set_results_visible(true)"), true);
    await login(1);
    assert.equal(await value("select app.show_results($1)", [id(10)]), true);
  });
  const stateOf = (ref) =>
    value("select status from public.offers where id=$1", [ref]);
  const reserveSale = async () => {
    await login(1);
    const sale = await bid();
    await login(2);
    await action(sale, "aceptar");
    return sale;
  };

  const draftPick = (n) => value("select public.draft_pick($1)", [id(n)]);
  // Escenarios 14, 21, 33 y 34. Probar las operaciones correctivas con datos válidos.
  await scenario(async () => {
    const sale = await reserveSale();
    await db.exec("reset role");
    await db.query(
      "update public.profiles set active_tournament_id=$1 where id=$2",
      [id(11), id(1)],
    );
    await db.query(
      "insert into public.league_members(tournament_id,user_id,role) values($1,$2,'presidente') on conflict do nothing",
      [id(11), id(1)],
    );
    for (const [person, role] of [
      [1, "authenticated"],
      [0, "anon"],
    ]) {
      await login(person, role);
      await denied(() => action(sale, "vender"));
      await denied(() => correct(sale, "vender"));
      await denied(() => correct(sale, "revertir"));
      await denied(() => control("abrir"));
      await denied(() => value("select public.set_results_visible(true)"));
    }
    await db.exec("reset role");
    assert.equal(await stateOf(sale), "reservada");
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
  });
  await scenario(async () => {
    const sale = await reserveSale();
    await login(1);
    assert.equal(await bid(4500), sale);
    assert.equal((await board()).available, 5500);
    await login(2);
    await action(sale, "vender");
    assert.deepEqual(await balances(), [5500, 14500, 10000]);
    await login(3);
    await control("abrir");
    await control("cerrar");
    await control("negociar");
    await db.exec("reset role");
    assert.equal(await stateOf(sale), "ejecutada");
    assert.equal(
      await value("select cycle from public.drafts where tournament_id=$1", [
        id(10),
      ]),
      1,
    );
    assert.equal(
      await value(
        "select count(*)::int from public.offers where id=$1 and cycle=0",
        [sale],
      ),
      1,
    );
  });
  await scenario(async () => {
    await db.exec("reset role");
    await db.query(
      "insert into app.draft_outgoing(president_id,player_id,tournament_id,previous_availability) values($1,$2,$3,'available')",
      [id(31), id(51), id(10)],
    );
    await login(3);
    await control("abrir");
    await control("cerrar");
    await control("reabrir");
    await control("cerrar");
    await control("negociar");
    assert.deepEqual(await balances(), [10000, 11500, 10000]);
    assert.equal(
      await value(
        "select count(*)::int from app.draft_release_receipts where player_id=$1",
        [id(51)],
      ),
      1,
    );
    assert.equal(
      await value(
        "select count(*)::int from squad_players where player_id=$1",
        [id(51)],
      ),
      0,
    );
  });
  await scenario(async () => {
    await db.exec("reset role");
    await db.query(
      "insert into app.draft_outgoing(president_id,player_id,tournament_id,previous_availability) values($1,$2,$3,'available')",
      [id(31), id(51), id(10)],
    );
    await login(3);
    await value(
      "select public.cycle_control('abrir','Conservar titular',array[$1::uuid],jsonb_build_object('cycle',0))",
      [id(51)],
    );
    assert.equal(await owner(), id(21));
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
  });
  await scenario(async () => {
    const ref = await reserveSale();
    await action(ref, "vender");
    await login(3);
    await denied(() =>
      correct(id(97), "directa", {
        buyer: id(22),
        seller: id(21),
        player: id(51),
        cash: 3000,
      }),
    );
    await denied(() =>
      correct(id(98), "libre", { buyer: id(22), player: id(51), cash: 2000 }),
    );
    await db.exec("reset role");
    await denied(() =>
      db.query("delete from squad_players where player_id=$1", [id(51)]),
    );
    assert.equal(await owner(), id(21));
    assert.deepEqual(await balances(), [6000, 14000, 10000]);
  });
  for (const phase of ["en_curso", "pausado"]) {
    await scenario(async () => {
      await login(3);
      await control("abrir");
      if (phase === "pausado") await control("pausar");
      await login(1);
      const sale = await bid();
      await login(2);
      await action(sale, "aceptar");
      await login(3);
      const other = await bid(6000);
      await login(2);
      await action(other, "aceptar");
      await action(other, "vender");
      assert.equal(await owner(), id(21));
      assert.deepEqual(await balances(), [10000, 16000, 4000]);
      assert.equal(await stateOf(sale), "expirada");
    });
  }
  for (const phase of ["borrador", "en_curso", "pausado", "cerrado"]) {
    await scenario(async () => {
      await db.exec("reset role");
      await db.query("update drafts set status=$1 where tournament_id=$2", [
        phase,
        id(10),
      ]);
      await login(1);
      const saveList = () =>
        value("select public.save_draft_prelist('[]','[]',0,true)");
      const free = () =>
        correct(id(86), "libre", { buyer: id(20), player: id(52), cash: 1000 });
      await denied(free);
      if (phase === "borrador") await saveList();
      else await denied(saveList);
      await login(3);
      await free();
      assert.deepEqual(await balances(), [9000, 10000, 10000]);
      await login(3);
      assert.equal((await board()).freeSignings[0].id, id(86));
      await correct(id(86), "revertir");
      await denied(() => correct(id(86), "revertir"));
      assert.deepEqual((await board()).freeSignings, []);
      assert.deepEqual(await balances(), [10000, 10000, 10000]);
    });
  }
  await scenario(async () => {
    const sale = await reserveSale();
    await action(sale, "vender");
    await db.exec("reset role");
    await db.query(
      "insert into tournament_rules(tournament_id,configuration) values($1,$2) on conflict (tournament_id) do update set configuration=excluded.configuration",
      [id(10), { squadSize: 25, groups: { FWD: { enabled: true, max: 0 } } }],
    );
    await db.exec("savepoint projected_limit");
    await assert.rejects(
      () => value("select app.check_projection($1,$2)", [id(10), id(20)]),
      /cupo/,
    );
    await db.exec("rollback to projected_limit");
    await value("select app.check_projection($1,$2)", [id(10), id(21)]);
    await login(3);
    await control("abrir");
    await control("cerrar");
    assert.equal(await owner(), id(21));
    assert.equal(await stateOf(sale), "vendida");
  });
  await scenario(async () => {
    await db.exec("reset role");

    for (const [club, manager, squad] of [
      [20, 30, 40],
      [21, 31, 41],
    ]) {
      for (let j = 1; j <= 10; j++) {
        const pid = id(club * 100 + j);
        await db.query(
          `insert into public.players(id,name,position,"group",ovr,age,value,nationality)
          values($1,$2,'MC','MID',75,24,300,'España')`,
          [pid, "Titular " + club + "-" + j],
        );
        await db.query(
          "insert into public.squad_players(tournament_id,club_id,squad_id,player_id,president_id) values($1,$2,$3,$4,$5)",
          [id(10), id(club), id(squad), pid, id(manager)],
        );
      }
    }
    await db.query(
      "delete from public.tournament_rules where tournament_id=$1",
      [id(10)],
    );
    const sale = await reserveSale();
    await action(sale, "vender");
    const align = (club) =>
      value("select public.save_lineup('4-2-3-1',$1)", [
        JSON.stringify([
          { playerId: id(51) },
          ...Array.from({ length: 10 }, (_, j) => ({
            playerId: id(club * 100 + j + 1),
          })),
        ]),
      ]);
    await align(21);
    await login(1);
    await denied(() => align(20));
    await login(3);
    await denied(() => bid(5100));
    await db.exec("reset role");
    await db.query(
      "insert into public.tournament_rules(tournament_id,configuration) values($1,$2)",
      [id(10), { squadSize: 11 }],
    );
    await denied(() =>
      value("select app.check_projection($1,$2)", [id(10), id(20)]),
    );
    await value("select app.check_projection($1,$2,$3)", [
      id(10),
      id(21),
      id(52),
    ]);
    await login(3);
    await control("abrir");
    await control("pausar");
    await control("reanudar");
    assert.equal(await owner(), id(21));
  });
  await scenario(async () => {
    const configure = (opts) =>
      value(
        "select public.cycle_control('ajustar','Prueba de turnos','{}',$1)",
        [{ cycle: 0, ...opts }],
      );
    await denied(() => configure({ seconds: 40 }));
    await login(3);
    await configure({
      open: "2030-05-02T10:00:00Z",
      close: "2030-05-02T13:00:00Z",
    });
    await control("abrir");
    await control("pausar");
    await configure({
      seconds: 90,
      rounds: 3,
      order: [id(31), id(30)],
      turn: 2,
    });
    await db.exec("reset role");
    assert.equal(
      await value(
        `select remaining_seconds=90 and total_rounds=3 and "order"[2]=$1 and current_index=1
      and planned_open='2030-05-02T10:00:00Z' and planned_close='2030-05-02T13:00:00Z' and current_deadline is null
      from public.drafts where tournament_id=$2`,
        [id(30), id(10)],
      ),
      true,
    );
    await login(3);
    await control("reanudar");
    await db.exec("reset role");
    assert.equal(
      await value(
        "select current_deadline>clock_timestamp()+interval '87 seconds' from drafts where tournament_id=$1",
        [id(10)],
      ),
      true,
    );
  });
  for (const phase of ["borrador", "en_curso", "pausado", "cerrado"]) {
    await scenario(async () => {
      await db.exec("reset role");
      await db.query(
        "update public.drafts set status=$1 where tournament_id=$2",
        [phase, id(10)],
      );
      for (const user of [1, 3]) {
        await login(user);
        await db.exec("reset role");
        const allowed = {
          negociar: phase !== "cerrado",
          bajas: phase === "borrador",
          lista: phase !== "cerrado",
          turno: phase === "en_curso",
          once: true,
          draft: user === 3,
          mercado: user === 3,
        };
        for (const [name, ok] of Object.entries(allowed)) {
          const gate = () =>
            value("select app.require_draft_action($1,$2)", [id(10), name]);
          if (ok) assert.equal(await gate(), phase);
          else await denied(gate);
        }
      }
    });
  }
  await scenario(async () => {
    await db.exec("reset role");
    await db.exec(`insert into auth.users(id,email) values('${id(4)}','four@example.invalid');
      update public.profiles set active_tournament_id='${id(10)}' where id='${id(4)}';
      insert into public.league_members(tournament_id,user_id,role) values('${id(10)}','${id(4)}','presidente');
      insert into public.clubs(id,tournament_id,name,short_name,league,country) values('${id(23)}','${id(10)}','Four','FOU','L','España');
      insert into public.presidents(id,tournament_id,user_id,club_id,nickname,display_name,budget) values('${id(33)}','${id(10)}','${id(4)}','${id(23)}','Four','Four',10000);
      insert into public.squads(id,tournament_id,club_id,president_id) values('${id(43)}','${id(10)}','${id(23)}','${id(33)}');`);
    await db.query("update public.presidents set budget=10000 where id=$1", [
      id(33),
    ]);
    await login(1);
    const first = await bid();
    await login(2);
    await action(first, "aceptar");
    await login(3);
    const second = await bid(5100);
    await login(4);
    assert.equal(JSON.stringify(await board()).includes(first), false);
    const third = await bid(5900);
    await login(2);
    await action(second, "aceptar");
    await action(third, "aceptar");
    await action(third, "vender");
    assert.deepEqual(await balances(), [10000, 15900, 10000, 4100]);
    for (const lost of [first, second])
      assert.equal(await stateOf(lost), "expirada");
    for (const n of [1, 3]) {
      await login(n);
      assert.equal((await board()).available, 10000);
    }
  });
  for (const stage of ["borrador", "en_curso", "pausado", "cerrado"]) {
    const phases = [
      "configuracion",
      "inscripciones",
      "seleccion_clubes",
      "pre_draft",
      "negociaciones",
      "draft_abierto",
      "draft_en_curso",
      "draft_cerrado",
      "plantillas_bloqueadas",
      "competicion",
      "cierre_jornada",
      "suspendido",
      "cancelado",
    ];
    for (const phase of phases) {
      for (const exchange of [null, id(50)]) {
        await scenario(async () => {
          await db.exec("reset role");
          await db.query("update public.drafts set status=$1", [stage]);
          await db.query(
            "update public.tournaments set current_matchday=38,market_open=false,status=$2 where id=$1",
            [id(10), phase],
          );
          await login(3);
          await correct(id(85), "directa", {
            buyer: id(20),
            seller: id(21),
            player: id(51),
            exchange,
            cash: exchange ? 0 : 1500,
          });
          if (stage !== "cerrado") {
            assert.equal(await owner(), id(21));
            await login(3);
            if (stage === "borrador") await control("abrir");
            await control("cerrar");
          }
          assert.equal(await owner(), id(20));
          if (exchange)
            assert.equal(
              await value(
                "select club_id from public.squad_players where player_id=$1",
                [exchange],
              ),
              id(21),
            );
          assert.deepEqual(
            await balances(),
            exchange ? [10000, 10000, 10000] : [8500, 11500, 10000],
          );
          await login(3);
          await correct(id(85), "revertir");
          assert.deepEqual(await balances(), [10000, 10000, 10000]);
          assert.equal(await owner(), id(21));
        });
      }
    }
  }
  await scenario(async () => {
    await db.exec("reset role");
    await db.query("update players set sofifa_id=522 where id=$1", [id(52)]);
    await db.query("update players set sofifa_id=511 where id=$1", [id(51)]);
    await db.exec(`insert into public.players(id,name,position,"group",ovr,age,value,nationality)
      values('${id(54)}','Libre alternativo','MC','MID',82,21,1600,'España')`);
    const entries = [511, 522].map((n, i) => ({
      kind: "new",
      id: id(71 + i),
      price: 1000,
      reviewStatus: "approved",
      sofifaUrl: "https://sofifa.com/player/" + n,
    }));
    await db.query(
      "insert into app.draft_prelists(president_id,entries,status) values($1,$2,'reviewed')",
      [id(30), JSON.stringify(entries)],
    );
    await login(3);
    await control("abrir");
    await login(1);
    await db.exec("savepoint check_priority");
    await assert.rejects(() => draftPick(54), /prelista/);
    await db.exec("rollback to check_priority");
    await draftPick(52);
    await db.exec("reset role");
    assert.equal(
      await value(
        "select club_id from public.squad_players where player_id=$1",
        [id(52)],
      ),
      id(20),
    );
  });
  const separateOffer = async () => {
    await login(2);
    const second = await value(
      "select public.create_offer('cash',array[$1::uuid],'{}',1500,'privado')",
      [id(53)],
    );
    await login(3);
    await action(second, "aceptar");
    return second;
  };
  await scenario(async () => {
    const sale = await reserveSale();
    const second = await separateOffer();
    await db.exec("reset role");
    await db.query("update public.presidents set budget=2500 where id=$1", [
      id(30),
    ]);
    await login(3);
    await control("abrir");
    await db.exec("reset role");
    assert.equal(await stateOf(sale), "reservada");
    assert.equal(await stateOf(second), "vendida");
    assert.deepEqual(await balances(), [2500, 8500, 11500]);
  });
  await scenario(async () => {
    await db.exec("reset role");
    await db.query(
      "update public.profiles set active_tournament_id=$1 where id=$2",
      [id(11), id(3)],
    );
    await login(1);
    const sale = await bid();
    await login(2);
    await action(sale, "aceptar");
    await login(3);
    await denied(() => action(sale, "vender"));
    await denied(() => correct(sale, "vender"));
    await denied(() => correct(sale, "revertir"));
    await denied(() => value("select public.set_results_visible(true)"));
    await db.exec("reset role");
    assert.equal(await stateOf(sale), "reservada");
  });
  await scenario(async () => {
    const sale = await reserveSale();
    await db.exec("reset role");
    // Simular una referencia histórica incorrecta sin deshabilitar la protección de plantilla.
    await db.query(
      "update public.offers set requested_player_ids=array[$1::uuid] where id=$2",
      [id(53), sale],
    );
    await login(2);
    await denied(() => action(sale, "vender"));
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
  });
  await scenario(async () => {
    await login(1);
    const offer = await value(
      "select public.create_offer('cash',array[$1::uuid],'{}',3000,'Nota privada del comprador')",
      [id(51)],
    );
    await login(2);
    await action(offer, "aceptar");
    await login(3);
    const aggregate = (await board()).bids.find((row) => row.id === id(51));
    assert.equal(aggregate.best, 3000);
    assert.equal(aggregate.count, 1);
    assert.equal(aggregate.reserved, true);
    await db.exec("reset role");
    assert.equal(
      await value(
        "select count(distinct recipient_id)::int from app.transfer_notifications where offer_id=$1 and message like 'Reserva activa%'",
        [offer],
      ),
      3,
    );
    assert.equal(
      await value(
        "select count(*)::int from app.transfer_notifications where recipient_id=$1 and message like '%Nota privada%'",
        [id(32)],
      ),
      0,
    );
  });
  // Un reemplazo devuelto se admite fuera del turno del titular.
  await scenario(async () => {
    await db.exec("reset role");
    await db.query("update players set sofifa_id=522 where id=$1", [id(52)]);
    const entry = {
      id: id(91),
      kind: "new",
      reviewStatus: "rejected",
      price: 1000,
      sofifaUrl: "https://sofifa.com/player/511",
    };
    await db.query(
      "insert into app.draft_prelists(president_id,entries,status) values($1,$2,'reviewed')",
      [id(30), JSON.stringify([entry])],
    );
    await login(3);
    await control("abrir");
    await db.exec("reset role");
    await db.query(
      "insert into app.draft_returned_entries select id,outgoing_cycle_id,$1,$2 from public.drafts where tournament_id=$3",
      [id(30), id(91), id(10)],
    );
    const replace = () =>
      value("select public.draft_submit_replacement($1,522)", [id(91)]);
    await login(1);
    await db.exec("savepoint own_turn");
    await assert.rejects(replace, /durante tu turno/);
    await db.exec("rollback to own_turn;reset role");
    await db.query(
      "update public.drafts set current_index=1 where tournament_id=$1",
      [id(10)],
    );
    await login(1);
    await replace();
    await denied(replace);
    await db.exec("reset role");
    assert.equal(
      await value(
        "select entries->0->>'reviewStatus' from app.draft_prelists where president_id=$1",
        [id(30)],
      ),
      "approved",
    );
  });
  for (const stage of ["borrador", "en_curso", "pausado", "cerrado"]) {
    await scenario(async () => {
      await db.exec("reset role");
      await db.query("update drafts set status=$1", [stage]);
      await login(3);
      const assign = (op, undo) =>
        value(
          "select public.admin_pick_control($1,$2,'Revisión local',$3,$4)",
          [id(52), id(20), id(op), undo],
        );
      await assign(90, false);
      await denied(() => assign(90, false));
      assert.deepEqual(await balances(), [6544, 10000, 10000]);
      await login(3);
      await assign(91, true);
      assert.deepEqual(await balances(), [10000, 10000, 10000]);
      assert.equal(
        await value(
          "select count(*)::int from public.squad_players where player_id=$1",
          [id(52)],
        ),
        0,
      );
    });
  }
  await scenario(async () => {
    const sale = await reserveSale();
    await login(3);
    const active = async () =>
      (await board()).bids.filter((row) => row.reserved).length;
    assert.equal(await active(), 1);
    await login(2);
    await action(sale, "liberar");
    await login(3);
    assert.equal(await active(), 0);
    await login(2);
    await action(sale, "aceptar");
    await action(sale, "aceptar");
    await login(3);
    assert.equal(await active(), 1);
    await login(2);
    await action(sale, "vender");
    await login(3);
    assert.equal(await active(), 0);
  });
  await scenario(async () => {
    await login(3);
    await control("abrir");
    await login(1);
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await login(3);
    await control("cerrar");
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    assert.equal(await stateOf(ref), "expirada");
    assert.equal(await owner(), id(21));
  });
  await scenario(async () => {
    const ref = await reserveSale();
    await login(2);
    await action(ref, "vender");
    await db.exec("reset role");
    await db.query(
      "insert into public.tournament_rules(tournament_id,configuration) values($1,$2) on conflict(tournament_id) do update set configuration=excluded.configuration",
      [id(10), { squadSize: 2 }],
    );
    await login(3);
    await control("abrir");
    await login(1);
    await denied(() => draftPick(52));
    await login(2);
    await value(
      "select public.create_offer('cash',array[$1::uuid],'{}',1000,null)",
      [id(53)],
    );
    await login(3);
    await control("cerrar");
    assert.equal(await owner(), id(20));
  });
  for (const phase of ["borrador", "en_curso", "pausado", "cerrado"]) {
    await scenario(async () => {
      await db.exec("reset role");
      await db.query("update drafts set status=$1", [phase]);
      const squadRow = await value(
        "select id from public.squad_players where player_id=$1",
        [id(51)],
      );
      const available = async () =>
        value(
          "select public.change_squad_availability($1,'intransferible',true)",
          [squadRow],
        );
      await login(2);
      if (phase === "cerrado") await denied(available);
      else await available();
    });
    await scenario(async () => {
      const ref = await reserveSale();
      await db.exec("reset role");
      await db.query("update drafts set status=$1", [phase]);
      const squadRow = await value(
        "select id from public.squad_players where player_id=$1",
        [id(51)],
      );
      await login(2);
      const release = () => action(ref, "liberar");
      if (phase === "cerrado") {
        await denied(release);
        await denied(() => action(ref, "vender"));
        return;
      }
      await denied(() =>
        value(
          "select public.change_squad_availability($1,'intransferible',true)",
          [squadRow],
        ),
      );
      await release();
      await db.exec("reset role");
      assert.equal(await stateOf(ref), "enviada");
      await login(2);
      await action(ref, "aceptar");
      await action(ref, "vender");
      assert.deepEqual(await balances(), [6000, 14000, 10000]);
    });
  }
  await scenario(async () => {
    const offer = await bid();
    await login(2);
    await denied(() => action(offer, "vender"));
    await login(3);
    await control("abrir");
    await control("pausar");
    await login(2);
    await action(offer, "aceptar");
    await login(3);
    const rival = await bid(5100);
    await login(2);
    await action(rival, "aceptar");
    await action(rival, "vender");
    await login(3);
    await control("reanudar");
    await control("cerrar");
    assert.deepEqual(await balances(), [10000, 15100, 4900]);
    assert.equal(await owner(), id(22));
  });
  await scenario(async () => {
    const ref = await reserveSale();
    await db.exec("reset role");
    await db.query("update public.presidents set budget=0 where id=$1", [
      id(30),
    ]);
    await login(3);
    await control("abrir");
    await db.exec("reset role");
    assert.equal(await stateOf(ref), "reservada");
    assert.ok(await value("select problem from offers where id=$1", [ref]));
    assert.equal(await owner(), id(21));
    assert.deepEqual(await balances(), [0, 10000, 10000]);
  });
  await scenario(async () => {
    await db.exec("reset role");
    await db.exec(
      "grant select on public.fixtures to authenticated; create policy fixture_member_test on public.fixtures for select to authenticated using (public.is_member(tournament_id))",
    );
    await db.query(
      "insert into public.fixtures(tournament_id,matchday,home_club_id,away_club_id,status,home_goals,away_goals) values($1,1,$2,$3,'jugado',7,3)",
      [id(10), id(20), id(21)],
    );
    // El resumen llama a tournament_json desde una RPC SECURITY DEFINER con el JWT del solicitante.
    await db.exec(`create function public.fixture_visibility_test(tid uuid) returns boolean language sql security definer set search_path='' as $$
      select (public.tournament_json(t)->>'resultsVisible')::boolean from public.tournaments t where id=tid
    $$`);
    const score = () =>
      value("select home_goals from public.fixtures where tournament_id=$1", [
        id(10),
      ]);
    const visible = () =>
      value("select public.fixture_visibility_test($1)", [id(10)]);
    await login(1);
    assert.equal(await visible(), false);
    assert.equal(
      await value(
        "select count(*)::int from public.fixtures where tournament_id=$1",
        [id(10)],
      ),
      0,
    );
    await login(3);
    assert.equal(await visible(), true);
    assert.equal(await score(), 7);
    await value("select public.set_results_visible(true)");
    await login(1);
    assert.equal(await visible(), true);
    assert.equal(await score(), 7);
  });
  for (const phase of ["competicion", "cierre_jornada", "cancelado"]) {
    for (const enabled of [true, false]) {
      await scenario(async () => {
        await db.exec("reset role");
        await db.query(
          "update tournaments set status=$1,market_open=$2,current_matchday=38 where id=$3",
          [phase, enabled, id(10)],
        );
        const sale = await reserveSale();
        await action(sale, "vender");
        await login(3);
        await control("abrir");
        await control("cerrar");
        assert.deepEqual(await balances(), [6000, 14000, 10000]);
        assert.equal(await owner(), id(20));
      });
    }
  }
  await scenario(async () => {
    const sale = await reserveSale();
    await login(3);
    await control("abrir");
    await control("cerrar");
    await control("negociar");
    await login(2);
    const next = await bid();
    await login(1);
    await action(next, "aceptar");
    await action(next, "vender");
    await login(3);
    await denied(() => correct(sale, "revertir"));
    assert.equal(await owner(), id(20));
    await db.exec("reset role");
    assert.equal(await stateOf(next), "vendida");
  });
  await scenario(async () => {
    const sale = await reserveSale();
    await login(1);
    await denied(() => action(sale, "vender"));
    await login(0, "anon");
    await denied(() => action(sale, "vender"));
    await denied(() => correct(sale, "revertir"));
    await login(2);
    await action(sale, "vender");
    await db.exec("reset role");
    await denied(() =>
      db.query("delete from squad_players where player_id=$1", [id(51)]),
    );
    await login(2);
    assert.equal((await board()).available, 14000);
    await value(
      "select public.create_offer('cash',array[$1::uuid],'{}',12000,null)",
      [id(53)],
    );
    assert.equal((await board()).available, 2000);
  });
  await scenario(async () => {
    const sale = await reserveSale();
    await login(3);
    await control("abrir");
    await db.exec("reset role");
    const second = await separateOffer();
    await login(3);
    await action(second, "vender");
    await db.exec("reset role");
    await db.exec(
      "create function app.fail_delivery_test() returns trigger language plpgsql as $$begin raise exception 'entrega simulada';end$$;create trigger fail_delivery before update of club_id on public.squad_players for each row when (old.club_id='" +
        id(21) +
        "') execute function app.fail_delivery_test()",
    );
    await login(3);
    await control("cerrar");
    await db.exec("reset role");
    assert.equal(await stateOf(sale), "vendida");
    assert.equal(await stateOf(second), "ejecutada");
    assert.match(
      await value("select problem from offers where id=$1", [sale]),
      /entrega simulada/,
    );
    await db.exec("drop trigger fail_delivery on public.squad_players");
    await login(3);
    await control("reabrir");
    await control("cerrar");
    assert.equal(await owner(), id(20));
    assert.deepEqual(await balances(), [6000, 12500, 11500]);
  });
  for (const stage of ["borrador", "en_curso", "pausado", "cerrado"]) {
    for (const exchange of [null, id(50)]) {
      await scenario(async () => {
        await db.exec("reset role");
        await db.query("update public.drafts set status=$1", [stage]);
        await login(3);
        const data = {
          buyer: id(20),
          seller: id(21),
          player: id(51),
          cash: 4000,
          exchange,
        };
        await correct(id(84), "directa", data);
        await denied(() => correct(id(84), "directa", data));
        assert.deepEqual(await balances(), [6000, 14000, 10000]);
        assert.equal(await owner(), stage === "cerrado" ? id(20) : id(21));
        await login(3);
        await correct(id(84), "revertir");
        assert.deepEqual(await balances(), [10000, 10000, 10000]);
        assert.equal(await owner(), id(21));
      });
    }
  }
  await scenario(async () => {
    const sale = await bid();
    await login(2);
    await action(sale, "aceptar");
    await db.exec("reset role");
    await db.exec(
      "create function app.reject_test_credit() returns trigger language plpgsql as $$begin if new.budget>old.budget then raise exception 'fallo de abono';end if;return new;end$$;create trigger fail_credit before update on public.presidents for each row execute function app.reject_test_credit()",
    );
    await login(2);
    await denied(() => action(sale, "vender"));
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    assert.equal(await stateOf(sale), "reservada");
    assert.equal(await owner(), id(21));
  });
  await scenario(async () => {
    await db.exec("reset role");
    await db.exec(
      "update players set catalog_active=false where id='" + id(52) + "'",
    );
    await login(3);
    await control("abrir");
    await login(1);
    await denied(() => draftPick(52));
  });
  for (const exhausted of [false, true]) {
    await scenario(async () => {
      await db.exec("reset role");
      await db.exec(`update public.players set sofifa_id=522 where id='${id(52)}';
        insert into public.players(id,name,position,"group",ovr,age,value,nationality)
        values('${id(54)}','Otra ficha','MC','MID',80,23,1200,'España')`);
      const entries = [511, 522].map((n, i) => ({
        kind: "new",
        id: id(71 + i),
        price: 1000,
        reviewStatus: "approved",
        sofifaUrl: "https://sofifa.com/player/" + n,
      }));
      await db.query(
        "insert into app.draft_prelists(president_id,entries,status) values($1,$2,'reviewed')",
        [id(30), JSON.stringify(entries)],
      );
      if (exhausted)
        await db.query("update players set catalog_active=false where id=$1", [
          id(52),
        ]);
      await login(3);
      await control("abrir");
      await login(1);
      await db.exec("reset role");
      const revision = await value(
        "select revision from app.draft_prelists where president_id=$1",
        [id(30)],
      );
      await login(1);
      await db.exec("savepoint fixed_order");
      await assert.rejects(
        () =>
          value("select public.save_draft_prelist($1,'[]',$2,true)", [
            JSON.stringify(entries.toReversed()),
            revision,
          ]),
        /turno|orden/,
      );
      await db.exec("rollback to fixed_order");
      if (!exhausted) await denied(() => draftPick(54));
      await draftPick(exhausted ? 54 : 52);
      await db.exec("reset role");
      assert.equal(
        await value("select club_id from squad_players where player_id=$1", [
          id(exhausted ? 54 : 52),
        ]),
        id(20),
      );
    });
  }
  await scenario(async () => {
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await db.exec("reset role");
    await db.query("update public.offers set legacy=true where id=$1", [ref]);
    await login(3);
    await control("abrir");
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    assert.equal(await stateOf(ref), "reservada");
  });
  await scenario(async () => {
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await db.exec("reset role");
    await db.query(
      "insert into app.draft_outgoing(president_id,player_id,tournament_id,previous_availability) values($1,$2,$3,'available')",
      [id(31), id(51), id(10)],
    );
    await login(3);
    await control("abrir");
    assert.deepEqual(await balances(), [6000, 14000, 10000]);
    assert.equal(await owner(), id(21));
  });
  // Estados del reloj y función de gasto en el momento del turno.
  for (const stage of ["borrador", "en_curso", "pausado", "cerrado"]) {
    await scenario(async () => {
      await db.exec("reset role");
      await db.query(
        "update public.drafts set status=$1,current_deadline=case when $1='en_curso' then now()+interval '1 minute' end where tournament_id=$2",
        [stage, id(10)],
      );
      await login(1);
      if (stage === "cerrado") await denied(() => bid());
      else {
        const offer = await bid();
        await login(2);
        await action(offer, "aceptar");
        await login(1);
        assert.equal((await board()).available, 6000);
        await denied(() => action(offer, "vender"));
        await denied(() => control("cerrar"));
        await denied(() =>
          value(
            "select public.create_offer('cash',array[$1::uuid],'{}',1000,null)",
            [id(52)],
          ),
        );
      }
      await login(2);
      await denied(() => value("select public.draft_pick($1)", [id(52)]));
      await login(1);
      if (stage !== "en_curso")
        await denied(() => value("select public.draft_pick($1)", [id(52)]));
      else {
        await db.exec("reset role");
        await db.query("update players set value=8000 where id=$1", [id(52)]);
        await login(1);
        await denied(() => value("select public.draft_pick($1)", [id(52)]));
        assert.deepEqual(await balances(), [10000, 10000, 10000]);
      }
    });
  }
  await scenario(async () => {
    await login(1);
    await denied(() =>
      value("select public.competition_archive($1)", [id(11)]),
    );
    await denied(() => value("select public.cycle_preview()"));
    await denied(() =>
      value("select app.post_cash($1,$2,$3,10,'ajuste')", [
        id(10),
        id(21),
        id(72),
      ]),
    );
    await denied(() =>
      value("select public.admin_pick_control($1,$2,'Corrección',$3,false)", [
        id(52),
        id(20),
        id(90),
      ]),
    );
    await denied(() =>
      value("select public.grant_budget_once($1,100,'Asignación',$2)", [
        id(30),
        id(98),
      ]),
    );
    await login(3);
    await denied(() =>
      value("select public.grant_budget_once($1,100,'Asignación',$2)", [
        id(70),
        id(98),
      ]),
    );
    const once = () =>
      value("select public.grant_budget_once($1,100,'Asignación',$2)", [
        id(30),
        id(98),
      ]);
    assert.deepEqual(await once(), await once());
    assert.deepEqual(await balances(), [10100, 10000, 10000]);
  });
  await scenario(async () => {
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await db.exec("reset role");
    await db.query("update offers set legacy=true where id=$1", [ref]);
    await login(3);
    await control("abrir");
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    assert.equal(await owner(), id(21));
    await login(3);
    await correct(ref, "vender");
    assert.deepEqual(await balances(), [6000, 14000, 10000]);
    assert.equal(await owner(), id(21));
  });
  await scenario(async () => {
    const ref = await bid();
    await login(2);
    await action(ref, "aceptar");
    await login(3);
    await value(
      "select public.cycle_control('abrir','Esperar confirmación',array[$1::uuid],jsonb_build_object('cycle',0))",
      [ref],
    );
    assert.deepEqual(await balances(), [10000, 10000, 10000]);
    assert.equal(await owner(), id(21));
    await login(2);
    await action(ref, "vender");
    await login(3);
    await control("cerrar");
    assert.equal(await owner(), id(20));
  });
  for (const replaceNow of [true, false]) {
    await scenario(async () => {
      const sale = await bid();
      await login(2);
      await action(sale, "aceptar");
      await action(sale, "vender");
      await login(3);
      await control("abrir");
      await db.exec("reset role");
      await db.exec(`insert into auth.users(id,email) values('${id(4)}','replacement@example.invalid');
        update public.profiles set active_tournament_id='${id(10)}' where id='${id(4)}';
        insert into public.league_members(tournament_id,user_id,role) values('${id(10)}','${id(4)}','presidente');
        insert into public.presidents(id,tournament_id,user_id,nickname,display_name,budget) values('${id(33)}','${id(10)}','${id(4)}','Relevo','Relevo',0);
      `);
      await login(3);
      await value("select public.remove_president($1,$2)", [
        id(31),
        replaceNow ? id(33) : null,
      ]);
      assert.equal(await owner(), id(21));
      assert.equal(
        await value("select status from public.offers where id=$1", [sale]),
        "vendida",
      );
      if (!replaceNow)
        assert.equal(
          await value(
            "select budget::int from app.vacant_paid_clubs where club_id=$1",
            [id(21)],
          ),
          14000,
        );
      await login(3);
      await control("cerrar");
      assert.equal(await owner(), id(20));
      if (!replaceNow)
        await db.query("update public.presidents set club_id=$1 where id=$2", [
          id(21),
          id(33),
        ]);
      assert.equal(
        await value(
          "select budget::int from public.presidents where club_id=$1",
          [id(21)],
        ),
        14000,
      );
      assert.equal(
        await value("select count(*)::int from app.vacant_paid_clubs"),
        0,
      );
      assert.equal(
        await value(
          "select president_id from public.squad_players where player_id=$1",
          [id(51)],
        ),
        id(30),
      );
      assert.equal(
        await value(
          "select count(*)::int from public.presidents where user_id=$1 and club_id is not null",
          [id(2)],
        ),
        0,
      );
    });
  }
  await scenario(async () => {
    await login(3);
    await control("abrir");
    await db.exec("reset role");
    const clock = () =>
      value(
        "select current_deadline from public.drafts where tournament_id=$1",
        [id(10)],
      );
    const stage = () =>
      value("select status from public.drafts where tournament_id=$1", [
        id(10),
      ]);
    await db.query(
      `update public.drafts set total_rounds=1,"order"=array[$1::uuid,$2::uuid],current_deadline=clock_timestamp()-interval \'1 second\' where tournament_id=$3`,
      [id(30), id(31), id(10)],
    );
    for (const index of [0, 1]) {
      await login(1);
      assert.equal(await value("select public.draft_advance_expired()"), true);
      await db.exec("reset role");
      assert.equal(await stage(), "en_curso");
      if (index === 0)
        await db.query(
          "update public.drafts set current_deadline=now()-interval '1 second' where tournament_id=$1",
          [id(10)],
        );
    }
    assert.deepEqual(
      await value('select "order" from public.drafts where tournament_id=$1', [
        id(10),
      ]),
      [id(30), id(31)],
    );
    await login(3);
    await value("select public.draft_skip_turn()");
    await value("select public.draft_skip_turn()");
    await db.exec("reset role");
    assert.equal(await stage(), "en_curso");
    assert.equal(await clock(), null);
    await login(3);
    assert.equal(await value("select public.draft_advance_expired()"), false);
    await denied(() => value("select public.draft_skip_turn()"));
    await control("cerrar");
    await db.exec("reset role");
    assert.equal(await stage(), "cerrado");
  });
  await scenario(async () => {
    await login(3);
    await control("abrir");
    await db.exec("reset role");
    await db.query(
      `update public.drafts set "order"=array[$1::uuid,$2::uuid],current_deadline=now()+interval '30 seconds' where tournament_id=$3`,
      [id(22), id(30), id(10)],
    );
    await login(2);
    const advance = () => value("select public.draft_advance_expired()");
    assert.equal(await advance(), true, "El bot cede su turno.");
    assert.equal(
      await advance(),
      false,
      "El reloj activo del presidente se respeta.",
    );
    await db.exec("reset role");
    assert.equal(
      await value(
        "select current_index from public.drafts where tournament_id=$1",
        [id(10)],
      ),
      1,
    );
    assert.equal(
      await value(
        "select count(*)::int from draft_picks where tournament_id=$1",
        [id(10)],
      ),
      0,
    );
    await login(3);
    await control("pausar");
    assert.equal(await advance(), false);
    await denied(() => value("select public.draft_skip_turn()"));
    await control("reanudar");
    await db.exec("reset role");
    assert.equal(
      await value(
        "select current_index from public.drafts where tournament_id=$1",
        [id(10)],
      ),
      1,
    );
    assert.equal(
      await value(
        "select current_deadline>now() from public.drafts where tournament_id=$1",
        [id(10)],
      ),
      true,
    );
  });
  console.log(
    "Mercado: venta diferida, pujas, permisos, privacidad y reversión correctas.",
  );
} catch (error) {
  console.error(
    error.message,
    error.position,
    error.where,
    error.query?.slice(
      Number(error.position) - 95,
      Number(error.position) + 125,
    ),
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
