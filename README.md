# StageRadar Maroc

Students create a private profile, optionally attach a PDF, discover internships with an explanation of their match, and bookmark offers. The local demo uses four fictional listings. Its data stays in browser local storage. Authenticated users see administrator-verified database records. A CV is a private attachment; skills are entered manually.

## Local review

Use Node.js 24 and npm. Run `npm ci`, `npm test`, and `npm run build`. Run `npm run dev` for a local preview. Leaving both Supabase variables unset enables the demo homepage. For browser checks run `npx playwright install chromium` and `npm run test:browser`. On Windows with Edge installed, set `$env:PLAYWRIGHT_CHANNEL='msedge'` before running the browser check.

## Connect Supabase

1. Create a Supabase staging project you control. Open SQL Editor as the project operator. For a new project run the entire contents of `supabase/setup.sql`, then `supabase/002_review.sql`. Each script is transactional and is intended to run once. If the original setup has already run, apply only 002. Back up existing data before migration. Conflicting source identities cause the migration to roll back. Review those rows and their bookmark references before merging any records.
2. The migration makes existing listings drafts. Review pre-existing data, correct invalid CV references or listing fields, then run `alter table public.internships validate constraint valid_listing;` and `alter table public.profiles validate constraint owner_cv;`. Check Storage → Buckets → cvs is private, PDF-only, maximum 5 MiB. Keep stageradar_private outside the Data API exposed schemas. Check existing policies if sharing this project with another application.
3. Under Authentication → Sign In / Providers enable Email, enable new signups and email confirmation. Configure SMTP delivery to the addresses used for testing. Under URL Configuration set the Site URL to your staging origin and explicitly allow your local development and staging callback URLs.
4. Under Project Settings → API Keys copy the **publishable** key starting with sb_publishable_. Copy the project URL from Connect. Copy .env.example to .env.local and set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Restart Vite. The client needs only these two public values.
5. Create and confirm an administrator account. Find its UUID in Authentication → Users. In SQL Editor run `insert into stageradar_private.admins(user_id) values ('<admin-user-uuid>'::uuid);`. Revoke membership by deleting that UUID from the same table. Never grant clients write access to this table. Database owners can also curate through SQL Editor.
6. Enter authentic listings as drafts. Supply title, city, field, skills (an empty array is valid), source name, and a canonical HTTPS posting URL without tracking parameters. Use NULL for an unknown deadline. Check the source, deadline and details before setting verified_at to now(). Set verified_at back to NULL to withdraw a listing. Two sources can syndicate the same offer under different URLs; review these manually. Fictional demo records live only in sample.ts.

## Verify before deploying to production

- Use two confirmed student accounts in different browser profiles. Test email confirmation, invalid password, login, refresh, logout and re-login. Create different profiles and bookmarks. Verify that each account retains only its own data.
- With each student's authenticated Supabase client and publishable key, query the other user's profile and saved records by UUID. Expect no visible rows. Attempt to insert another user's profile/bookmark and edit another person's profile. Expect rejection or zero changed rows. Check resulting state as the owner.
- Upload and replace a PDF under 5 MiB. With the owner session download the object from cvs at USER_UUID/cv.pdf. Try the same download, signed URL generation and overwrite from the other account, then try an anonymous download. Verify denial and check the owner's bytes after the attempted overwrite. Test an oversized file and a non-PDF.
- Using student credentials, attempt to create, update and delete a controlled staging listing. Verify no database change. Repeat as the designated administrator and verify all three operations. Verify drafts stay hidden and publication reaches a second student. Keep test fixtures in staging.
- Check recommendations on the deadline and after it, restore bookmarked offers after login, check unknown deadlines, and confirm expired bookmarks display their status.

## Vercel

Use the repository root as Root Directory, the Vite preset, Node 24.x, install command npm ci, build command npm run build and output directory dist. Set the two public variables separately in Preview and Production. Point Preview at staging. Deploy a preview from your reviewed working tree with the Vercel CLI (`vercel`) or your chosen repository workflow. Add its exact origin in Supabase Auth URL Configuration and run the checks above on that HTTPS origin. Configure the production Supabase project separately using the same steps and the final production Site URL. Deploy to production only after staging acceptance and repeat the account and private storage checks there.

## Ranking and limits

Skills contribute up to 50 points, role 25, city 15 and field 10. Skill matches ignore accents and case, repeated requirements count once, and equal scores sort by normalized title then stable listing ID. The Casablanca calendar date determines expiry. University, degree and uploaded PDF contents do not affect the score. Matching uses supplied text and can miss synonyms. The database enforces ownership and source identity. PDF MIME and browser header checks do not establish that every uploaded byte is safe. The local SQL test uses PostgreSQL through PGlite with stand-ins for Supabase Auth and Storage metadata. Browser authentication tests use simulated service responses.
