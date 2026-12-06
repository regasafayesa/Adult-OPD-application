# Full Application Audit Report

## Audit scope and limitations

This is a read-only review of the current repository state. No application files, database objects, records, policies, or migrations were changed by the audit; the only new file is this report. The worktree already contained numerous modified and untracked files before the report was created, so the audit does not attribute those changes to this review or attempt to revert them.

Repository code and local browser behavior were inspected. The authenticated local UI made read-only requests to render the existing facility-member directory and PICT service data; no individual patient encounters were inspected. No direct live Supabase schema/policy query was made, no migration was applied, and no create/edit/delete/invitation/import operation was performed. Therefore, live migration state, actual RLS behavior, stored-data integrity, production configuration, and the outcome of write operations remain unverified. Dependency vulnerability scanning was not run because it requires an external package registry request.

Severity describes the potential impact in the repository. A finding marked **requires live verification** is not evidence that the production deployment is currently affected.

## 1. Executive Summary

The application has substantial existing safeguards and automated coverage for Ethiopian reporting periods, aggregate/encounter reconciliation, role-aware workflows, and facility scoping. The configured local test suites passed. Browser checks rendered the Dashboard, Facility Members, and PICT pages; the PICT page also fit a narrow viewport without page-level horizontal overflow.

Two high-priority repository findings need attention:

1. `supabase/schema.sql` contains broad role helpers that conflict with the more restrictive migration chain. This is a confirmed repository inconsistency, but whether it affects a live database depends on how that database was provisioned.
2. Monthly tally-sheet import omits a required department value, causing the import validation to reject the generated monthly summaries.

Other findings include an Ethiopian year-1 report-boundary bug, sync errors hidden while offline, incomplete tracking after partial monthly imports, and missing Node runtime pinning. No critical issue or live compromise was confirmed. The live database and production deployment were not inspected.

| No. | Problem | Severity | Affected Area | Recommended Action |
|---:|---|---|---|---|
| 1 | Base `schema.sql` role helpers are broader than later role-restricted migrations | High | Supabase authorization | Make the schema baseline consistent with the migration chain; verify deployed policies |
| 2 | Monthly tally scanner omits required department data | High | Document scanner/import | Supply and validate department before enabling import |
| 3 | Ethiopian reporting year 1 is selectable but has no report bounds | Medium | Calendar/monthly/yearly reports | Support year 1 or reject it consistently in selectors |
| 4 | Shared cloud-sync error is hidden when the browser is offline | Medium | Error handling/shared layout | Show the sync error and offline state together |
| 5 | Partial monthly scanner saves do not update import-history state | Medium | Document scanner/import | Persist partial outcome and remaining review state |
| 6 | Scanner cancel/import leaves the selected browser file and preview URL in state | Low | Privacy/UI cleanup | Clear file and URL state after cancellation/import |
| 7 | Runtime version is not pinned despite a Supabase JS Node >=22 requirement | Medium | Deployment configuration | Declare and align the supported Node version |
| 8 | Settings advertises security/audit logs but states that no audit-log viewer exists | Low | Settings/incomplete feature | Add the viewer or rename the section to avoid implying it exists |
| 9 | Duplicate CSS overrides and Node ESM reparse warnings add maintenance/startup overhead | Low | Styling/tooling | Consolidate CSS and decide on an explicit Node module strategy |

## 2. Overall Application Health

- **Overall:** Functional in the inspected local environment, with strong reporting-focused tests and visible role-aware navigation.
- **Data flow:** Reporting logic combines encounter and registration-book counts and has tests that guard against duplicate aggregation. Database-backed outcomes were not independently validated.
- **Access control:** The frontend scopes facilities and roles, and the migration chain contains restrictive role checks. The checked-in schema baseline is inconsistent with those migrations; deployed access control is unknown until live policies are checked.
- **Calendar:** The regular Ethiopian 21st-to-20th boundaries and year transitions are covered by tests. E.C. year 1 is an uncovered boundary mismatch.
- **UI:** The inspected pages render. Responsive PICT behavior was checked at a narrow viewport; its records table scrolls within its wrapper rather than expanding the document.
- **Operational visibility:** There is no in-app audit-log viewer, and the shared sync error is conditionally suppressed when offline.

## 3. Critical Problems

No critical issue was confirmed from repository evidence. This does not establish that the live database is free of security or data-integrity issues; live RLS, migration state, and records were not inspected.

## 4. High-Priority Problems

### F-01 — Checked-in schema grants broader roles than the migration chain

- **Severity:** High
- **Status:** Confirmed repository mismatch; live deployment impact requires verification.
- **Evidence:** `supabase/schema.sql:317-339` defines `can_manage_facility()` and `can_write_encounters()` broadly; `supabase/schema.sql:387-422` uses those helpers in policies/operations. The later migration `supabase/migrations/20261022_secure_multifacility_onboarding.sql:419-442` restricts management to owners/admins and writes to owner/admin/data-entry roles; its deletion checks at `:936-946` restrict deletion to owners/admins.
- **Expected behavior:** All provisioning paths should enforce the same owner/admin/data-entry/viewer permission model.
- **Actual behavior:** The checked-in schema baseline is more permissive than the subsequent migration definitions. If the baseline is used without the securing migration, lower-privileged roles could receive management/write capabilities that the application intends to deny.
- **Possible consequences:** Excessive facility-member permissions, including unauthorized changes to settings, diagnoses, or encounters.
- **Recommended action:** Treat one provisioning path as canonical; align the schema baseline with the final migration state and document the supported setup procedure. Verify live policies and function definitions before making any deployment change.

### F-02 — Monthly tally scanner imports are rejected because generated summaries omit department

- **Severity:** High
- **Status:** Confirmed in repository code; live import behavior was not exercised.
- **Evidence:** `pages/DocumentScanner.jsx:216-236` constructs a monthly summary without `department`. Validation requires that field at `services/monthlyDiagnosisCounts.mjs:43-44`; the scanner's invalid-summary check prevents the import from proceeding.
- **Expected behavior:** A reviewed monthly tally sheet should produce valid department-scoped summaries and import only after confirmation.
- **Actual behavior:** The generated summary fails the required-field validation, so the monthly scanner import cannot complete through this path.
- **Possible consequences:** Staff cannot import reviewed monthly tally sheets using the scanner, despite being able to enter equivalent summaries through the regular workflow.
- **Recommended action:** Carry the selected/recognized department into each generated summary and add a focused regression test covering the scanner's generated payload through validation.

## 5. Medium-Priority Problems

### F-03 — Ethiopian year 1 is selectable but cannot be reported

- **Severity:** Medium
- **Status:** Confirmed in repository code; historical/live records were not checked.
- **Evidence:** `utils/ethiopianCalendar.js:155-168` can assign a reporting year of 1, but `getEthiopianReportingPeriodBounds` rejects years below 2 at `:216-221`. Monthly/yearly matching then receives no valid bounds (`:235-263`). The monthly year input has no minimum at `pages/MonthlyReport.jsx:104-106`, and the yearly page allows year 1 at `pages/YearlyReport.jsx:115-123`.
- **Expected behavior:** Every selectable year should either map to valid reporting periods or be excluded by the UI.
- **Actual behavior:** Selecting E.C. year 1 can yield empty monthly and yearly results even where matching historical dates exist.
- **Possible consequences:** Historical reporting data for that year may be omitted or appear as no data.
- **Recommended action:** Implement valid year-1 bounds if the year is supported, or enforce a consistent minimum in all selectors and document that historical limitation.

### F-04 — Offline sync errors are hidden by the shared layout

- **Severity:** Medium
- **Status:** Confirmed conditional rendering; actual offline scenario was not simulated.
- **Evidence:** Network errors set `isOnline` false and populate `syncError` in `context/AdultOpdContext.jsx:64-80`. The shared layout renders that error only when `isOnline` is true at `components/common/AdultOpdLayout.jsx:321`.
- **Expected behavior:** A sync failure should remain visible whether the browser is online or offline.
- **Actual behavior:** When a failure is classified as a network/offline error, the global “Cloud sync failed” alert is suppressed.
- **Possible consequences:** Staff may not understand why shared data is stale or unavailable, especially on pages without their own error panel.
- **Recommended action:** Render the error independently of `isOnline` and show a distinct offline indicator; retain page-level error messaging.

### F-05 — Partial monthly scanner saves do not update import-history state

- **Severity:** Medium
- **Status:** Confirmed in code; resulting live history state is unverified.
- **Evidence:** The monthly partial-save branch shows a generic error without updating `imported_entries`, `awaiting_review`, or `extraction_result` at `pages/DocumentScanner.jsx:620-625`. The individual-import flow persists partial-save metadata at `:591-604`.
- **Expected behavior:** Import history should record which entries were saved and which remain unresolved after a partial result.
- **Actual behavior:** The monthly flow does not update the same recovery/review metadata used for individual imports.
- **Possible consequences:** Users may have difficulty determining what was saved and what remains to be reviewed before retrying.
- **Recommended action:** Persist the confirmed partial result and remaining entries in the monthly flow, with an explicit retry/reconciliation state.

### F-06 — Deployment Node runtime is not pinned

- **Severity:** Medium
- **Status:** Confirmed configuration gap; production runtime is unverified.
- **Evidence:** `package.json:17-23` contains scripts but no `engines` declaration. The lockfile metadata reports Supabase JS requires Node `>=22`; Vite 6 supports Node 18/20/22+. `vercel.json` configures Vite build output and SPA rewriting, but does not establish the runtime version.
- **Expected behavior:** Local, CI, and deployment runtimes should meet the installed dependency requirements.
- **Actual behavior:** No repository setting pins Node to a compatible version.
- **Possible consequences:** Install or runtime failure if a deployment environment selects a Node version below the Supabase dependency requirement.
- **Recommended action:** Declare a supported Node version in the repository and align local/CI/Vercel configuration. Confirm the production runtime before deployment.

## 6. Low-Priority Problems

### F-07 — Scanner state retains the local file after cancel/import

- **Severity:** Low
- **Status:** Confirmed browser-state cleanup gap; server-side retention is not established by this finding.
- **Evidence:** `pages/DocumentScanner.jsx:530-549` clears import/extraction state in `cancelImport()` without clearing `file`; `:555-568` does not clear `file`/`fileUrl` after marking a document imported. The object URL cleanup occurs on file change or unmount at `:298-306`.
- **Expected behavior:** Cancelling or finishing an import should discard the selected file and preview state when no longer needed.
- **Actual behavior:** The file reference and preview can remain in component state until replacement or unmount.
- **Possible consequences:** A sensitive uploaded document remains accessible in the open browser page longer than needed.
- **Recommended action:** Clear the file and preview state and revoke the object URL on cancel/import completion. Separately verify any third-party recognition provider's retention terms.

### F-08 — Settings labels an unavailable audit-log viewer

- **Severity:** Low
- **Status:** Confirmed.
- **Evidence:** `pages/Settings.jsx:21` includes a “Security & audit logs” navigation section; `:471-479` explicitly says the application does not currently provide an audit-log viewer.
- **Expected behavior:** Navigation labels should match available features.
- **Actual behavior:** The section is informational only, not a viewer.
- **Possible consequences:** Users may look for an audit-log feature that does not exist.
- **Recommended action:** Implement the viewer if required, otherwise rename the section to describe the current security information.

### F-09 — Styling and Node module-mode warnings create avoidable maintenance overhead

- **Severity:** Low
- **Status:** Confirmed.
- **Evidence:** `AdultOpd.css:3-10,167-230` redefines root theme tokens in multiple screen blocks. `components/common/DiagnosisAutocomplete.css:85-190` repeats similar `@media screen` rules. Configured Node tests emit `MODULE_TYPELESS_PACKAGE_JSON` warnings for ESM-syntax `.js` files and report that Node reparses them as modules.
- **Expected behavior:** Shared styles and module mode should have a clear, consolidated source of truth.
- **Actual behavior:** Repeated overrides make effective styles harder to maintain, and Node incurs a reparse warning during tests.
- **Possible consequences:** Future styling changes may override one another unexpectedly; test startup has avoidable overhead and warning noise.
- **Recommended action:** Consolidate duplicate CSS rules and choose an explicit Node module strategy compatible with the existing application and scripts.

## 7. Database and Supabase Findings

- **Repository schema/migrations:** F-01 is the primary confirmed mismatch. The later migration chain contains role checks more restrictive than the checked-in base schema.
- **Facility access functions:** Static review found facility/member/invitation and PICT write RPCs that take a facility identifier and validate role membership in the migration chain. The PICT data adapter also filters record queries by the selected `facility_id` (`services/pictReportingData.js:39-86`).
- **Live database state:** Not inspected. Whether migrations are applied, whether external SQL changes exist, and what policies/functions are currently deployed are unknown.
- **Integrity checks:** No live primary-key, foreign-key, index, trigger, duplicate, orphan, or record-count query was executed. Repository migrations define the structures; live integrity remains unverified.
- **Backups:** `pages/Settings.jsx` states the app does not create database backups. Backup schedules and restore procedures must be verified in the Supabase project.
- **No destructive operations:** No SQL mutation, migration, or database write was performed.

## 8. Ethiopian Calendar and Reporting Findings

- The shared calendar utility assigns dates to Ethiopian 21st-to-20th periods and handles year transitions (`utils/ethiopianCalendar.js:155-168,216-263`).
- Monthly and yearly report calculations use shared calendar matching (`services/reporting.js:32-39,450-496`); the monthly and yearly pages call those shared services (`pages/MonthlyReport.jsx:317-319`; `pages/YearlyReport.jsx:106-108`).
- The configured tests cover 21st/20th boundaries, Ethiopian year transitions, leap/Pagume behavior, Addis Ababa date handling, inclusive report bounds, and reconciliation of the annual report with monthly periods.
- F-03 is the identified calendar edge case: E.C. year 1 can be selected but cannot obtain report bounds.
- The PICT page uses the shared Ethiopian date conversion/report-period utilities. Its rendered page showed an Ethiopian reporting range and date; no PICT save/edit/delete was attempted.
- No confirmed Gregorian-month-boundary mismatch was found in the reviewed monthly/yearly calculations. Live historical data was not queried.

## 9. Multi-Facility Security Findings

- `AdultOpdApp.jsx:180-256` derives facilities from the signed-in user's memberships and facility settings; facility switching stores a selected authorized facility ID in session storage (`:234-255,374,408`).
- The authorized provider is keyed by facility ID (`AdultOpdApp.jsx:419-436`), causing facility-scoped state to be reloaded when switching.
- The route layer restricts document scanning to owner/admin/data-entry, members to owner/admin, and platform approvals to platform admins (`AdultOpdApp.jsx:480,488-489`). Frontend gating is not a substitute for RLS.
- PICT list/count functions include the selected facility ID in Supabase queries (`services/pictReportingData.js:39-86`), and the member UI calls facility-parameterized RPC wrappers (`services/facilityAccess.js`).
- The migration chain's role restrictions appear aligned with the UI roles; the base-schema mismatch is F-01.
- No alternate-role accounts, cross-facility access attempts, or live RLS policies were tested. Production isolation therefore remains **requires live verification**.

## 10. Reporting and Calculation Inconsistencies

- Tests confirm that encounter and registration-book counts are combined once, department filters are applied to both sources, duplicate aggregate summaries are not counted twice, and yearly totals reconcile with the reporting months.
- Age classification tests cover the four adult OPD age groups and exclude under-five individual encounters from the adult encounter categories; aggregate tests retain under-five categories.
- The monthly reporting/export paths share a tally-row builder. No confirmed report-vs-export calculation mismatch was identified from the reviewed code/tests.
- F-03 is the confirmed boundary inconsistency that can cause empty reports for year 1.
- Live comparison of Dashboard, Patient Records, Monthly Report, Yearly Report, and exported PDFs against production records was not performed. PDF downloads were not generated because the audit was constrained from creating files.
- The software cannot identify overlapping encounters and registration-book totals as duplicate cases; source-level de-duplication remains a facility workflow responsibility, documented in Help Center content.

## 11. UI and Navigation Findings

- Route definitions and role gates are centralized in `AdultOpdApp.jsx:476-490`; sidebar entries are grouped and filtered by role in `components/common/AdultOpdLayout.jsx:10-62,190-220`.
- Browser read-only smoke checks rendered Dashboard, Facility Members, and PICT. Dashboard initially showed the shared loading screen, then rendered after data loading; no persistent blank page was observed. Browser console output showed React Router v7 future-flag warnings, not a page-rendering exception.
- At a narrow PICT viewport, document width equaled viewport width; the records table used its own horizontal scroll container. This did not constitute page-level horizontal overflow.
- F-04 documents the offline sync alert visibility issue. F-08 documents the audit-log navigation/feature mismatch.
- No invitation, member-role, membership-removal, patient, PICT-record, scanner-import, or settings mutation was attempted.

## 12. Performance and Code Quality

- PICT date totals retrieve record IDs in pages of 500 and count them in the browser (`services/pictReportingData.js:69-86`), rather than using a server-side count. This is a small avoidable transfer for high-volume dates; no measured performance problem was established.
- F-09 records repeated global theme overrides and autocomplete media rules.
- Configured test output includes Node module-mode warnings; no assertion failures occurred in the configured suites.
- `package.json` has no lint script or single aggregate test script. Tests are split between `test:catalog` and `test:document-recognition`.
- No dependency vulnerability scan, load test, bundle analysis, or production build was run. No dependency was installed or changed.

## 13. Broken or Incomplete Features

- **Broken:** Monthly tally-sheet scanner import is blocked by F-02.
- **Incomplete recovery state:** Partial monthly scanner saves lack import-history state updates (F-05).
- **Incomplete privacy cleanup:** Selected file/preview state is retained after cancel/import (F-07).
- **Unavailable feature:** Settings' audit-log section is informational rather than a viewer (F-08).
- **Not verified:** PDF generation/export, live invitation acceptance, role changes, member removal, patient create/edit/delete, scanner AI calls, and all live report totals.

## 14. Recommended Fixes

1. Reconcile `supabase/schema.sql` with the final restrictive role definitions in the migration chain. Before deployment, inspect the live policies/functions and record the applied migration state.
2. Add the selected department to monthly scanner-generated summaries, then test validation and confirmed import end-to-end using mocks or a non-production environment.
3. Decide whether E.C. year 1 is supported. If supported, implement its bounds; otherwise enforce the same minimum in all monthly/yearly selectors.
4. Display sync errors independently of online status and distinguish “offline” from “cloud sync failed.”
5. Record partial monthly import outcomes and allow users to resume only unresolved entries.
6. Clear the selected file and revoke its preview URL after cancellation or import completion. Review recognition-provider retention separately.
7. Pin Node to a version satisfying the installed Supabase dependency and align local, CI, and Vercel runtimes.
8. Rename the Settings audit-log section or provide an authorized audit-log viewer.
9. Consolidate duplicate CSS rules and establish an explicit Node module mode after confirming compatibility.
10. In a separate approved test environment, verify RLS isolation, role-specific writes/deletes, invitation lifecycle, PDF parity, and live report totals. Do not apply migrations or use production records as test fixtures.

## 15. Testing Results

| Check | Result | Notes |
|---|---|---|
| `npm.cmd run test:catalog` | Passed: 64 tests, 0 failures | Includes calendar boundaries, aggregate reconciliation, age groups, tally marks, scanner encounter dates, and validation |
| `npm.cmd run test:document-recognition` | Passed: 3 tests, 0 failures | Recognition error mapping |
| Additional PICT/reporting-period/aggregate Node tests | Passed: 19 tests, 0 failures | Includes PICT availability/comparison and reporting-period behavior; overlaps with configured suites |
| `git diff --check` | Passed | No whitespace errors reported |
| Browser smoke check | Rendered | Dashboard, Facility Members, and PICT; no data-changing action performed |
| Narrow PICT viewport check | Passed | No document-level horizontal overflow; table scrolls inside its wrapper |
| Direct ad-hoc `node --test` for three `.test.js` files | Did not reach assertions | Node 24 could not resolve extensionless ES module imports; configured project scripts passed |
| Lint | Not available | No lint script is defined in `package.json` |
| Production build | Not run | A build writes/overwrites `dist`, which conflicts with the instruction not to create or overwrite files |
| `npm audit` / direct Supabase schema-policy checks | Not run | No external registry request or direct live metadata query was performed; browser smoke checks only read data rendered by the app |

The configured project scripts total **67 passing tests**. The additional 19-test command overlaps with configured tests and is reported separately rather than added to that total.

## 16. Files and Database Objects Requiring Attention

### Files

- `supabase/schema.sql:317-339,387-422` — baseline role-helper/policy definitions; reconcile with restrictive migrations.
- `supabase/migrations/20261022_secure_multifacility_onboarding.sql:419-442,936-946` — expected restrictive role behavior; verify deployed.
- `pages/DocumentScanner.jsx:216-236,530-568,591-625` — monthly summary generation, partial-save handling, and browser file cleanup.
- `services/monthlyDiagnosisCounts.mjs:43-44` — required department validation used by scanner import.
- `utils/ethiopianCalendar.js:155-168,216-263` — reporting-period calculation and year-1 bounds.
- `pages/MonthlyReport.jsx:104-106,317-319` and `pages/YearlyReport.jsx:106-123` — report year selection and shared calculation calls.
- `context/AdultOpdContext.jsx:64-80` and `components/common/AdultOpdLayout.jsx:321` — network state and sync-error visibility.
- `package.json:17-23`, lockfile metadata, and `vercel.json` — test/build scripts and runtime pinning.
- `pages/Settings.jsx:21,471-479` — audit-log section label and implementation status.
- `AdultOpd.css:3-10,167-230` and `components/common/DiagnosisAutocomplete.css:85-190` — repeated CSS overrides.

### Database objects

- `can_manage_facility()` and `can_write_encounters()` in `supabase/schema.sql` — ensure role semantics match the migration chain.
- Facility membership, encounter, diagnosis, settings, aggregate-summary, PICT, and document-import RLS policies/functions — verify their deployed definitions and applied migration history in Supabase.
- No live table, record, constraint, trigger, index, policy, or migration state was modified or verified.
