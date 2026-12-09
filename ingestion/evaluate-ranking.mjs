/**
 * Compare rankers on the same annotated queries. Each query contains `relevance`
 * (a Map from listing ID to a grade between 0 and 3) and `rankings` (a Map
 * from ranker name to its ordered listing IDs). Include zero grades explicitly.
 */
export function evaluateRankings(queries, cutoff = 10) {
  if (!Number.isSafeInteger(cutoff) || cutoff < 1 || queries.length === 0) {
    throw new Error('Provide at least one query and a positive integer cutoff');
  }

  const names = [...queries[0].rankings.keys()];
  if (names.length === 0) throw new Error('Provide at least one ranker');
  const totals = new Map(names.map(name => [name, { precision: 0, recall: 0, ndcg: 0 }]));

  for (const { relevance, rankings } of queries) {
    if (rankings.size !== names.length || names.some(name => !rankings.has(name))) {
      throw new Error('Every query must include the same rankers');
    }
    const grades = [...relevance.values()];
    if (grades.some(grade => !Number.isSafeInteger(grade) || grade < 0 || grade > 3)) {
      throw new Error('Relevance grades must be integers between 0 and 3');
    }
    const relevantCount = grades.filter(grade => grade > 0).length;
    if (relevantCount === 0) throw new Error('Each query needs at least one relevant listing');
    const ideal = discountedGain(grades.sort((a, b) => b - a).slice(0, cutoff));

    for (const [name, orderedIds] of rankings) {
      const firstIds = orderedIds.slice(0, cutoff);
      if (new Set(firstIds).size !== firstIds.length || firstIds.some(id => !relevance.has(id))) {
        throw new Error(`Duplicate or unjudged listing in top results for ${name}`);
      }
      const resultGrades = firstIds.map(id => relevance.get(id));
      const hits = resultGrades.filter(grade => grade > 0).length;
      const total = totals.get(name);
      total.precision += hits / cutoff;
      total.recall += hits / relevantCount;
      total.ndcg += discountedGain(resultGrades) / ideal;
    }
  }

  return [...totals].map(([ranker, total]) => ({
    ranker,
    cutoff,
    queryCount: queries.length,
    precision: total.precision / queries.length,
    recall: total.recall / queries.length,
    ndcg: total.ndcg / queries.length,
  }));
}

function discountedGain(grades) {
  return grades.reduce((sum, grade, index) => sum + (2 ** grade - 1) / Math.log2(index + 2), 0);
}
