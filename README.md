# OPD Monthly Reporting System

## Deployment status

The app uses Supabase Auth and checks facility membership. Every signed-in
facility member can view and manage that facility's encounters, diagnoses, and
settings. Facility membership and role changes remain operator-only.
Local demo mode is temporary and stores changes only in memory; refresh discards
them. Cloud data does not by itself provide backups or a complete audit history.

**Do not use this deployment for real or identifiable patient data.** Before
using real clinical data, the facility must review and validate the deployed
database schema, row-level security, backups, audit requirements, and applicable
privacy and security requirements. Encounter dates, age, sex, and diagnoses are
sensitive health information even when names are not collected.

## Deploy to Vercel

1. Create or select a Supabase project.
2. In Supabase Auth settings, disable public sign-ups. Create staff accounts
   only through a trusted administrator process.
3. Review `supabase/schema.sql` and apply it **once to a new, empty Supabase
   project only**. Do not run it against an existing database. Follow its
   trusted-operator onboarding instructions to create the first facility and
   owner membership. When the diagnosis table for a facility is empty, the
   app reads the approved diagnosis rows already stored for the facility; an
   empty catalog remains empty until a trusted operator loads the approved
   catalog. Authenticated client users cannot create or modify approved
   diagnosis entries or codes.
   For an existing project, apply
   `supabase/migrations/20261011_all_facility_members_full_access.sql` once in
   the Supabase SQL Editor, followed by
   `supabase/migrations/20261015_facility_member_access.sql`. Apply the updated
   20261015 migration even if an earlier version was already applied; it resets
   diagnosis grants so approved codes cannot be edited by authenticated clients.
   Then apply `supabase/migrations/20261022_secure_multifacility_onboarding.sql`
   to add facility registration, invitations, and platform administration. For
   a new project, apply that 20261022 migration after `supabase/schema.sql`.
   Review and then apply
   `supabase/migrations/20261024_monthly_diagnosis_counts.sql` to create the
   monthly aggregate-count table and its RLS policies. This is an additive
   migration: it does not change or backfill individual encounter rows. The
   migration requires the facility, diagnosis, and authorization helpers from
   the schema and 20261022 migration; inspect the deployed schema before
   applying it to an existing project. It has not been run against Supabase.
   To require a separate facility password for individual and bulk encounter
   deletion, review and apply
   `supabase/migrations/20261116_encounter_delete_password.sql` after the
   facility authorization migration. Owners and administrators can then set
   or change the shared facility password in **Settings**; it must contain at
   least 8 characters. The migration stores only a bcrypt hash, blocks direct
   client-side encounter deletes, and requires the password for every cloud
   encounter deletion. Existing encounters are unchanged.
   To save the default monthly PDF color with the existing facility settings,
   review and apply `supabase/migrations/20261205_settings_pdf_color.sql`
   after the facility settings and authorization schema are in place. This
   additive migration adds one validated color column to the existing
   `facility_settings` table; existing facilities retain the black default.
   To enable atomic bulk correction of existing encounter dates and its
   administrator-visible correction history, review and apply
   `supabase/migrations/20261211_bulk_encounter_date_corrections.sql` after the
   facility authorization schema is in place. The operation updates only the
   selected encounter IDs in one database transaction; date-based monthly,
   daily, and dashboard reporting then reflects the corrected encounter dates.
   Review and apply
   `supabase/migrations/20261205_facility_member_management.sql` after the
   20261022 facility authorization migration. It adds invitation expiration
   for new invitations, protected member-role and directory/activity RPCs,
   and an append-only membership audit log. Existing memberships are not
   modified. Invitations created before this migration have no expiry and
   remain valid.
   Do not rerun the initial schema migration. Facility owners and
   administrators can modify facility settings and membership; other roles
   receive read-only settings access. Encounter access follows the assigned
   facility role and database policies.
4. In the Supabase project API settings, copy the project URL and publishable
   key. Never use a `service_role` key in the browser app.
5. Import this repository into Vercel. The included `vercel.json` configures
   the Vite production build, `dist` output, and SPA rewrites for direct visits
   to app routes.
6. In Vercel **Project Settings → Environment Variables**, add these variables
   for the environments to deploy:

   | Variable | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Supabase project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |

   `VITE_` variables are included in the client bundle. The publishable key is
   intended for client use; database security must come from the reviewed
   grants and row-level security policies. Never add a service-role or other
   privileged secret here.
7. Set the Supabase Auth site URL and allowed redirect URLs to the deployed
   Vercel URL and, if used, the production custom domain. Include the login
   route (for example, `https://your-domain/adult-opd/entry`) in allowed
   redirects so password recovery can return to the application.
8. Deploy and verify sign-in, facility access, and direct navigation to app
   routes. Use synthetic data only.

Vercel builds from the repository root using `npm run build`; dependencies
are installed from the committed `package-lock.json`.

## Local development

Use Node.js 22 or newer. The included `.nvmrc` selects the Node.js 22 line.
To try the interface locally without Supabase, install dependencies and start
Vite. When Supabase is not configured, development builds open in local demo
mode; changes are temporary, are not saved to browser storage, and are not
synced. Use synthetic data only.

```sh
npm ci
npm run dev
```

To use Supabase authentication locally, copy `.env.example` to `.env` and fill
in the Supabase project URL and publishable key. `.env` is excluded from Git;
restart Vite after changing it. To use local demo mode even when Supabase
variables are present, set `VITE_LOCAL_DEMO_MODE=true` in `.env.local`.

To verify the production build locally:

```sh
npm run build
npm run preview
```

## AI document scanner

The **AI Document Scanner** is available to facility owners, administrators,
and data-entry staff in cloud mode. It accepts one JPG, PNG, or PDF at a time
(up to 10 MB), including multi-page PDFs. Staff select whether the document is
an individual registration or a monthly tally, then review and correct all
extracted fields before explicitly importing them through the existing
encounter or monthly aggregate save flows. The scanner does not create
diagnoses, bypass validation, or save automatically. A diagnosis/month already
present in aggregate reporting blocks that tally import for manual
reconciliation.

The original file is held in browser memory and sent to the
`opd-document-extract` Supabase Edge Function; this application does not put
the original in Supabase Storage or the import-history table. The Edge Function
checks the user's bearer token and facility write permission, validates the
file, then sends it to Google's Gemini API using inline PDF/image content and
structured JSON output. It retries temporary provider/network failures up to
three times with jittered backoff and switches to a configured fallback only
after confirming that model supports `generateContent`. Provider requests are
bounded by per-request timeouts and a 135-second total workflow limit. Failed
scans can be retried from the same selected file. The API key and model
configuration are read only from server-side Edge Function secrets and are
never sent to the browser. This does not make the provider a local processor: document content
is disclosed to Google for recognition. Review Google's current data-use terms
and the facility's privacy requirements before uploading documents. Avoid
documents containing names or identifiers. Drafts persist extracted
structured fields in a facility-scoped table so review can resume; after a
successful import, those extracted fields are cleared while metadata and
counts remain in history. Individual encounter dates in scanner imports use
the current date converted to the Ethiopian calendar, not a date extracted
from the source; changing a row's date applies it to that row and all following
rows, and age remains editable in the scanner review. Authorized facility
staff can remove failed, cancelled, or imported document history entries
without deleting any patient or tally records.

For an existing Supabase project, review and apply
`supabase/migrations/20261031_document_imports.sql` after the facility schema
and authorization helpers are installed. Deploy the Edge Function from the
repository root using the Supabase CLI:

```sh
supabase functions deploy opd-document-extract
supabase secrets set GEMINI_API_KEY=your-server-side-key
supabase secrets set GEMINI_PRIMARY_MODEL=gemini-2.5-flash GEMINI_FALLBACK_MODEL=gemini-2.5-flash-lite
supabase secrets set ALLOWED_ORIGINS="https://your-production-domain.vercel.app"
```

To enable removal of imported document history in an existing project, review
and apply `supabase/migrations/20261101_document_import_history_delete.sql`
after the document imports migration. To also allow removal of failed imports,
review and apply
`supabase/migrations/20261102_document_import_history_failed_delete.sql`
after the 20261101 migration. These policies allow authorized staff to delete
only the matching history rows; they do not delete encounters or monthly tally
data. To also allow removal of cancelled imports, review and apply
`supabase/migrations/20261103_document_import_history_cancelled_delete.sql`
after the 20261102 migration.

`SUPABASE_URL` and `SUPABASE_ANON_KEY` are provided to Supabase Edge Functions
by the platform. Set `ALLOWED_ORIGINS` to the exact production Vercel origin
(and any custom domain), without a path. Localhost origins are allowed for
development. For example, use a comma-separated list when allowing more than
one production origin. `GEMINI_API_KEY` is read server-side only. Never put it
in a `VITE_` variable, source control, or browser code. The function limits
uploads to 10 MB and supports PDF, JPEG, and PNG signatures. PDF page
navigation uses the browser's built-in PDF viewer. Handwriting recognition is
probabilistic; confidence and uncertainty markers do not guarantee accuracy,
so staff must compare every row to the source before import.

## Supabase schema and access

The SQL schema creates the facility tables, role policies, and row-level
security rules. It does not seed users, facilities, memberships, or diagnosis
catalog entries. Its opening comments contain the one-time onboarding steps
and explicitly prohibit rerunning it against a non-empty project. Review and
follow those instructions before enabling sign-in for staff.

Signed-in facility data is read from and written to Supabase. The facility ID
comes from the authenticated user's verified membership; database RLS remains
the access boundary. The app can offer an explicit, duplicate-aware import of
legacy browser records, diagnoses, and settings; it does not erase the source
browser data. Only uncoded, unofficial legacy diagnoses can be imported by the
client; code-bearing or approved catalog additions require a trusted operator.
Verify the database operations and configure backups before using clinical data.

Patient entry adds validated encounters to a temporary pending queue. Review,
edit, or remove entries there, then use **Save All to Supabase** to submit
batches of up to 100 encounters per request. Entries remain pending until their
IDs and values are confirmed; an interrupted save is checked against those IDs
before a retry so already-saved encounters are not submitted again.

The **Patient Entry** page also includes a **Registration-book counts** mode
for monthly aggregate counts. Select a diagnosis using the existing catalog
search, choose the reporting year and month, and enter Female and Male values
for the six age groups. Under-five totals are allowed here but are never saved
as individual encounters. Multiple diagnoses can be queued, reviewed, edited,
removed, and batch-saved. On the Monthly Report, aggregate counts are added to
the same diagnosis and sex/age tally cells as individual encounters; Excel,
PDF, and Print use that same merged tally. The database migration is
`supabase/migrations/20261024_monthly_diagnosis_counts.sql`; review it and apply
it in Supabase SQL Editor before saving aggregate counts: open the intended
Supabase project, select **SQL Editor → New query**, paste the entire reviewed
migration file, and select **Run** once. Confirm the query succeeds, then verify
`select to_regclass('public.monthly_diagnosis_counts');` returns
`monthly_diagnosis_counts`. The application does not apply the migration
automatically, and the live Supabase schema must be checked after it is run.

Monthly and yearly reports use Ethiopian reporting periods from the 21st of
the preceding Ethiopian month through the 20th of the selected month. The
yearly report contains the 12 periods Meskerem through Nehase; Nehase 21 and
Pagume dates belong to the following reporting year's Meskerem period. Report
headers and exports show each period's inclusive Ethiopian date range.
Facility owners, administrators, and data-entry users can write these
summaries; viewers can only read them.
Clearing encounters does not delete registration-book summaries. Facility
owners and administrators can clear saved aggregate summaries for a selected
reporting period from Patient Records under Saved aggregate summaries.

The **Hypertension & Diabetes Screening** page stores monthly counts separately
from Adult OPD encounters. Select an Ethiopian reporting month, enter the six
official indicators for Male and Female across the four age groups, then save
the report to the active facility. Enter a non-negative whole-number count for
each age group and sex.
Facility viewers can review saved reports, while owners, administrators, and
data-entry users can save and update them. Apply
`supabase/migrations/20261206_monthly_screening_reports.sql`,
`supabase/migrations/20261207_monthly_screening_counts_only.sql`, and
`supabase/migrations/20261208_monthly_screening_save_rpc_ambiguity.sql` in that
order in the intended Supabase project's SQL Editor. The second migration
removes the old tally-mark column, if present, while preserving numeric counts
and report rows. The third resolves a save-function name ambiguity. The app
does not apply database migrations automatically.

The ESV-1 catalog is shared through `public.official_diagnoses`; facility
custom diagnoses remain isolated in `public.diagnoses`. Authorized facility
members can read both catalogs under the existing RLS policies. The source
contains repeated identical code/name rows, so generation validates every
source entry against the reviewed catalog before deduplicating. It stops if
there are mismatched names, missing codes, or conflicting database IDs/codes.

Generate and review the insert-only SQL seed, then run it in the Supabase SQL
Editor as a trusted database operator. It never changes or deletes existing
rows and does not target a facility ID.

```powershell
node .\scripts\generate-shared-esv1-import.mjs .\supabase\seed_official_diagnoses.sql
```

Review the generated SQL before running it. After it succeeds, reload the app;
the shared ESV-1 entries will be searchable in every authorized facility.
