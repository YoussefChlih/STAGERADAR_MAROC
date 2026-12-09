import { pathToFileURL } from 'node:url';

const api = 'https://api.smartrecruiters.com/v1/companies/';
const pilotCities = new Set(['rabat', 'casablanca']);
const internshipTitle = /\b(?:stage|stagiaire|intern|internship|pfe)\b/i;

export async function collectSmartRecruiters(company, {
  fetcher = fetch,
  now = () => new Date(),
} = {}) {
  if (!/^[a-z0-9_-]+$/i.test(company ?? '')) {
    throw new Error('Provide the company identifier from its public SmartRecruiters board');
  }

  const endpoint = new URL(company + '/postings', api);
  const collectedAt = now().toISOString();
  const candidates = new Map();
  for (let offset = 0; ;) {
    endpoint.search = new URLSearchParams({
      country: 'ma',
      limit: '100',
      offset: String(offset),
    }).toString();
    const page = await readJson(endpoint, fetcher);
    if (!Array.isArray(page.content) || !Number.isSafeInteger(page.totalFound)
      || page.totalFound < 0 || page.offset !== offset) {
      throw new Error('Unexpected SmartRecruiters list response');
    }
    for (const job of page.content) {
      const city = job.location?.city?.trim();
      if (job.visibility !== 'PUBLIC' || job.location?.country?.toLowerCase() !== 'ma'
        || !pilotCities.has(city?.toLowerCase()) || !/^\d+$/.test(job.id ?? '')
        || typeof job.name !== 'string' || !job.name.trim()
        || (job.typeOfEmployment?.id !== 'intern' && !internshipTitle.test(job.name))) continue;

      const sourceUrl = new URL(company + '/' + job.id, 'https://jobs.smartrecruiters.com/');
      candidates.set(job.id, {
        source_id: job.id,
        source: 'SmartRecruiters',
        source_url: sourceUrl.href,
        title: job.name.trim(),
        company: job.company?.name ?? company,
        city,
        collected_at: collectedAt,
        status: 'to_verify',
      });
    }
    offset += page.content.length;
    if (offset >= page.totalFound) break;
    if (page.content.length === 0) throw new Error('SmartRecruiters pagination ended early');
  }
  return [...candidates.values()];
}

async function readJson(url, fetcher) {
  const response = await fetcher(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('SmartRecruiters returned HTTP ' + response.status);
  return response.json();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const candidates = await collectSmartRecruiters(process.argv[2]);
    console.log(JSON.stringify(candidates, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
