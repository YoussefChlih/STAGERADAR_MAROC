# StageRadar Maroc — Agent B integration handoff

## Scope and architecture decision

The reviewed MVP is a Vite/React single-page application. The browser signs in with Supabase Auth, reads verified catalog rows via the Data API, invokes a pure ranking function, and saves bookmarks under row-level security. Ingestion is a separate trusted producer. The checked-in schema below assumes setup.sql followed by 002_review.sql. Deployment of either script to a hosted project has not been verified.

The initial implementation chose a small client-rendered scaffold for the signed-in journey. Next.js App Router was in the plan; the switch was an implementation decision without a recorded comparison or approval. Keep Vite for this milestone if App Router is negotiable. Reopen the decision before building public, indexable listing pages or a server-rendered authenticated experience. Neither ranking nor ingestion depends on Vite. Moving the UI later would involve routing, rendering boundaries, environment variables and auth/session tests. A scheduled ingestion worker needs its own execution environment under either frontend framework.

## Database and ownership

| Relation | Columns and relationship |
|---|---|
| auth.users | Supabase-managed identity. Parent of profiles, bookmarks and admin membership. |
| public.profiles | user_id uuid PK/FK → auth.users.id. university, field, degree, skills, roles, locations are required text. cv_path is nullable text. At most one profile per user. |
| public.saved | user_id uuid FK → auth.users.id and internship_id uuid FK → internships.id form the composite PK. Owner can insert bookmarks for verified listings and remove their own. |
| stageradar_private.admins | user_id uuid PK/FK → auth.users.id. Membership managed by the database operator. The is_admin() helper checks the current authenticated identity. |
| storage.objects in cvs | Private PDF object at <user UUID>/cv.pdf. The profile stores the path by convention and constraint, without an object FK. Bucket limit 5 MiB. CVs and profiles are outside ingestion scope. |

All listed application foreign keys cascade on deletion. Updating a listing in place preserves its bookmarks. Catalog withdrawal is an update clearing verified_at.

## public.internships and ingestion JSON

| Field | PostgreSQL | Producer rule |
|---|---|---|
| id | uuid PK, default gen_random_uuid() | Omit on insert. Retain the returned ID for subsequent edits. |
| title | text NOT NULL | Trimmed nonblank title from the posting. |
| city | text NOT NULL | One source-supported city label. Route ambiguous records to review. |
| field | text NOT NULL | One source-supported field of study or discipline. |
| skills | text[] NOT NULL DEFAULT '{}' | Send an array of trimmed nonblank labels. Use [] when none are specified. |
| deadline | date, nullable | Real calendar date YYYY-MM-DD. Explicit null when unknown. |
| source | text NOT NULL | Identifiable publisher or employer supplying the record. |
| source_url | text, nullable | Prefer a canonical HTTPS posting URL. Required for publication. |
| verified_at | timestamptz, nullable | Leave null on ingestion. Set only after source verification. |

Fixture only, for local contract tests:

~~~json
{
  "title": "Fixture internship",
  "city": "Rabat",
  "field": "Informatique",
  "skills": ["SQL", "Python"],
  "deadline": null,
  "source": "Fictional test fixture",
  "source_url": "https://example.org/fixtures/1",
  "verified_at": null
}
~~~

The insert contract is narrower than the read model. model.ts validListing expects a nonblank id and an explicit deadline; it checks dates and links but does not establish authenticity or publication status. For ingestion, validate the draft before insert, then validate the returned row against the read contract. Preserve unknowns. Quarantine rows missing required facts. Keep raw text, extraction evidence, model confidence and embedding data in Agent B's own processing artifacts. The table has no columns for these, employer identity, or description.

## Skill and matching contract

Profile skills, roles and locations are text split on commas, semicolons or newlines. Listing skills are already an array. normalize applies Unicode NFD, strips U+0300–U+036F combining marks, trims and lowercases. It preserves punctuation and internal whitespace. C++, C# and C are distinct. There is no stemming, translation or synonym expansion. Deduplicate by normalized key while retaining human-readable labels. The current ranker keeps the last spelling for a duplicate in the first key's position. If NLP maps aliases, keep a versioned vocabulary in the producer and test its output against actual profile terms. A synonym applied only to listings can reduce matches.

Call rank(profile, listings, today, includeExpired=false) from model.ts. today is YYYY-MM-DD in Africa/Casablanca. Output copies each valid listing and adds matching: string[], missing: string[], score: number, reason: string. The UI supplies verified live rows or explicitly fictional demo rows. rank itself does not filter verified_at. It excludes deadlines before today by default, admits today and null, and can include expired saved offers.

Score = Math.round(50 × matched unique skills / max(1, unique required skills) + 25 × role + 15 × city + 10 × field). Role is 1 if any normalized preferred role is a substring of the normalized title. City and field use normalized equality. Other flags are 0. An empty skill list earns zero skill points. Two of three required skills plus a matching role and city gives 73 with a different field. Ties use normalized title ascending then ID ascending, using JavaScript string comparisons. University, degree and CV contents are outside this formula. Candidate NLP rankings can be compared offline against this baseline using synthetic profiles; replacing the live scorer requires an explicit interface decision.

## Authorized writes and retry behavior

1. Parse and validate source-backed records offline. Send drafts only. Keep fixtures out of the live catalog. Missing optional deadlines remain null. Expired records need no fabricated extension.
2. Use a trusted worker with a project URL, publishable key and authenticated session for an operator-provisioned catalog admin. A publishable key alone cannot write. Keep worker credentials outside the frontend and its VITE_ variables. Catalog administration needs no access to students' CVs.
3. With an authenticated supabase-js client call client.from("internships").insert(draft).select().single(). Inspect error before consuming data. There is no project-specific ingestion API or RPC. An equivalent authenticated PostgREST client may be used.
4. The linked-row unique index folds the hostname to lowercase, ignores fragments and strips trailing slashes from the remaining URL expression. It preserves path case and query parameters. Use the SQL expression in 002_review.sql as authority. Use HTTPS, a DNS host and a slash before any query; the database accepts a narrower character set than the browser URL parser. Strip known tracking parameters while preserving posting IDs. Unlinked drafts use lower(trim(title)), lower(trim(city)), lower(trim(source)) and deadline (null treated as infinity). Cross-publisher syndication needs separate review.
5. For SQLSTATE 23505, reconcile the canonical posting with the existing row or flag it for review. The URL uniqueness rule is a partial expression index. A plain upsert on source_url is unsupported. Update a known UUID in place after checking identity. On materially changed verified facts, clear verified_at in the same update and request review. Never overwrite an existing verified record merely because an insert was retried.
6. An authorized reviewer checks the source URL, facts and deadline and sets verified_at to a timestamp with time zone. The app picks up published rows on its next catalog load. Student sessions can read verified listings. Admins can read drafts. Verify retry, withdrawal, provenance and stable IDs on controlled fixtures before any hosted run.

## Ownership and integration checks

Agent B should place new producer code and fixtures in a separate ingestion/ directory when implementation is authorized. Treat the existing UI (src.tsx, Workspace.tsx, index.html, style.css), shared types and scoring (model.ts), client.ts, sample.ts, supabase/*.sql, root package manifests, TypeScript/Vite/Vercel configs, environment template and current test suites as read-only integration boundaries. Import the ranker or use reference fixtures. Coordinate changes to these contracts with the app owner first.

The web project uses Node 24.x, npm ci and its checked-in lockfile. npm test covers scoring and local PostgreSQL policy behavior. npm run build checks strict TypeScript and bundles the UI. npm run test:browser exercises mocked auth and demo bookmarks with Playwright. No NLP model, external collection service, scheduler or paid dependency is required by the current interface. Local passing tests do not establish hosted auth, Storage or deployment readiness.
