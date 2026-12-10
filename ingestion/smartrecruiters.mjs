import { pathToFileURL } from 'node:url';

const api = 'https://api.smartrecruiters.com/v1/companies/';
const pilotCities = new Set(['rabat', 'casablanca']);
const internshipTitle = /\b(?:stage|stagiaire|intern|internship|pfe)\b/i;
const skillTerms = new Map([
  ['Excel', 'excel'], ['Power BI', 'power\\s*bi'], ['SQL', 'sql'],
  ['Python', 'python'], ['Java', 'java'], ['JavaScript', 'javascript'],
  ['TypeScript', 'typescript'], ['React', 'react(?:\\.js)?'],
  ['Angular', 'angular'], ['Git', 'git'], ['Docker', 'docker'],
  ['Kubernetes', 'kubernetes'], ['Linux', 'linux'], ['Azure', 'azure'],
  ['AWS', 'aws'], ['SAP', 'sap'], ['Tableau', 'tableau desktop|tableau software'],
  ['Machine Learning', 'machine learning|apprentissage automatique'],
  ['Anglais', 'anglais|english'], ['Français', 'fran[cç]ais|french'],
]);

export function extractSmartRecruitersSkills(sections) {
  const text = [sections?.jobDescription?.text, sections?.qualifications?.text]
    .filter(value => typeof value === 'string')
    .join(' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/\s+/g, ' ');
  return [...skillTerms].filter(([, term]) =>
    new RegExp('\\b(?:' + term + ')\\b', 'i').test(text)
  ).map(([name]) => name);
}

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
  for (const candidate of candidates.values()) {
    const detail = await readJson(new URL(company + '/postings/' + candidate.source_id, api), fetcher, true);
    if (!detail) {
      candidates.delete(candidate.source_id);
      continue;
    }
    candidate.skills = extractSmartRecruitersSkills(detail.jobAd?.sections);
  }
  return [...candidates.values()];
}

async function readJson(url, fetcher, allowWithdrawn = false) {
  const response = await fetcher(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (allowWithdrawn && [404, 410].includes(response.status)) return null;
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
