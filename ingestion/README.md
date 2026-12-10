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
