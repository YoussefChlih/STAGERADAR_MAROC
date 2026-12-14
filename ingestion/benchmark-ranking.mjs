import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { rank, validListing } from '../model.ts';
import { evaluateRankings } from './evaluate-ranking.mjs';

const args = process.argv.slice(2);
const datasetPath = args.find(arg => arg !== '--semantic') ?? new URL('./ranking-pilot.json', import.meta.url);
const { asOf, listings, queries } = JSON.parse(readFileSync(datasetPath, 'utf8'));
const listingIds = new Set(listings.map(({ id }) => id));

if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)
    || listingIds.size !== listings.length
    || !listings.every(validListing)) {
  throw new Error('Provide a snapshot date and valid listings with unique IDs');
}

function encode() {
  const texts = [
    ...listings.map(job => [job.title, job.field, ...job.skills].join(', ')),
    ...queries.map(({ profile }) => [profile.roles, profile.field, profile.skills].join(', ')),
  ];
  const script = fileURLToPath(new URL('./embed.py', import.meta.url));
  const result = spawnSync(process.env.PYTHON || 'python', [script], {
    input: JSON.stringify(texts), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || 'Embedding process failed');
  const vectors = JSON.parse(result.stdout);
  if (vectors.length !== texts.length || !vectors.every(vector =>
    vector.length === 384 && vector.every(Number.isFinite))) {
    throw new Error('Invalid MiniLM vectors');
  }
  return vectors;
}

const vectors = args.includes('--semantic') ? encode() : null;
const annotatedQueries = queries.map(({ id, profile, relevance }, index) => {
  const orderedListings = rank({ university: '', degree: '', ...profile }, listings, asOf);
  const judgments = new Map(Object.entries(relevance));

  if (judgments.size !== orderedListings.length
      || !orderedListings.every(({ id }) => judgments.has(id))) {
    throw new Error(`Judge every eligible listing exactly once for ${id}`);
  }

  const rankings = new Map([['current-baseline', orderedListings.map(job => job.id)]]);
  if (vectors) {
    const query = vectors[listings.length + index];
    const similarities = new Map(listings.map((job, i) => [
      job.id, vectors[i].reduce((sum, value, j) => sum + value * query[j], 0),
    ]));
    for (const [name, weight] of [['minilm', 1], ['hybrid', 0.5]]) {
      const score = job => weight * similarities.get(job.id) + (1 - weight) * job.score / 100;
      const sorted = orderedListings.toSorted((a, b) => score(b) - score(a));
      rankings.set(name, sorted.map(job => job.id));
    }
  }
  return { relevance: judgments, rankings };
});

const metrics = evaluateRankings(annotatedQueries, 5);
const result = vectors ? { metrics } : metrics[0];
console.log(JSON.stringify({ asOf, listingCount: listings.length, ...result }, null, 2));
