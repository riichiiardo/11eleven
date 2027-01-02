// Prueba adicional con procesos PostgreSQL locales. Nunca lee una URL de conexión.
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { id, prepareCycleFixture } from "./market-cycle-fixture.mjs";

const [bin, deps] = process.argv.slice(2);
assert.ok(
  bin && deps,
  "Indica la carpeta bin de PostgreSQL y la carpeta local con pg instalado.",
);
const { Client } = createRequire(resolve(deps, "package.json"))("pg");

async function runRace(operation) {
  const dir = mkdtempSync(join(tmpdir(), "club-"));
  const clients = [];
  let server;
  const options = ["-D", dir];
  const login = async (client, user) => {
    await client.query("reset role");
    await client.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({ sub: id(user) }),
    ]);
    await client.query("set role authenticated");
  };
  try {
    execFileSync(join(bin, "initdb"), [
      ...options,
      "--locale=C",
      "-E",
      "UTF8",
      "-A",
      "trust",
      "-U",
      "postgres",
    ]);
    server = spawn(join(bin, "postgres"), [...options, "-k", dir, "-h", ""], {
      stdio: ["ignore", "ignore", "inherit"],
    });
    const socket = join(dir, ".s.PGSQL.5432");
    for (let n = 0; n < 100 && !existsSync(socket); n++) {
      assert.equal(server.exitCode, null);
      await wait(50);
    }
    assert.ok(existsSync(socket));
    for (let i = 0; i < 2; i++) {
      const client = new Client({
        host: dir,
        port: 5432,
        user: "postgres",
        database: "postgres",
        statement_timeout: 10000,
      });
      await client.connect();
      clients.push(client);
    }
    const [writer, other] = clients;
    await prepareCycleFixture({
      exec: (sql) => writer.query(sql),
      query: (sql, args) => writer.query(sql, args),
    });
    const offer = (client, price) =>
      client.query(
        "select public.create_offer('cash',array[$1::uuid],'{}',$2,null) ref",
        [id(51), price],
      );
    const step = (op) =>
      writer.query(
        "select public.cycle_control($1,'Prueba simultánea','{}',jsonb_build_object('cycle',0))",
        [op],
      );
    if (operation === "cerrar") {
      await login(writer, 3);
      await step("abrir");
    }
    await login(writer, 1);
    const ref = (await offer(writer, 4000)).rows[0].ref;
    await login(writer, 2);
    await writer.query("select public.respond_offer($1,'aceptar')", [ref]);
    if (operation !== "vender") await login(writer, 3);
    await login(other, 3);
    await writer.query("begin");
    if (operation === "vender")
      await writer.query("select public.respond_offer($1,'vender')", [ref]);
    else await step(operation);
    const rival = offer(other, 5000).then(
      () => null,
      (error) => error,
    );
    let blocked = false;
    for (let n = 0; n < 80 && !blocked; n++) {
      await wait(20);
      blocked = (
        await writer.query(
          "select pg_backend_pid()=any(pg_blocking_pids($1)) blocked",
          [other.processID],
        )
      ).rows[0].blocked;
    }
    assert.ok(
      blocked,
      "El segundo cliente debe esperar el bloqueo de la operación.",
    );
    await writer.query("commit");
    const error = await rival;
    assert.equal(error?.code, "P0001", error?.message);
    assert.match(
      error.message,
      /bloqueado|vendid|disponible|etapa|pendiente|cerrado/i,
    );
    await writer.query("reset role");
    assert.equal(
      (await writer.query("select count(*)::int n from offers")).rows[0].n,
      1,
    );
    const amounts = (
      await writer.query("select budget::int n from presidents order by id")
    ).rows.map((x) => x.n);
    assert.deepEqual(
      amounts,
      operation === "cerrar" ? [10000, 10000, 10000] : [6000, 14000, 10000],
    );
    console.log("PASS 18", operation);
  } finally {
    await Promise.allSettled(clients.map((c) => c.end()));
    if (server && server.exitCode === null && server.pid) {
      const stopped = once(server, "exit");
      server.kill("SIGINT");
      await stopped;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}
for (const operation of ["vender", "abrir", "cerrar"]) await runRace(operation);
