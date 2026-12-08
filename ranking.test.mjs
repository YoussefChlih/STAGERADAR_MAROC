import test from "node:test";
import assert from "node:assert/strict";
import { rank, validListing } from "./model.ts";
import { samples } from "./sample.ts";
const p = { skills: "excel", roles: "", field: "", locations: "" },
  day = "2026-12-07",
  j = samples[0];
test("stable order across reversed input and equivalent skills", () => {
  const a = { ...j, id: "a", skills: ["Excel", "EXCEL", "SQL"] },
    b = { ...a, id: "b" };
  for (const input of [
    [a, b],
    [b, a],
  ]) {
    const results = rank(p, input, day);
    assert.deepEqual(
      results.map((x) => x.id),
      ["a", "b"],
    );
    assert.equal(results[0].score, 25);
  }
});
test("deadlines include today and unknown dates; saved offers can expire", () => {
  const all = [null, day, "2026-12-06"].map((deadline, id) => ({
    ...j,
    id: String(id),
    deadline,
  }));
  assert.equal(rank(p, all, day).length, 2);
  assert.equal(rank(p, all, day, true).length, 3);
});
test("reject malformed catalogue rows", () => {
  for (const change of [
    { city: " " },
    { deadline: "2026-02-30" },
    { skills: null },
    { source_url: "javascript:alert(1)" },
    { source_url: "https://a:b@example.org" },
  ])
    assert.equal(validListing({ ...j, ...change }), false);
});
