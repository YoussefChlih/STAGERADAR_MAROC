# Local fixture ingestion

Run from the repository root with Node 24, installed root dependencies and local PostgreSQL server tools on PATH (or set PG_BIN to their directory). The test creates its own password-protected loopback cluster and role identities, applies the checked-in SQL there, and removes the temporary cluster on completion. It takes no hosted URL or credentials.

The producer accepts a PostgreSQL client with query(sql, parameters). For the native concurrency check, install the test driver separately from the application. Example in PowerShell:

~~~powershell
$testTools = Join-Path $env:TEMP 'stage-pg-test'
npm install --prefix $testTools pg@8
$env:STAGE_TEST_PACKAGES = Join-Path $testTools 'package.json'
$env:PG_BIN = 'C:\Program Files\PostgreSQL\18\bin'
node --test ingestion/lifecycle.test.mjs
~~~

importFixture validates and normalizes the fixture, returns the database-generated identity and classifies conflicts as unchanged or needs-review. Use READ COMMITTED. A changed duplicate stays pending manual review. correctFixture accepts the reviewed snapshot and replacement fields for the same linked source, checks that the snapshot is still current, and returns the listing to draft. Publication is a separate admin operation.

The test holds the first import transaction open until PostgreSQL reports that the second session is waiting on it. Student visibility is checked using the authenticated database role and the application's rank function. Authentication and storage schemas in the test are stand-ins for Supabase services.
# Import SmartRecruiters drafts

Run from the repository root on Node 24. Collect a company board whose reuse
you have verified, then retain only the candidates approved for staging:

```powershell
node ingestion/smartrecruiters.mjs CompanyIdentifier | Set-Content -Encoding utf8 candidates.json
```

Apply `supabase/003_collection_dates.sql` to the staging database after
`002_review.sql`. Install the PostgreSQL driver with
`npm install --no-save --package-lock=false pg@8`. Set
`STAGERADAR_DATABASE_URL` in the process environment to a trusted staging
database connection with catalogue write access, then run:

```powershell
node ingestion/import-smartrecruiters.mjs candidates.json
```

New candidates are drafts. A reviewer fills out the field and skills and
publishes via the existing catalogue workflow. An existing listing retains its
content and publication status. A repeat observation updates the collection
date range and keeps the same listing ID. `needs-review` means the incoming
draft fields differ from the stored listing, including fields enriched during
review. The import commits per candidate and is safe to retry after a partial
batch. Test with `node --test permissions.test.mjs`.

## Scheduled staging collection

The Collect internships workflow runs at 00:17, 06:17, 12:17 and 18:17 UTC
from the default branch. Apply the collection-date migration in staging before
enabling writes. In the GitHub `staging` environment, set the variable
`STAGERADAR_SMARTRECRUITERS_BOARDS` to a comma-separated list of company
identifiers whose reuse you have approved. Set the environment secret
`STAGERADAR_DATABASE_URL` to the staging connection used by the importer.

Start with a manual dry run to verify counts without database writes, then
run manually with dry run disabled to verify staged drafts. The scheduled
runs write drafts and record repeat observations. Each run reports counts
per company and fails if any company could not be collected or imported.
# Ranking pilot

Run `node ingestion/benchmark-ranking.mjs` from the repository root (Node 24).
Pass a JSON file path as the first argument to evaluate another fully judged
catalogue with the same schema as `ranking-pilot.json`.

The pilot freezes a small set of publicly advertised internships and distinct
campaign subjects. Its normalized fields were prepared manually. The profiles
are fictional and the relevance grades are preliminary judgments made from the
advertised missions and the profiles' goals, skills, and location preferences.
Use 0 for irrelevant, 1 for loosely relevant, 2 for relevant with a limitation,
and 3 for strongly relevant. Every grade above 0 counts toward precision and
recall. NDCG uses all four grades to reward ordering the strongest matches first.

The expanded pilot has 14 subjects and three profiles. Each profile has at
least five relevant subjects. Eleven subjects come from one campaign, so use
independently graded profiles and a broader catalogue before deployment.

### Optional multilingual comparison

Install the CPU dependencies with `python -m pip install -r ingestion/requirements.txt`.
Set `PYTHON` to the interpreter path if it differs from `python`. Run
`node ingestion/benchmark-ranking.mjs --semantic`. The first run downloads
the pinned multilingual MiniLM checkpoint from Hugging Face. For cached runs
set `HF_HUB_OFFLINE=1`. Text is encoded locally.

The semantic ranker uses cosine similarity between roles, field and skills
and each listing's title, field and skills. The hybrid averages cosine and
the baseline score divided by 100. Ties preserve baseline order. Both reuse
the baseline's eligibility rules. Only compare results on the same snapshot.
