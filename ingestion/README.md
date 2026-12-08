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
