import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { importFixture, validate } from "./producer.mjs";

export async function importSmartRecruiters(db, candidate) {
  const url = new URL(candidate.source_url);
  if (candidate.source !== "SmartRecruiters" ||
      candidate.status !== "to_verify" ||
      url.origin !== "https://jobs.smartrecruiters.com" ||
      !/^\/[a-z0-9_-]+\/\d+$/i.test(url.pathname) ||
      url.pathname.split("/").at(-1) !== candidate.source_id ||
      url.search || url.hash || url.username || url.password) {
    throw new Error("Invalid SmartRecruiters candidate");
  }
  const observed = new Date(candidate.collected_at);
  if (typeof candidate.collected_at !== "string" ||
      !Number.isFinite(observed.valueOf()) ||
      observed.toISOString() !== candidate.collected_at) {
    throw new Error("Invalid collection timestamp");
  }

  const draft = validate({
      title: candidate.title,
      city: candidate.city,
      field: "À classifier",
      skills: candidate.skills ?? [],
      source: candidate.source,
      source_url: url.href,
  });
  await db.query("begin isolation level read committed");
  try {
    const result = await importFixture(db, draft);
    const dates = await db.query(
      `update public.internships set
         first_collected_at = least(first_collected_at, $2::timestamptz),
         last_collected_at = greatest(last_collected_at, $2::timestamptz),
         skills = case when cardinality(skills) = 0 then $3::text[] else skills end
       where id = $1
       returning first_collected_at, last_collected_at, skills`,
      [result.listing.id, candidate.collected_at, draft.skills],
    );
    if (dates.rows.length !== 1) throw new Error("Unable to record observation");
    await db.query("commit");
    const { skills, ...observation } = dates.rows[0];
    return { ...result, listing: { ...result.listing, skills }, observation };
  } catch (error) {
    await db.query("rollback");
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [file] = process.argv.slice(2);
    const connectionString = process.env.STAGERADAR_DATABASE_URL;
    if (!file || !connectionString) {
      throw new Error("Provide reviewed candidates JSON and STAGERADAR_DATABASE_URL");
    }
    const candidates = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(candidates)) throw new Error("Expected a candidates array");
    const { Client } = await import("pg");
    const client = new Client({ connectionString, connectionTimeoutMillis: 15_000 });
    await client.connect();
    try {
      for (const candidate of candidates) {
        const result = await importSmartRecruiters(client, candidate);
        console.log(JSON.stringify({ id: result.listing.id, status: result.status }));
      }
    } finally {
      await client.end();
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
