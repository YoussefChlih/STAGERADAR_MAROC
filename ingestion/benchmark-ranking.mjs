import { readFileSync } from 'node:fs';
import { rank, validListing } from '../model.ts';
import { evaluateRankings } from './evaluate-ranking.mjs';

const datasetPath = process.argv[2] ?? new URL('./ranking-pilot.json', import.meta.url);
const { asOf, listings, queries } = JSON.parse(readFileSync(datasetPath, 'utf8'));
const listingIds = new Set(listings.map(({ id }) => id));

if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)
    || listingIds.size !== listings.length
    || !listings.every(validListing)) {
  throw new Error('Provide a snapshot date and valid listings with unique IDs');
}

const annotatedQueries = queries.map(({ id, profile, relevance }) => {
  const orderedListings = rank({ university: '', degree: '', ...profile }, listings, asOf);
  const judgments = new Map(Object.entries(relevance));

  if (judgments.size !== orderedListings.length
      || !orderedListings.every(({ id }) => judgments.has(id))) {
    throw new Error(`Judge every eligible listing exactly once for ${id}`);
  }

  return {
    relevance: judgments,
    rankings: new Map([['current-baseline', orderedListings.map(({ id }) => id)]]),
  };
});

const [metrics] = evaluateRankings(annotatedQueries, 5);
console.log(JSON.stringify({ asOf, listingCount: listings.length, ...metrics }, null, 2));
