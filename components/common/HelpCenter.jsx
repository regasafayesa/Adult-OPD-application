import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Compass,
  Database,
  GraduationCap,
  HeartPulse,
  LifeBuoy,
  Mail,
  Search,
  ScanText,
  Settings2,
  ShieldCheck,
  Stethoscope,
  UsersRound,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  MONTHLY_DIAGNOSIS_AGE_GROUPS,
} from '../../services/monthlyDiagnosisCounts.mjs';
import { useAdultOpd } from '../../context/AdultOpdContext.jsx';

const HELP_TOPICS = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    category: 'Getting started',
    summary: 'A monthly snapshot of facility OPD activity.',
    keywords: 'overview month year total male female age groups diagnoses trend demo',
    path: '/adult-opd',
    sections: [
      {
        title: 'Choose a period and read the overview',
        steps: [
          'Use Year and Month at the top to select the reporting period. The dashboard initially uses the current month and the facility reporting year when available.',
          'Review Total, Male, Female, and age-group cards. The dashboard totals combine eligible individual encounters with registration-book counts saved for the selected month.',
          'Use the charts to compare cases by age group, sex, diagnosis, and month. The diagnosis chart shows up to eight diagnoses.',
        ],
        note: 'If registration-book counts cannot load, an alert explains that dashboard totals include individual encounters only. Resolve the cloud data issue before treating those totals as complete.',
      },
      {
        title: 'Demo data',
        paragraphs: [
          'Authorized staff can load labelled demo encounters or clear demo encounters. Demo records are clearly marked and should not be treated as real facility data.',
          'Clearing demo encounters does not clear registration-book summaries. Manage those separately in Patient Records under Saved aggregate summaries.',
        ],
      },
    ],
  },
  {
    id: 'patient-entry',
    title: 'Patient Entry',
    category: 'Entering data',
    summary: 'Record one eligible OPD encounter at a time without personal identifiers.',
    keywords: 'new encounter date age years sex diagnosis autocomplete save pending queue cloud batch',
    path: '/adult-opd/entry',
    sections: [
      {
        title: 'Enter an encounter',
        steps: [
          'Open Patient Entry and enter the date of the visit.',
          'Enter age as a whole number of years, select Male or Female, and select a diagnosis from the suggested diagnosis list.',
          'Review Automatic classification. It shows the calculated age group, OPD category, and whether the encounter is included in the OPD report.',
          'For a new encounter, choose Add to pending queue. Check the pending list, correct any flagged items, then choose Save All to the cloud.',
          'Wait for the confirmation. If the save is uncertain or incomplete, keep the pending entries and follow the on-screen message before retrying.',
        ],
        note: 'Do not enter patient names or other identifiers. Patient Entry requires an age of at least 5 years. Use the registration-book aggregate workflow for the under-five report age bands.',
      },
      {
        title: 'Correct an existing encounter',
        steps: [
          'Open Patient Records and choose Edit on the encounter.',
          'Correct the date, age, sex, or diagnosis and save the changes.',
          'Confirm the success message. The report is recalculated from the corrected encounter.',
        ],
        paragraphs: [
          'The queue is for new encounters. Editing an existing encounter saves that record directly rather than adding a second copy to the queue.',
        ],
      },
    ],
  },
  {
    id: 'patient-records',
    title: 'Patient Records',
    category: 'Entering data',
    summary: 'Find, review, edit, or—when authorized—delete individual encounters.',
    keywords: 'filter search date month year sex age diagnosis opd category status view edit delete',
    path: '/adult-opd/records',
    sections: [
      {
        title: 'Find records',
        steps: [
          'Open Filters and use any combination of text, date, month, year, sex, age group, diagnosis, OPD category, and reporting-status filters.',
          'Choose Clear all filters to return to the full facility list.',
          'Choose View to inspect an encounter’s date, age, classification, sex, diagnosis, reporting period, and inclusion status.',
        ],
        note: 'In a signed-in facility workspace, the records list is searched in the cloud. A search or connection error is shown above the table; an empty result alone does not prove that the facility has no records.',
      },
      {
        title: 'Edit and delete',
        paragraphs: [
          'Staff who can write encounters can edit records. Facility owners and admins can delete them after confirming the action. Deleting an encounter changes report totals; it does not delete registration-book summaries.',
          'Records contain encounter details, not patient names or personal identifiers. The DEMO label identifies demo encounters.',
        ],
      },
    ],
  },
  {
    id: 'diagnoses',
    title: 'Diagnosis Management',
    category: 'Managing the facility',
    summary: 'Search the diagnosis catalog used by encounter entry and aggregate reporting.',
    keywords: 'diagnosis catalog search add edit disable enable official facility code active',
    path: '/adult-opd/diagnoses',
    sections: [
      {
        title: 'Search and maintain diagnoses',
        steps: [
          'Search by diagnosis name or code to find a catalog entry.',
          'Owners and admins can add a facility diagnosis, edit facility-created diagnosis names, and enable or disable facility diagnoses.',
          'Use active diagnoses when entering encounters or registration-book counts. A disabled diagnosis is not selectable for new counts.',
        ],
        note: 'The catalog includes approved entries and facility diagnoses. Facility-created entries are not represented as an official Ministry of Health diagnosis list. Do not disable or rename a diagnosis without checking the effect on local reporting practice.',
      },
    ],
  },
  {
    id: 'monthly-report',
    title: 'Monthly OPD Report',
    category: 'Reports',
    summary: 'Detailed guide to the monthly ICT tally sheet, its counts, and its checks.',
    keywords: 'tutorial ICT tally sheet reporting month year female male age group age categories under one 12 59 months 5 14 15 29 30 64 65 tally marks numerical diagnosis total grand total aggregate encounter registration book combine double count double counting duplicate missing incomplete inconsistent export excel pdf print',
    path: '/adult-opd/monthly',
    featured: true,
    sections: [
      {
        title: '1. Select the reporting month and year',
        steps: [
          'Open Monthly Report. The initial year is the facility reporting year when set (otherwise the current year); the initial month is the current month.',
          'Select the reporting Year and Month in the toolbar. The displayed ICT sheet and its calculated totals update for that period.',
          'Before exporting, verify the month and year printed in the report heading against the facility register.',
        ],
      },
      {
        title: '2. Understand the age columns',
        paragraphs: [
          'The sheet has six age columns under each sex. Age bands are mutually exclusive: each case belongs in one band only.',
        ],
        table: {
          headers: ['Report column', 'Age range / reporting source'],
          rows: MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key, label }) => [
            label,
            key === 'below1'
              ? 'Younger than 12 months; supplied by registration-book aggregates'
              : key === 'months12To59'
                ? '12 to younger than 60 months; supplied by registration-book aggregates'
                : `${label}; classified from individual encounters or entered as an aggregate`,
          ]),
        },
        note: 'Patient Entry records age in whole years and requires age 5 or older; the individual OPD report includes ages 5 and above (5–14, 15–29, 30–64, and 65+). Any pre-existing or imported record under age 5 is outside the individual OPD categories and is excluded from this report. Use the Registration-book counts mode in Patient Entry to supply the Below 1 year and 12–59 months columns from the registration book.',
      },
      {
        title: '3. How individual encounters contribute',
        paragraphs: [
          'A saved encounter contributes one case to its reporting month (based on its visit date), diagnosis, sex, and automatically classified age group when the age is 5 or older. Multiple visits are counted as multiple encounters; this is a visit count, not a unique-person count.',
          'Patient Entry does not accept ages below 5. If a pre-existing or imported record under 5 appears in Patient Records, it is outside the individual OPD reporting age groups and does not contribute to the monthly OPD tally sheet.',
        ],
      },
      {
        title: '4. How registration-book aggregates contribute',
        steps: [
          'Open Patient Entry and select Registration-book counts. Choose the reporting month and year, then select an active diagnosis.',
          'Choose one age band and sex, enter the number of cases from the month’s registration-book summary, then add it to the pending queue.',
          'Repeat for each diagnosis, age band, and sex with cases. Review the pending counts and select Save All. Confirm the saved summaries appear for the selected period.',
          'If you enter an optional Registration-book total, compare it with the sum of all age/sex counts for that diagnosis. A difference must be reviewed and explicitly confirmed before saving; the optional total is a check value, not an extra report count.',
        ],
        note: 'Aggregate counts are monthly numbers, not named or individually identifiable encounters. They are the route for reporting the two under-five age bands, and can also represent cases maintained as a registration-book summary.',
      },
      {
        title: '5. How the report combines sources—avoid double-counting',
        paragraphs: [
          'For each diagnosis, sex, and age band, the report adds eligible saved individual encounter counts to the saved registration-book bucket for the same diagnosis, sex, age band, month, and year. It does not match people or visits between sources.',
          'Decide locally which source is authoritative for each case. If the same visit is entered as an individual encounter and also included in an aggregate count, both values are added and the result is double-counted. The software cannot detect or remove that overlap. Never copy an already-entered encounter into a book aggregate for the same reporting total.',
          'For under-five bands, individual encounters are excluded, so those report columns are supplied by aggregates. For ages 5+, use either the encounter source or the aggregate source for a case—not both.',
        ],
        table: {
          headers: ['Example, one diagnosis and month', 'Cases'],
          rows: [
            ['Eligible saved encounters (age 5+)', '8'],
            ['Registration-book count for other cases (same diagnosis)', '3'],
            ['Combined report total, if the groups do not overlap', '11'],
            ['If those 3 were already among the 8 encounters', '11 (incorrect; the 3 are counted twice)'],
          ],
        },
      },
      {
        title: '6. Female, Male, tally marks, and numerical counts',
        paragraphs: [
          'The sheet groups columns first by Male and Female, then by age band. Each saved encounter or aggregate count is assigned to its selected sex; Female and Male values are not inferred from other fields.',
          'The Tally cell is a visual rendering of the numerical count. Each stroke represents one case; groups of five are drawn as four strokes crossed by a fifth. The adjacent Count cell shows the actual integer. A blank count cell represents zero/no cases for that diagnosis and bucket.',
          'For a bucket with 12 cases, for example, the Count is 12 and the Tally shows two groups of five plus two strokes. The tally is not a separate value to enter or add.',
        ],
      },
      {
        title: '7. Diagnosis totals and the grand total',
        paragraphs: [
          'A computed diagnosis subtotal is the sum of that diagnosis’s Male and Female counts across the six age bands. The Monthly ICT sheet displays each age/sex bucket as a tally and a number; it does not add a separate diagnosis-subtotal column.',
          'When diagnosis codes or catalog IDs identify the same diagnosis in both sources, their counts are shown on the same row. Similar display names with different diagnosis identities remain separate.',
          'The monthly grand total is the sum of all diagnosis bucket counts for the selected month, after combining the two sources. The Monthly ICT sheet does not print a separate grand-total row; the Dashboard and Yearly Report show combined totals derived from the same reporting values.',
          'Diagnosis rows are sorted by combined case count (largest first), then by diagnosis name. Where a diagnosis has a recognized code, the report displays the code and name. The asterisk marks rows that include registration-book aggregate counts.',
        ],
      },
      {
        title: '8. Check for missing, incomplete, or inconsistent data',
        steps: [
          'Confirm the selected reporting month and year and the facility name/location in Settings.',
          'Compare saved encounters for that period in Patient Records with source registers. Review date, diagnosis, sex, age, and the inclusion status; correct entry errors at the source record.',
          'In Patient Entry under Registration-book counts, confirm that required diagnosis, sex, and age-band counts were queued and saved. Review optional book-total discrepancies, notes, save errors, and saved summaries.',
          'Review any Calculation warning above the report. It indicates that a consistency check found that individual encounter age-group, diagnosis, sex, or overall subtotals do not reconcile.',
          'If the report says aggregate counts could not load, treat the displayed result as incomplete: the page explicitly indicates when only individual encounters are available.',
          'Investigate missing diagnosis rows, unexpected zeros, abrupt changes, and duplicate cases by comparing the underlying records and registration book. A report cannot identify cases that were never entered or automatically detect overlap between its two sources.',
        ],
        note: 'A warning is a prompt to investigate, not an automatic correction. Resolve the source data or cloud issue, then review the report again.',
      },
      {
        title: '9. Export and print the monthly sheet',
        steps: [
          'Choose Excel to download a spreadsheet, PDF to download a PDF, or Print to open the browser print dialog.',
          'Check the report period and facility heading before sharing or filing the output. Use the print dialog’s destination and page settings to print or save to PDF.',
          'If export fails, read the error displayed above the report and retry after resolving the reported issue. Keep the report on screen for review in the meantime.',
        ],
      },
    ],
  },
  {
    id: 'aggregate-counts',
    title: 'Aggregate Registration Counts',
    category: 'Entering data',
    summary: 'Enter monthly registration-book totals by diagnosis, age band, and sex.',
    keywords: 'aggregate registration book monthly counts diagnosis age sex cases pending queue save edit discrepancy total notes delete clear',
    path: '/adult-opd/entry',
    sections: [
      {
        title: 'Enter and save counts',
        steps: [
          'Set the reporting year and month, select an active diagnosis, choose an age group and sex, and enter a non-negative whole-number case count.',
          'Add the count to the pending queue. Repeat for each required diagnosis/age/sex bucket; repeated pending entries for the same bucket replace the pending value.',
          'Review Pending counts and use Save All. Confirm that the summaries appear under Saved aggregate summaries in Patient Records for the reporting period.',
          'Use Edit count to correct a saved bucket. Owners and admins can clear saved summaries for a selected month in Patient Records under Saved aggregate summaries; this does not change individual encounters.',
        ],
        note: 'The optional registration-book total is compared with the sum of entered buckets for the diagnosis. If they differ, review the source and confirm the discrepancy. Notes/source reference are optional. The comparison total itself is not added to report calculations.',
      },
      {
        title: 'How this differs from Patient Entry',
        paragraphs: [
          'Individual patient mode stores one record per visit with a date, age in years, sex, and diagnosis. Registration-book counts mode stores a monthly count for a diagnosis, age band, and sex, without one record per person.',
          'Use one source per case in the monthly report. Combined reports add the eligible encounters and saved aggregate buckets; they do not reconcile or de-duplicate the same case entered in both.',
        ],
      },
    ],
  },
  {
    id: 'document-scanner',
    title: 'AI Document Scanner',
    category: 'Entering data',
    summary: 'Recognize encounter or monthly tally documents, verify every field, then import confirmed data.',
    keywords: 'AI scanner document upload JPG PNG PDF recognize extract import draft history individual patient registration monthly tally sheet OCR confidence duplicate review cloud',
    path: '/adult-opd/document-scanner',
    sections: [
      {
        title: 'Upload a document',
        steps: [
          'The scanner is available to authorized facility staff in cloud mode. Choose the department and Individual Patient Registration or Monthly OPD Tally Sheet before selecting a file.',
          'Upload a JPG, PNG, or PDF up to 10 MB, then choose Upload and recognize. Wait for processing to finish.',
          'Check the source preview against the extracted fields. Recognition can be uncertain, so correct every date, age, sex, diagnosis, and count that does not match the document.',
        ],
        note: 'Do not import directly from the recognition result. No encounter or aggregate data is imported until you complete the review and confirm.',
      },
      {
        title: 'Review and import encounters',
        steps: [
          'For individual registrations, verify each encounter row and choose an active diagnosis. Add a missing row or remove an incorrect one.',
          'Correct invalid fields before importing. If potential duplicates are listed, compare them with Patient Records and confirm only if you intend to import them.',
          'Check for a matching saved tally summary for the same department and Ethiopian reporting period. Reports add individual encounters and aggregate counts, so do not import the same visits through both sources.',
          'Confirm that you reviewed the source, then choose Accept and Import. Saved rows are marked and excluded from retries; resolve any partial-save message before continuing.',
        ],
      },
      {
        title: 'Review and import monthly tally sheets',
        steps: [
          'Select the reporting month and year, then verify the diagnosis and each Female/Male age-band count against the source sheet.',
          'Correct invalid rows and review any difference between a registration-book total and the sum of its age/sex counts. Reconcile a matching saved diagnosis and month in Patient Entry under Registration-book counts before import.',
          'Check for individual encounters already saved for the same department, reporting period, and diagnosis. Reports add the two sources; confirm only when the tally does not repeat those visits.',
          'Confirm that you reviewed the source, then choose Accept and Import. Wait for the saved confirmation.',
        ],
        note: 'Monthly tally imports create registration-book summaries. They are combined with eligible individual encounters in reports, so do not import the same cases through both sources.',
      },
      {
        title: 'Save drafts and review import history',
        paragraphs: [
          'Choose Save as Draft to continue reviewing later. Resume review from Document Import History; the original uploaded scan is not retained, so reopen the draft with its original file to view the source again.',
          'History records document metadata and draft extraction, not the original scan. Removing an import-history entry does not delete encounters or tally summaries that were already imported.',
        ],
      },
    ],
  },
  {
    id: 'yearly-report',
    title: 'Yearly Report',
    category: 'Reports',
    summary: 'Review combined monthly, age-group, and diagnosis totals for a selected year.',
    keywords: 'year annual months totals age diagnosis trends excel print combined',
    path: '/adult-opd/yearly',
    sections: [
      {
        title: 'Review a year',
        steps: [
          'Set the Year. The page shows combined totals for each month, a year total, combined counts by the six age bands, and yearly diagnosis statistics.',
          'Use Show combined diagnosis trends by month to show or hide the monthly diagnosis table.',
          'Check for calculation warnings or a notice that registration-book summaries could not load before relying on the totals.',
          'Choose Excel to export or Print to open the browser print dialog.',
        ],
        note: 'Yearly totals sum the monthly combined results. The same source separation and no-double-counting guidance as the Monthly OPD Report applies.',
      },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    category: 'Managing the facility',
    summary: 'Maintain facility details, report appearance, and preferences.',
    keywords: 'facility details health center region zone woreda reporting year responsible person position pdf color black save settings appearance',
    path: '/adult-opd/settings',
    sections: [
      {
        title: 'Facility details',
        steps: [
          'Owners and admins can update the facility name, location, responsible person, reporting year, and available reporting preferences.',
          'Choose Save and wait for the saved confirmation. Facility details appear in report headings and sign-off where applicable.',
        ],
        note: 'Other roles see facility settings as read-only. The reporting year provides the default year in reporting screens; it does not prevent selecting another year.',
      },
      {
        title: 'Report appearance and preferences',
        paragraphs: [
          'Administrators can choose the monthly PDF report color. Black is the default. Review the report preview and exported PDF before distributing it.',
          'Available options depend on the facility configuration. A setting that is read-only for your role must be changed by an owner or admin.',
        ],
      },
      {
        title: 'Other Settings actions',
        paragraphs: [
          'In cloud mode, owners and admins can review and explicitly import legacy encounters and diagnoses from the current browser. Review the confirmation first: the operation sends selected legacy patient data to the cloud, keeps the original browser data, and reports duplicates, conflicts, and failures.',
          'Demo data and clear-all-encounter actions are separate from registration-book summaries. Clearing encounters does not clear the aggregate summaries for any month.',
        ],
      },
    ],
  },
  {
    id: 'facility-management',
    title: 'Facility Management',
    category: 'Managing the facility',
    summary: 'Manage facility membership or switch between facilities where authorized.',
    keywords: 'facility members invitations invite remove revoke multiple active facility switch platform approvals',
    sections: [
      {
        title: 'Facility members and invitations',
        steps: [
          'Owners and admins can open Facility Members to review members, invitation status, membership details, and available activity.',
          'Enter a staff email, choose an available role, and invite them. The staff member must sign in or create a verified account with that invited email and accept the invitation.',
          'New invitations expire after seven days. Owners and admins can cancel pending invitations; review the status before sending another invitation.',
          'Owners/admins can change eligible member roles, deactivate or reactivate membership where supported, and remove facility membership after confirmation.',
        ],
        note: 'Admins can manage data-entry and viewer roles but cannot grant owner privileges. The last facility owner cannot be removed or demoted. Removing facility membership does not delete the person’s account or access to another facility.',
      },
      {
        title: 'Membership activity',
        paragraphs: [
          'Authorized administrators can review recorded membership and permission changes. The activity panel shows available audit events only; it is not a complete history of every action or clinical record change.',
        ],
      },
      {
        title: 'Multiple facilities and platform approvals',
        paragraphs: [
          'If your account belongs to more than one facility, choose the active facility in the application header. Reports and records then belong to that selected facility.',
          'Platform approvals are a separate route shown only to platform administrators. Facility registration and approvals are not ordinary facility-member controls.',
          'The Platform Approval Access Requests tab lists existing facility invitations for review; it does not approve or change those invitations. Facility registration documents are not collected by the current registration form.',
        ],
      },
    ],
  },
  {
    id: 'roles',
    title: 'User Roles and Access',
    category: 'Managing the facility',
    summary: 'Understand the facility roles and the controls they expose.',
    keywords: 'owner admin data_entry viewer permission access read only invite manage diagnose edit delete reports',
    sections: [
      {
        title: 'Facility roles',
        table: {
          headers: ['Role', 'What the application allows'],
          rows: [
            ['Owner', 'Manage facility settings and facility members; write encounters and registration-book counts; manage diagnoses.'],
            ['Admin', 'Manage facility settings and facility members; write encounters and registration-book counts; manage diagnoses.'],
            ['Data entry', 'Create and edit encounters and write registration-book counts; reporting and other visible pages remain available.'],
            ['Viewer', 'Read-only reporting and record access; data-entry routes are not available.'],
          ],
        },
        note: 'Available actions are role-checked by the application and facility data access is enforced by the cloud service. Some destructive or administrative actions are reserved for owners/admins.',
      },
      {
        title: 'Account access',
        paragraphs: [
          'Sign in with the account invited to your facility. If you have access to several facilities, select the correct active facility before entering or reviewing data.',
          'If a page or action is missing, it may be restricted for your role. Contact your facility owner or admin rather than sharing an account.',
        ],
      },
    ],
  },
  {
    id: 'sync',
    title: 'Data Synchronization and Cloud Saving',
    category: 'Managing the facility',
    summary: 'Know when data is saved, how shared facility data loads, and what errors mean.',
    keywords: 'cloud sync save saving pending error offline refresh shared authorized devices supabase legacy import',
    sections: [
      {
        title: 'Cloud data and save confirmations',
        steps: [
          'After sign-in, the application verifies facility access and loads shared facility data. Wait for the workspace to finish loading before using reports.',
          'New encounters and aggregate counts are queued until you choose Save All. Wait for the confirmed saved count and resolve any remaining pending items or errors.',
          'Facility settings have their own save action and status. Look for the cloud-saved confirmation.',
          'If a cloud sync or report-loading error appears, read it and resolve the connection, access, or configuration issue. A screen that says summaries could not load does not contain complete combined totals.',
        ],
        note: 'Do not assume a queued item is saved. If the application says a save is unconfirmed or some items remain pending, keep the page open and follow the retry/reconciliation message before starting another copy.',
      },
      {
        title: 'Data sharing and privacy',
        paragraphs: [
          'Signed-in encounters, diagnoses, settings, and registration-book counts are stored for the selected facility in its cloud project and shared with authorized facility members.',
          'The encounter form does not collect patient names or other personal identifiers. Follow your organization’s privacy, access, and backup requirements when using the system.',
        ],
      },
    ],
  },
  {
    id: 'exports',
    title: 'Exporting and Printing Reports',
    category: 'Reports',
    summary: 'Create a spreadsheet, PDF, or printed copy of a report.',
    keywords: 'export download excel xlsx pdf print browser save output monthly yearly',
    sections: [
      {
        title: 'Monthly and yearly outputs',
        steps: [
          'Set and verify the reporting period and facility details before exporting.',
          'Monthly Report offers Excel, PDF, and Print. Yearly Report offers Excel and Print.',
          'For Print, use the browser print dialog to select a printer or save as PDF, then check page orientation, scaling, and page breaks.',
          'Open the exported file or print preview and confirm the facility name, period, totals, and legibility before filing or sharing.',
        ],
        note: 'Export errors appear on the report page. Resolve the displayed error and retry; do not treat an unsuccessful download as a completed report.',
      },
    ],
  },
  {
    id: 'ethiopian-calendar',
    title: 'Ethiopian Reporting Calendar',
    category: 'Reports',
    summary: 'Understand the Ethiopian reporting month, year boundary, and included dates.',
    keywords: 'ethiopian calendar ethiopian month year reporting period 21 20 date range meskerem nehase pagume gregorian',
    path: '/adult-opd/monthly-report',
    sections: [
      {
        title: 'The 21st-to-20th reporting period',
        paragraphs: [
          'Reports use the Ethiopian calendar. A reporting month includes Ethiopian calendar day 21 of the preceding month through day 20 of the selected month, inclusive. For example, Meskerem includes 21 Nehase through 20 Meskerem.',
          'The report displays its exact date range. Check that range before reviewing totals or exporting a report.',
        ],
        note: 'The calendar conversion and the established 21st-to-20th reporting rule are applied by the application. Do not manually shift dates to Gregorian month boundaries.',
      },
      {
        title: 'Choose a reporting month and year',
        steps: [
          'Select the Ethiopian reporting year and month on the report page.',
          'Use the displayed Ethiopian period dates to confirm the selection, especially around the end of Nehase and the start of Meskerem.',
          'The annual report contains the twelve monthly reporting periods for the selected Ethiopian year.',
        ],
      },
      {
        title: 'Entry dates and calendar conversion',
        paragraphs: [
          'Enter the encounter date recorded by your facility. The application maps it to the Ethiopian reporting period; the report filters by its inclusive period dates.',
          'If a record appears in an unexpected period, check its saved date and the displayed report range before changing data.',
        ],
      },
    ],
  },
  {
    id: 'database-security',
    title: 'Database and Security',
    category: 'Managing the facility',
    summary: 'Learn how facility access, cloud data, backups, and member activity are handled.',
    keywords: 'database supabase security privacy rls backup restore audit log activity access password service role cloud data',
    sections: [
      {
        title: 'Facility data and access',
        paragraphs: [
          'Cloud records are associated with the selected facility. Sign in with your own account, select the correct facility, and do not share passwords or accounts.',
          'Facility roles limit what members can do, and cloud access is also enforced by the database. A page or action hidden for your role is not a reason to use another person’s account.',
        ],
      },
      {
        title: 'Backups and recovery',
        bullets: [
          'Follow your organization’s approved backup and retention procedures for the Supabase project.',
          'The application does not create or restore database backups from this help page. Ask the project administrator to confirm backup configuration and recovery procedures.',
          'Do not run a fresh schema setup or reset against a project that already contains facility data.',
        ],
        note: 'Exporting a report is not a database backup. Keep clinical and facility data in approved storage.',
      },
      {
        title: 'Activity and security',
        paragraphs: [
          'The Facility Members page can show available membership and permission-change activity to authorized administrators. Activity history reflects only events the application records; it is not a complete audit trail of every record view or edit.',
          'Never place a Supabase service-role key in the browser or share it with facility members. Contact the project administrator if a credential may have been exposed.',
        ],
      },
    ],
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    category: 'Getting started',
    summary: 'Quick checks for access, saving, reports, exports, and document scanning.',
    keywords: 'troubleshoot problem error login access invitation pending expired sync save report totals scanner upload pdf export missing data',
    sections: [
      {
        title: 'Sign-in or facility access problems',
        steps: [
          'Check your connection and sign in using the email address invited to the facility.',
          'If an invitation is pending or expired, ask a facility owner or admin to review it and send a new invitation if appropriate.',
          'If you belong to multiple facilities, select the correct facility in the application header.',
          'If a page or action is unavailable, confirm your role with the facility owner or admin.',
        ],
      },
      {
        title: 'Data or report does not look right',
        steps: [
          'Wait for the workspace and report data to finish loading. Resolve any sync or aggregate-count error shown on the page.',
          'Check the encounter date, selected Ethiopian reporting month and year, and the report’s displayed 21st-to-20th date range.',
          'Confirm that registration-book totals were saved for the selected period. Do not treat an incomplete or failed load as a final total.',
          'For a possible duplicate, verify the facility, date, diagnosis, and source entry with your local records before editing.',
        ],
      },
      {
        title: 'Scanner or export problem',
        bullets: [
          'For a scanner issue, check the file type and size shown on the scanner page, then review and correct extracted values before saving.',
          'If a download fails, use the report page’s displayed error and retry after checking your connection.',
          'For browser printing, check the print dialog’s paper size, orientation, scaling, and page breaks.',
        ],
      },
      {
        title: 'Still need help?',
        paragraphs: [
          'Note the page, selected facility and reporting period, what you were trying to do, and the exact message shown. Share only the minimum non-identifying information needed to diagnose the issue.',
          'Contact your facility administrator for access and facility-specific procedures. Use the support options below for application questions.',
        ],
      },
    ],
  },
];

const HELP_CATEGORY_CARDS = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    description: 'Get oriented, choose a reporting period, and learn the workspace.',
    icon: Compass,
    tone: 'blue',
    topicIds: ['dashboard', 'patient-entry'],
  },
  {
    id: 'patient-management',
    title: 'Patient Management',
    description: 'Enter encounters, review records, and keep data accurate.',
    icon: UsersRound,
    tone: 'teal',
    topicIds: ['patient-entry', 'patient-records'],
  },
  {
    id: 'aggregate-data',
    title: 'Aggregate Data Entry',
    description: 'Record registration-book totals and reconcile monthly counts.',
    icon: ClipboardList,
    tone: 'amber',
    topicIds: ['aggregate-counts'],
  },
  {
    id: 'document-scanner',
    title: 'AI Document Scanner',
    description: 'Extract values from source documents and review before saving.',
    icon: ScanText,
    tone: 'violet',
    topicIds: ['document-scanner'],
  },
  {
    id: 'diagnosis-management',
    title: 'Diagnosis Management',
    description: 'Search the catalog and manage facility diagnosis options.',
    icon: Stethoscope,
    tone: 'emerald',
    topicIds: ['diagnoses'],
  },
  {
    id: 'reports',
    title: 'Monthly and Yearly Reports',
    description: 'Review totals, diagnosis tables, and report exports.',
    icon: CalendarRange,
    tone: 'indigo',
    topicIds: ['monthly-report', 'yearly-report', 'exports'],
  },
  {
    id: 'ethiopian-calendar',
    title: 'Ethiopian Calendar',
    description: 'Understand Ethiopian months and the 21st-to-20th period.',
    icon: CalendarDays,
    tone: 'amber',
    topicIds: ['ethiopian-calendar'],
  },
  {
    id: 'facility-settings',
    title: 'Facility Settings',
    description: 'Review facility details, preferences, and report appearance.',
    icon: Settings2,
    tone: 'blue',
    topicIds: ['settings'],
  },
  {
    id: 'facility-members',
    title: 'Facility Members',
    description: 'Manage invitations, roles, membership, and available activity.',
    icon: Building2,
    tone: 'teal',
    topicIds: ['facility-management', 'roles'],
  },
  {
    id: 'database-security',
    title: 'Database and Security',
    description: 'Understand cloud access, backups, and privacy responsibilities.',
    icon: ShieldCheck,
    tone: 'violet',
    topicIds: ['database-security', 'sync'],
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    description: 'Find practical steps for common access, saving, and report issues.',
    icon: LifeBuoy,
    tone: 'emerald',
    topicIds: ['troubleshooting', 'sync'],
  },
];

const RELATED_TOPIC_IDS = {
  dashboard: ['patient-entry', 'monthly-report'],
  'patient-entry': ['patient-records', 'aggregate-counts'],
  'patient-records': ['diagnoses', 'database-security'],
  diagnoses: ['aggregate-counts', 'monthly-report'],
  'monthly-report': ['ethiopian-calendar', 'yearly-report'],
  'aggregate-counts': ['monthly-report', 'diagnoses'],
  'document-scanner': ['patient-entry', 'troubleshooting'],
  'yearly-report': ['monthly-report', 'ethiopian-calendar'],
  settings: ['facility-management', 'database-security'],
  'facility-management': ['roles', 'troubleshooting'],
  roles: ['facility-management', 'database-security'],
  sync: ['database-security', 'troubleshooting'],
  exports: ['monthly-report', 'yearly-report'],
  'ethiopian-calendar': ['monthly-report', 'yearly-report'],
  'database-security': ['sync', 'settings'],
  troubleshooting: ['sync', 'document-scanner'],
};

const HELP_FAQS = [
  {
    question: 'Why is a record not included in the month I expected?',
    answer: 'Monthly reports follow the Ethiopian calendar and include the 21st of the preceding month through the 20th of the selected month. Check the encounter date and the exact range shown on the report.',
  },
  {
    question: 'Does a queued save mean my data is already in the cloud?',
    answer: 'No. Wait for the page to confirm the save and resolve any remaining pending items or errors before assuming the data is saved.',
  },
  {
    question: 'Who can invite staff or change facility settings?',
    answer: 'Facility owners and authorized admins can manage members and settings. Admins cannot grant themselves or another member owner access through the member-management controls.',
  },
  {
    question: 'Does removing a member delete their account?',
    answer: 'No. Removing membership removes that person’s access to this facility; it does not delete their sign-in account or access to another facility.',
  },
  {
    question: 'Does exporting a PDF create a database backup?',
    answer: 'No. Report exports are not database backups. Ask your project administrator about the organization’s approved backup and recovery process.',
  },
];

function normalizeSearchText(value) {
  return String(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function searchableText(topic) {
  const category = HELP_CATEGORY_CARDS.find((item) => item.topicIds.includes(topic.id));
  return normalizeSearchText([
    topic.title,
    topic.category,
    topic.summary,
    topic.keywords,
    category?.title || '',
    category?.description || '',
    ...topic.sections.flatMap((section) => [
      section.title,
      ...(section.paragraphs || []),
      ...(section.steps || []),
      ...(section.bullets || []),
      section.note || '',
      ...(section.table?.rows.flat() || []),
    ]),
  ].join(' '));
}

function TopicSection({ section, index, topicId }) {
  return (
    <details className="aopd-help-section" open={index === 0}>
      <summary>{section.title}</summary>
      <div className="aopd-help-section-content">
        {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        {section.steps && (
          <ol>
            {section.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        )}
        {section.bullets && (
          <ul>
            {section.bullets.map((item) => <li key={item}>{item}</li>)}
          </ul>
        )}
        {section.table && (
          <div className="aopd-help-table-wrap">
            <table className="aopd-help-table">
              <thead>
                <tr>{section.table.headers.map((header) => <th key={header}>{header}</th>)}</tr>
              </thead>
              <tbody>
                {section.table.rows.map((row) => (
                  <tr key={row.join('|')}>
                    {row.map((cell, cellIndex) => (
                      <td key={`${cellIndex}-${cell}`}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {section.note && <aside className="aopd-help-callout">{section.note}</aside>}
        {topicId === 'monthly-report' && section.title.startsWith('6.') && (
          <div className="aopd-help-tally-example" aria-label="Example tally of twelve cases">
            <span>Example tally for 12 cases</span>
            <code>||||/ &nbsp; ||||/ &nbsp; ||</code>
          </div>
        )}
      </div>
    </details>
  );
}

export default function HelpCenter() {
  const {
    canManageFacility,
    isCloud,
    isOnline,
    role,
    syncError,
    syncStatus,
  } = useAdultOpd();
  const [query, setQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [activeTopicId, setActiveTopicId] = useState('');
  const searchTerms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  const matchingTopics = useMemo(() => HELP_TOPICS.filter((topic) =>
    searchTerms.length === 0 || searchTerms.every((term) => searchableText(topic).includes(term))
  ), [searchTerms.join(' ')]);
  const visibleTopics = matchingTopics.filter((topic) => (
    selectedCategoryId === 'all'
    || HELP_CATEGORY_CARDS.find((category) => category.id === selectedCategoryId)?.topicIds.includes(topic.id)
  ));
  const activeTopic = HELP_TOPICS.find((topic) => topic.id === activeTopicId);
  const activeCategory = HELP_CATEGORY_CARDS.find((category) => category.topicIds.includes(activeTopicId));
  const activeIndex = matchingTopics.findIndex((topic) => topic.id === activeTopicId);
  const visibleCategories = HELP_CATEGORY_CARDS.filter((category) => (
    (selectedCategoryId === 'all' || selectedCategoryId === category.id)
    && (searchTerms.length === 0 || category.topicIds.some((id) => matchingTopics.some((topic) => topic.id === id)))
  ));
  const networkLabel = isOnline ? 'Online' : 'Offline';
  const syncLabel = !isCloud
    ? 'Local demo'
    : syncStatus === 'loading'
      ? 'Syncing'
      : syncStatus === 'error'
        ? 'Needs attention'
        : syncStatus === 'ready'
          ? 'Ready'
          : 'Status unavailable';

  function selectTopic(id) {
    if (query && !matchingTopics.some((topic) => topic.id === id)) setQuery('');
    setActiveTopicId(id);
    const category = HELP_CATEGORY_CARDS.find((item) => item.topicIds.includes(id));
    setSelectedCategoryId(category?.id || 'all');
    const target = document.getElementById('aopd-help-main');
    const reduceMotion = window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  function selectCategory(id) {
    setSelectedCategoryId(id);
    setActiveTopicId('');
    const target = document.getElementById('aopd-help-articles');
    const reduceMotion = window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  function scrollToSection(id) {
    const target = document.getElementById(id);
    const reduceMotion = window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  return (
    <main className="aopd-page aopd-help-page" id="aopd-help-main">
      <header className="aopd-help-hero">
        <div className="aopd-help-hero-copy">
          <p className="aopd-help-eyebrow"><HeartPulse size={15} aria-hidden="true" /> OPD MONTHLY REPORTING SYSTEM</p>
          <h1>How can we help you?</h1>
          <p>Find clear, practical guidance for your facility, patient records, and monthly reporting.</p>
          <form
            className="aopd-help-hero-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              scrollToSection('aopd-help-articles');
            }}
          >
            <Search size={21} aria-hidden="true" />
            <label className="aopd-help-visually-hidden" htmlFor="aopd-help-search">Search help articles</label>
            <input
              id="aopd-help-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveTopicId('');
                setSelectedCategoryId('all');
              }}
              placeholder="Search guides, reports, settings..."
              autoComplete="off"
            />
            <button className="aopd-help-search-submit" type="submit">
              Search <ArrowRight size={15} aria-hidden="true" />
            </button>
          </form>
          <nav className="aopd-help-shortcuts" aria-label="Help center shortcuts">
            <span>Explore</span>
            <button type="button" onClick={() => scrollToSection('aopd-help-categories')}><BookOpen size={15} /> Guides</button>
            <button type="button" onClick={() => scrollToSection('aopd-help-tutorials')}><GraduationCap size={15} /> Tutorials</button>
            <button type="button" onClick={() => scrollToSection('aopd-help-support')}><LifeBuoy size={15} /> Support</button>
          </nav>
        </div>
        <div className="aopd-help-hero-art" aria-hidden="true">
          <div className="aopd-help-hero-orbit aopd-help-hero-orbit-one" />
          <div className="aopd-help-hero-orbit aopd-help-hero-orbit-two" />
          <div className="aopd-help-hero-cross">+</div>
          <div className="aopd-help-hero-heart"><HeartPulse size={60} strokeWidth={1.5} /></div>
          <div className="aopd-help-hero-note"><Activity size={18} /><span><b>Care</b><small>and clarity</small></span></div>
          <div className="aopd-help-hero-dot aopd-help-hero-dot-one" />
          <div className="aopd-help-hero-dot aopd-help-hero-dot-two" />
        </div>
        <Link className="aopd-help-back" to="/adult-opd">
          Back to application <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </header>

      <div className="aopd-help-page-content">
        {activeTopic ? (
          <article className="aopd-help-article-view" aria-live="polite">
            <nav className="aopd-help-breadcrumbs" aria-label="Breadcrumb">
              <button type="button" onClick={() => { setActiveTopicId(''); setSelectedCategoryId('all'); }}>
                Help center
              </button>
              <ChevronRight size={15} aria-hidden="true" />
              <button type="button" onClick={() => selectCategory(activeCategory?.id || 'all')}>
                {activeCategory?.title || 'Guides'}
              </button>
              <ChevronRight size={15} aria-hidden="true" />
              <span aria-current="page">{activeTopic.title}</span>
            </nav>
            <div className="aopd-help-article-heading">
              <div className="aopd-help-topic-meta">
                <span className={`aopd-help-category-icon tone-${activeCategory?.tone || 'blue'}`}>
                  {activeCategory?.icon ? React.createElement(activeCategory.icon, { size: 20 }) : <BookOpen size={20} />}
                </span>
                <span>{activeCategory?.title || activeTopic.category}</span>
                {activeTopic.featured && <span className="aopd-help-tutorial-badge">STEP-BY-STEP TUTORIAL</span>}
              </div>
              <h2>{activeTopic.title}</h2>
              <p>{activeTopic.summary}</p>
              {activeTopic.path && (
                <Link className="aopd-help-open-feature" to={activeTopic.path}>
                  Open {activeTopic.title} <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              )}
            </div>
            <div className="aopd-help-sections">
              {activeTopic.sections.map((section, index) => (
                <TopicSection key={section.title} section={section} index={index} topicId={activeTopic.id} />
              ))}
            </div>
            <nav className="aopd-help-topic-pager" aria-label="Help topic navigation">
              <button
                type="button"
                onClick={() => selectTopic(matchingTopics[activeIndex - 1].id)}
                disabled={activeIndex <= 0}
              >
                Previous article
              </button>
              <span>{activeIndex + 1} of {matchingTopics.length} articles</span>
              <button
                type="button"
                onClick={() => selectTopic(matchingTopics[activeIndex + 1].id)}
                disabled={activeIndex < 0 || activeIndex >= matchingTopics.length - 1}
              >
                Next article <ArrowRight size={15} aria-hidden="true" />
              </button>
            </nav>
            <section className="aopd-help-related" aria-labelledby="aopd-help-related-title">
              <div className="aopd-help-section-heading">
                <span>KEEP EXPLORING</span>
                <h3 id="aopd-help-related-title">Related articles</h3>
              </div>
              <div className="aopd-help-related-grid">
                {(RELATED_TOPIC_IDS[activeTopic.id] || [])
                  .map((id) => HELP_TOPICS.find((topic) => topic.id === id))
                  .filter(Boolean)
                  .map((topic) => (
                    <button className="aopd-help-related-link" type="button" key={topic.id} onClick={() => selectTopic(topic.id)}>
                      <span>{topic.title}</span><ArrowRight size={16} aria-hidden="true" />
                    </button>
                  ))}
              </div>
            </section>
          </article>
        ) : (
          <>
            <section className="aopd-help-section-block" id="aopd-help-categories" aria-labelledby="aopd-help-categories-title">
              <div className="aopd-help-section-heading">
                <div>
                  <span>FIND THE RIGHT GUIDE</span>
                  <h2 id="aopd-help-categories-title">Browse help by category</h2>
                  <p>Choose a topic area to see practical instructions and walkthroughs.</p>
                </div>
                <div className="aopd-help-guide-count"><BookOpen size={17} /> {HELP_TOPICS.length} guides</div>
              </div>
              <div className="aopd-help-category-grid">
                {visibleCategories.map((category) => {
                  const Icon = category.icon;
                  const articleCount = category.topicIds.filter((id) => matchingTopics.some((topic) => topic.id === id)).length;
                  return (
                    <button
                      type="button"
                      key={category.id}
                      className={`aopd-help-category-card tone-${category.tone}`}
                      onClick={() => selectCategory(category.id)}
                    >
                      <span className="aopd-help-category-icon"><Icon size={23} strokeWidth={1.8} /></span>
                      <span className="aopd-help-category-card-copy">
                        <strong>{category.title}</strong>
                        <span>{category.description}</span>
                        <small>{articleCount} {articleCount === 1 ? 'guide' : 'guides'} <ArrowRight size={13} /></small>
                      </span>
                      <ChevronRight className="aopd-help-card-chevron" size={18} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              {visibleCategories.length === 0 && (
                <div className="aopd-help-empty-search" role="status">
                  <CircleHelp size={25} />
                  <strong>No matching categories</strong>
                  <span>Try a different search term or clear your search.</span>
                </div>
              )}
            </section>

            <section className="aopd-help-tutorials" id="aopd-help-tutorials" aria-labelledby="aopd-help-tutorials-title">
              <div className="aopd-help-tutorials-copy">
                <span className="aopd-help-tutorial-icon"><GraduationCap size={22} /></span>
                <div>
                  <span>LEARN BY DOING</span>
                  <h2 id="aopd-help-tutorials-title">Step-by-step tutorials</h2>
                  <p>Follow a focused walkthrough for common reporting tasks.</p>
                </div>
              </div>
              <div className="aopd-help-tutorial-links">
                {['monthly-report', 'document-scanner', 'aggregate-counts'].map((id) => {
                  const topic = HELP_TOPICS.find((item) => item.id === id);
                  return topic ? (
                    <button type="button" key={topic.id} onClick={() => selectTopic(topic.id)}>
                      <span>{topic.title}</span><ArrowRight size={16} aria-hidden="true" />
                    </button>
                  ) : null;
                })}
              </div>
            </section>

            <section className="aopd-help-article-library" id="aopd-help-articles" aria-labelledby="aopd-help-articles-title">
              <div className="aopd-help-section-heading">
                <div>
                  <span>HELP LIBRARY</span>
                  <h2 id="aopd-help-articles-title">All help articles</h2>
                  <p role="status" aria-live="polite">
                    {visibleTopics.length} {visibleTopics.length === 1 ? 'article' : 'articles'} to help you get things done.
                  </p>
                </div>
                {query && (
                  <button className="aopd-help-clear-search" type="button" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                )}
              </div>
              <div className="aopd-help-category-filters" aria-label="Filter articles by category">
                <button
                  type="button"
                  className={selectedCategoryId === 'all' ? 'is-selected' : ''}
                  aria-pressed={selectedCategoryId === 'all'}
                  onClick={() => setSelectedCategoryId('all')}
                >
                  All articles
                </button>
                {HELP_CATEGORY_CARDS.map((category) => (
                  <button
                    type="button"
                    key={category.id}
                    className={selectedCategoryId === category.id ? 'is-selected' : ''}
                    aria-pressed={selectedCategoryId === category.id}
                    onClick={() => setSelectedCategoryId(category.id)}
                  >
                    {category.title}
                  </button>
                ))}
              </div>
              {visibleTopics.length > 0 ? (
                <div className="aopd-help-article-grid">
                  {visibleTopics.map((topic) => {
                    const category = HELP_CATEGORY_CARDS.find((item) => item.topicIds.includes(topic.id));
                    const Icon = category?.icon || BookOpen;
                    return (
                      <button className="aopd-help-article-card" type="button" key={topic.id} onClick={() => selectTopic(topic.id)}>
                        <span className={`aopd-help-category-icon tone-${category?.tone || 'blue'}`}><Icon size={20} /></span>
                        <span className="aopd-help-article-card-copy">
                          <small>{category?.title || topic.category}</small>
                          <strong>{topic.title}</strong>
                          <span>{topic.summary}</span>
                        </span>
                        <ArrowUpRight className="aopd-help-article-card-arrow" size={17} />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="aopd-help-empty-search" role="status">
                  <Search size={24} />
                  <strong>No articles found</strong>
                  <span>Try another phrase or choose a different category.</span>
                </div>
              )}
            </section>
          </>
        )}

        <section className="aopd-help-faq" aria-labelledby="aopd-help-faq-title">
          <div className="aopd-help-section-heading">
            <div>
              <span>QUICK ANSWERS</span>
              <h2 id="aopd-help-faq-title">Frequently asked questions</h2>
            </div>
            <CircleHelp size={26} aria-hidden="true" />
          </div>
          <div className="aopd-help-faq-list">
            {HELP_FAQS.map((item) => (
              <details key={item.question}>
                <summary>{item.question}<ChevronRight size={17} aria-hidden="true" /></summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="aopd-help-support" id="aopd-help-support" aria-labelledby="aopd-help-support-title">
          <div className="aopd-help-support-main">
            <span className="aopd-help-support-icon"><LifeBuoy size={24} /></span>
            <div>
              <span>HERE WHEN YOU NEED US</span>
              <h2 id="aopd-help-support-title">Need a hand?</h2>
              <p>For facility access, invitations, and local reporting procedures, contact your facility owner or administrator.</p>
              {canManageFacility && (
                <Link to="/adult-opd/members" className="aopd-help-support-action">
                  Open Facility Members <ArrowRight size={16} />
                </Link>
              )}
              <a className="aopd-help-support-email" href="mailto:fregasa7@gmail.com">
                <Mail size={15} /> Email application support
              </a>
            </div>
          </div>
          <div className="aopd-help-health-panel" aria-label="Current application status">
            <div className="aopd-help-health-heading"><Activity size={17} /><strong>Application status</strong></div>
            <div className="aopd-help-health-row">
              {isOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
              <span>Network</span><strong className={isOnline ? 'is-good' : 'is-warning'}>{networkLabel}</strong>
            </div>
            <div className="aopd-help-health-row">
              {isCloud ? <CheckCircle2 size={16} /> : <Database size={16} />}
              <span>Data connection</span><strong className={isCloud && syncStatus === 'error' ? 'is-warning' : ''}>{syncLabel}</strong>
            </div>
            <div className="aopd-help-health-row">
              <ShieldCheck size={16} /><span>Your role</span>
              <strong>{role ? role.replace(/_/g, ' ') : 'Not available'}</strong>
            </div>
            {syncError && syncStatus === 'error' && (
              <p className="aopd-help-health-error" role="status">{syncError}</p>
            )}
            <p className="aopd-help-version">OPD Monthly Reporting System <span>Version 1.0.0</span></p>
          </div>
        </section>

        <footer className="aopd-help-footer">
          <span aria-hidden="true">+</span>
          For facility-specific reporting procedures, confirm local guidance with your supervisor.
          <Link to="/adult-opd">Return to workspace <ArrowUpRight size={14} /></Link>
        </footer>
      </div>
    </main>
  );
}
