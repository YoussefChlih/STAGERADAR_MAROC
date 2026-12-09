import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRankings } from './evaluate-ranking.mjs';

test('compares rankers on the same judgments and rewards higher-ranked relevant listings', () => {
  const relevance = new Map([['a', 3], ['b', 1], ['c', 0]]);
  const rankings = new Map([['baseline', ['c', 'b']], ['hybrid', ['a', 'b']]]);
  const [baseline, hybrid] = evaluateRankings([{ relevance, rankings }], 2);

  assert.equal(baseline.precision, 0.5);
  assert.equal(baseline.recall, 0.5);
  assert.ok(baseline.ndcg > 0 && baseline.ndcg < 1);
  assert.deepEqual(hybrid, {
    ranker: 'hybrid', cutoff: 2, queryCount: 1, precision: 1, recall: 1, ndcg: 1,
  });
});

test('rejects repeated listings and listings without a human judgment', () => {
  const relevance = new Map([['a', 1]]);
  for (const ids of [['a', 'a'], ['a', 'unknown']]) {
    const rankings = new Map([['baseline', ids]]);
    assert.throws(() => evaluateRankings([{ relevance, rankings }], 2), /Duplicate or unjudged/);
  }
});
