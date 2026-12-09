import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { importSmartRecruiters } from "./ingestion/import-smartrecruiters.mjs";
test("Postgres grants, RLS, private CV paths and catalogue integrity", async () => {
  const db = new PGlite();
  const a = "10000000-0000-4000-8000-000000000001",
    b = "20000000-0000-4000-8000-000000000002",
    j = "30000000-0000-4000-8000-000000000003";
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon; grant all on storage.objects to authenticated,anon;`);
    for (const file of ["setup.sql", "002_review.sql", "003_collection_dates.sql"])
      await db.exec(await readFile("supabase/" + file, "utf8"));
    const as = async (role, id = "") =>
      db.exec(
        `reset role;set role ${role};select set_config('request.jwt.claim.sub','${id}',false)`,
      );
    const rows = async (q) => (await db.query(q)).rows;
    assert.equal(
      (await rows("select public from storage.buckets where id='cvs'"))[0]
        .public,
      false,
    );
    await db.exec(`insert into stageradar_private.admins values ('${a}')`);
    await as("authenticated", a);
    const insert = `insert into public.internships(id,title,city,field,source,source_url) values ('${j}','Stage','Rabat','Data','Source','https://example.org/jobs/1')`;
    await db.exec(insert);
    await as("authenticated", b);
    assert.equal((await rows("select * from internships")).length, 0);
    await assert.rejects(db.exec(insert), /row-level security/);
    await as("authenticated", a);
    await db.exec("update internships set verified_at=now()");
    await assert.rejects(
      db.exec(insert.replace(j, b).replace("/jobs/1", "/jobs/1/#fragment")),
      /unique/,
    );
    await assert.rejects(
      db.exec("update internships set source_url='javascript:test'"),
      /check constraint/,
    );
    await assert.rejects(
      db.exec("update internships set title=' '"),
      /check constraint/,
    );
    await as("authenticated", b);
    assert.equal((await rows("select * from internships")).length, 1);
    assert.equal(
      (await rows("update internships set title='change' returning id")).length,
      0,
    );
    assert.equal(
      (await rows("delete from internships returning id")).length,
      0,
    );
    await assert.rejects(
      db.exec(`insert into stageradar_private.admins values ('${b}')`),
      /permission denied/,
    );
    const profile = (id) =>
      `insert into profiles values ('${id}','U','F','M','SQL','Data','Rabat',null)`;
    await db.exec(profile(b));
    await assert.rejects(db.exec(profile(a)), /row-level security/);
    await assert.rejects(
      db.exec(`update profiles set cv_path='${a}/cv.pdf'`),
      /check constraint/,
    );
    await db.exec(
      `insert into saved values ('${b}','${j}');insert into storage.objects values ('cvs','${b}/cv.pdf')`,
    );
    await assert.rejects(
      db.exec(`insert into saved values ('${a}','${j}')`),
      /row-level security/,
    );
    await as("authenticated", a);
    for (const table of ["profiles", "saved", "storage.objects"])
      assert.equal((await rows("select * from " + table)).length, 0);
    assert.equal(
      (await rows("update profiles set degree='x' returning user_id")).length,
      0,
    );
    assert.equal((await rows("delete from saved returning user_id")).length, 0);
    await assert.rejects(
      db.exec(`insert into storage.objects values ('cvs','${b}/cv.pdf')`),
      /row-level security/,
    );
    assert.equal(
      (await rows("update storage.objects set name=name returning name"))
        .length,
      0,
    );
    await as("authenticated", b);
    assert.equal((await rows("delete from saved returning user_id")).length, 1);
    await as("authenticated", a);
    const candidate = {
      title: "Stage test",
      city: "Rabat",
      source: "SmartRecruiters",
      source_id: "123",
      source_url: "https://jobs.smartrecruiters.com/Fixture/123",
      status: "to_verify",
      collected_at: "2026-12-08T09:00:00.000Z",
    };
    const first = await importSmartRecruiters(db, candidate);
    const second = await importSmartRecruiters(db, {
      ...candidate,
      collected_at: "2026-12-09T09:00:00.000Z",
    });
    assert.equal(first.status, "inserted");
    assert.equal(second.status, "unchanged");
    assert.equal(second.listing.id, first.listing.id);
    assert.equal(second.listing.verified_at, null);
    assert.equal(second.observation.first_collected_at.toISOString(), candidate.collected_at);
    assert.equal(second.observation.last_collected_at.toISOString(), "2026-12-09T09:00:00.000Z");
    await as("authenticated", b);
    assert.equal((await rows("select id from internships where source = 'SmartRecruiters'")).length, 0);
    await as("anon");
    for (const t of ["profiles", "internships", "saved"])
      await assert.rejects(db.exec("select * from " + t), /permission denied/);
  } finally {
    await db.close();
  }
});
