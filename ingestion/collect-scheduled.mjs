import { collectSmartRecruiters } from "./smartrecruiters.mjs";
import { importSmartRecruiters } from "./import-smartrecruiters.mjs";

const configured = process.env.STAGERADAR_SMARTRECRUITERS_BOARDS ?? "";
const boards = [...new Map(configured.split(",").map(board => board.trim())
  .filter(Boolean).map(board => [board.toLowerCase(), board])).values()];
const dryRun = process.argv.includes("--dry-run");
const connectionString = process.env.STAGERADAR_DATABASE_URL;

if (!boards.length || boards.some(board => !/^[a-z0-9_-]+$/i.test(board))) {
  throw new Error("Set STAGERADAR_SMARTRECRUITERS_BOARDS to approved board identifiers");
}
if (!dryRun && !connectionString) {
  throw new Error("Set STAGERADAR_DATABASE_URL for the staging catalogue");
}

let db;
try {
  if (!dryRun) {
    const { Client } = await import("pg");
    db = new Client({
      connectionString,
      connectionTimeoutMillis: 15_000,
      statement_timeout: 30_000,
    });
    await db.connect();
  }

  for (const company of boards) {
    const counts = { collected: 0, inserted: 0, unchanged: 0, "needs-review": 0 };
    let phase = "collect";
    try {
      const candidates = await collectSmartRecruiters(company);
      counts.collected = candidates.length;
      phase = "import";
      if (db) {
        for (const candidate of candidates) {
          const { status } = await importSmartRecruiters(db, candidate);
          counts[status]++;
        }
      }
      console.log(JSON.stringify({ company, dryRun, ...counts }));
    } catch (error) {
      console.error(JSON.stringify({
        company, phase, ...counts,
        error: phase === "collect" ? error.message : "Catalogue import failed",
      }));
      process.exitCode = 1;
    }
  }
} catch {
  console.error("Unable to connect to the staging catalogue");
  process.exitCode = 1;
} finally {
  await db?.end();
}
