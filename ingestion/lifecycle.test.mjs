import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { importFixture, correctFixture, validate } from "./producer.mjs";
import { rank } from "../model.ts";
const fixture = JSON.parse(
  await readFile(new URL("fixture.json", import.meta.url), "utf8"),
);
test("fixture contract", () => {
  for (const change of [
    { title: " " },
    { deadline: "2026-02-30" },
    { source_url: "javascript:bad" },
    { id: randomUUID() },
    { verified_at: "now" },
    { skills: [" "] },
  ])
    assert.throws(() => validate({ ...fixture, ...change }));
  assert.deepEqual(validate(fixture).skills, ["sql", "Python"]);
  assert.equal(validate({ ...fixture, deadline: undefined }).deadline, null);
});
test("two concurrent writers, publication, correction and bookmark continuity", async () => {
  const { Client } = createRequire(
    process.env.STAGE_TEST_PACKAGES || import.meta.url,
  )("pg");
  const dir = await mkdtemp(path.join(tmpdir(), "stageradar-fixture-"));
  const pg = (name, args) =>
    execFileSync(path.join(process.env.PG_BIN || "", name), args, {
      stdio: "pipe",
      timeout: 35000,
    });
  const dataDir = path.join(dir, "data"),
    pw = path.join(dir, "password"),
    password = randomUUID();
  const socket = createServer();
  await new Promise((resolve, reject) =>
    socket.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  let server;
  const clients = [];
  async function connect() {
    const c = new Client({
      host: "127.0.0.1",
      port,
      user: "fixture_owner",
      password,
      database: "postgres",
    });
    await c.connect();
    clients.push(c);
    return c;
  }
  try {
    await mkdir(dataDir);
    await writeFile(pw, password + "\n", { mode: 0o600 });
    pg("initdb", [
      "-D",
      dataDir,
      "-U",
      "fixture_owner",
      "--auth=scram-sha-256",
      "--pwfile=" + pw,
      "--encoding=UTF8",
      "--no-locale",
    ]);
    server = spawn(
      path.join(
        process.env.PG_BIN || "",
        process.platform === "win32" ? "postgres.exe" : "postgres",
      ),
      ["-D", dataDir, "-h", "127.0.0.1", "-p", String(port)],
      { stdio: ["ignore", "ignore", "pipe"], windowsHide: true },
    );
    let log = "";
    server.stderr.on("data", (chunk) => {
      log += chunk;
    });
    for (let i = 0; i < 300; i++) {
      if (server.exitCode !== null) throw Error(log);
      if (log.includes("ready to accept connections")) break;
      await pause(50);
    }
    const owner = await connect(),
      admin = randomUUID(),
      student = randomUUID();
    await owner.query(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;`);
    for (const f of ["setup.sql", "002_review.sql"])
      await owner.query(
        await readFile(new URL("../supabase/" + f, import.meta.url), "utf8"),
      );
    await owner.query("insert into auth.users values ($1),($2)", [
      admin,
      student,
    ]);
    await owner.query("insert into stageradar_private.admins values ($1)", [
      admin,
    ]);
    async function actor(uid) {
      const c = await connect();
      await c.query("set role authenticated");
      await c.query("select set_config('request.jwt.claim.sub',$1,false)", [
        uid,
      ]);
      return c;
    }
    const a = await actor(admin),
      b = await actor(admin),
      s = await actor(student);
    await a.query("begin");
    const first = await importFixture(a, fixture);
    const retry = importFixture(b, fixture);
    retry.catch(() => {});
    try {
      let blocked = false;
      for (let i = 0; i < 150 && !blocked; i++) {
        blocked = (
          await owner.query(
            "select $1::int=any(pg_blocking_pids($2)) as locked",
            [a.processID, b.processID],
          )
        ).rows[0].locked;
        if (!blocked) await pause(20);
      }
      assert.ok(blocked, "second importer must wait on the first transaction");
    } finally {
      await a.query("commit");
    }
    const second = await retry,
      id = first.listing.id;
    assert.equal(first.status, "inserted");
    assert.equal(second.status, "unchanged");
    assert.equal(second.listing.id, id);
    assert.equal((await importFixture(a, fixture)).listing.id, id);
    assert.deepEqual(
      (await a.query("select id,verified_at from internships")).rows,
      [{ id, verified_at: null }],
    );
    const visible = async () =>
      (
        await s.query(
          "select *,deadline::text from internships where verified_at is not null",
        )
      ).rows;
    assert.equal((await s.query("select * from internships")).rowCount, 0);
    const publish = () =>
      a.query(
        "update internships set verified_at=clock_timestamp() where id=$1 and verified_at is null returning id",
        [id],
      );
    assert.equal((await publish()).rowCount, 1);
    const profile = {
      university: "Fixture U",
      degree: "Master",
      field: "Informatique",
      skills: "SQL",
      roles: "analyst",
      locations: "Rabat",
    };
    const ranked = rank(profile, await visible(), "2026-12-08");
    assert.equal(ranked[0].id, id);
    assert.equal(ranked[0].score, 75);
    await s.query("insert into saved values ($1,$2)", [student, id]);
    const bookmark = async () =>
      (await s.query("select internship_id from saved")).rows;
    const changed = { ...fixture, skills: ["SQL"] };
    const conflict = await importFixture(b, changed);
    assert.equal(conflict.status, "needs-review");
    assert.ok(conflict.listing.verified_at);
    const corrected = await correctFixture(a, conflict.listing, changed);
    assert.equal(corrected.id, id);
    assert.equal(corrected.verified_at, null);
    await assert.rejects(
      correctFixture(b, conflict.listing, changed),
      /changed or is inaccessible/,
    );
    assert.equal((await visible()).length, 0);
    assert.deepEqual(await bookmark(), [{ internship_id: id }]);
    assert.equal((await publish()).rowCount, 1);
    const final = rank(profile, await visible(), "2026-12-08");
    assert.equal(final.length, 1);
    assert.equal(final[0].id, id);
    assert.equal(final[0].score, 100);
    assert.deepEqual(await bookmark(), [{ internship_id: id }]);
    assert.equal((await importFixture(a, changed)).status, "unchanged");
    assert.equal((await visible()).length, 1);
    console.log(
      "Verified one listing and bookmark across both publications:",
      id,
    );
  } finally {
    await Promise.allSettled(clients.map((c) => c.end()));
    if (server && server.exitCode === null)
      pg("pg_ctl", ["-D", dataDir, "-m", "fast", "-w", "stop"]);
    if (
      path.dirname(path.resolve(dir)) === path.resolve(tmpdir()) &&
      path.basename(dir).startsWith("stageradar-fixture-")
    )
      await rm(dir, { recursive: true, force: true });
  }
});
