import test from "node:test";
import assert from "node:assert/strict";
import { rank } from "./model.ts";
import { samples } from "./sample.ts";
test("ranking explains accent-insensitive skills and excludes expired listings", () => {
  const p = {
    skills: "excel, ANGLAIS, negociation",
    roles: "commerce international",
    locations: "Casablanca",
    field: "Commerce international",
  };
  const jobs = [...samples, { ...samples[0], deadline: "2020-01-01" }];
  const r = rank(p, jobs, "2026-12-07");
  assert.equal(r.length, 4);
  assert.equal(r[0].score, 100);
  assert.deepEqual(r[0].missing, []);
  assert.equal(r[0].matching.length, 3);
  assert.equal(r.at(-1).score, 0);
});
