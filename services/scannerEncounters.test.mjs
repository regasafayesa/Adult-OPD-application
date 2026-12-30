import assert from 'node:assert/strict';
import test from 'node:test';
import { ethiopianDateToGregorianISO } from '../utils/ethiopianCalendar.js';
import { buildMonthlyIctPdfRows } from './export.js';
import {
  createScannerMonthlySummary,
} from './scannerMonthlySummaries.mjs';
import {
  createScannerEncounterEntry,
  pendingScannerEncounterRows,
  reconcileScannerEncounterImport,
  scannerEncounterImportError,
} from './scannerEncounters.mjs';
import {
  hasIndividualEncounterOverlap,
  hasMonthlyAggregateOverlap,
} from './scannerSourceOverlap.mjs';
import {
  monthlyDiagnosisCountPayload,
  validateMonthlyDiagnosisCount,
} from './monthlyDiagnosisCounts.mjs';
import {
  generateDashboardStats,
  generateMonthlyReport,
  generateYearlyReport,
} from './reporting.js';

const diagnoses = [{
  id: 'official:esv1-1A07',
  code: '1A07',
  name: 'Typhoid fever',
  active: true,
}];
const REPORT_DATE = ethiopianDateToGregorianISO({ year: 2026, month: 9, day: 21 });

function encounterRow(recordId, overrides = {}) {
  return {
    recordId,
    date: REPORT_DATE,
    age: '30',
    sex: 'Male',
    diagnosis: 'Typhoid fever',
    diagnosisId: diagnoses[0].id,
    ...overrides,
  };
}

function summaryRow(id, overrides = {}) {
  return {
    id,
    diagnosis: 'Typhoid fever',
    diagnosisId: diagnoses[0].id,
    below1Female: '0',
    below1Male: '0',
    months12To59Female: '0',
    months12To59Male: '0',
    years5To14Female: '0',
    years5To14Male: '0',
    years15To29Female: '0',
    years15To29Male: '0',
    years30To64Female: '2',
    years30To64Male: '0',
    years65PlusFemale: '0',
    years65PlusMale: '0',
    registrationBookTotal: '',
    discrepancyConfirmed: false,
    ...overrides,
  };
}

test('both scanner types retain department and flow into the combined monthly PDF totals', () => {
  const encounter = createScannerEncounterEntry(
    encounterRow('encounter-1', { department: 'EMERGENCY' }),
    diagnoses,
    'ADULT_OPD'
  );
  const summary = createScannerMonthlySummary(
    summaryRow('summary-1', { department: 'EMERGENCY' }),
    2026,
    10,
    diagnoses,
    'ADULT_OPD'
  );

  assert.equal(encounter.department, 'ADULT_OPD');
  assert.equal(summary.department, 'ADULT_OPD');
  assert.equal(validateMonthlyDiagnosisCount(summary, { diagnoses }).valid, true);
  assert.equal(monthlyDiagnosisCountPayload(summary, 'facility-1').department, 'ADULT_OPD');

  const report = generateMonthlyReport(
    [encounter],
    2026,
    10,
    [summary],
    diagnoses,
    'ADULT_OPD'
  );
  const pdfRow = buildMonthlyIctPdfRows(report)[0];
  const dashboard = generateDashboardStats([encounter], 2026, 10, [summary], diagnoses);
  const yearly = generateYearlyReport([encounter], 2026, [summary], diagnoses);

  assert.equal(report.periodRange.label.includes('21'), true);
  assert.deepEqual(pdfRow.counts[4], { male: 1, female: 2 });
  assert.equal(pdfRow.totalCount, 3);
  assert.equal(report.combined.overall.total, 3);
  assert.equal(dashboard.monthly.combined.overall.total, 3);
  assert.equal(yearly.yearTotal.total, 3);
});

test('scanner encounter import requires the selected department instead of extracted row metadata', () => {
  assert.throws(
    () => createScannerEncounterEntry(
      encounterRow('encounter-unassigned', { department: 'EMERGENCY' }),
      diagnoses,
      ''
    ),
    /Select a department before importing encounters/
  );
});

test('scanner import overlap warnings respect Ethiopian period boundaries and department', () => {
  const encounter = createScannerEncounterEntry(
    encounterRow('encounter-1'),
    diagnoses,
    'ADULT_OPD'
  );
  const summary = createScannerMonthlySummary(
    summaryRow('summary-1', {
      years30To64Female: '0',
      years30To64Male: '1',
    }),
    2026,
    10,
    diagnoses,
    'ADULT_OPD'
  );

  assert.equal(hasMonthlyAggregateOverlap(encounter, [summary], diagnoses), true);
  assert.equal(
    hasIndividualEncounterOverlap(summary, [encounter], diagnoses, 2026, 10, 'ADULT_OPD'),
    true
  );
  assert.equal(
    hasIndividualEncounterOverlap(summary, [encounter], diagnoses, 2026, 10, 'EMERGENCY'),
    false
  );

  const otherCell = {
    ...summary,
    years30To64Male: '0',
    years15To29Male: '1',
  };
  assert.equal(hasMonthlyAggregateOverlap(encounter, [otherCell], diagnoses), false);

  const beforePeriodStart = {
    ...encounter,
    date: ethiopianDateToGregorianISO({ year: 2026, month: 9, day: 20 }),
  };
  assert.equal(hasMonthlyAggregateOverlap(beforePeriodStart, [summary], diagnoses), false);
});

test('partial individual imports persist confirmed row IDs and leave only failures pending', () => {
  const extraction = {
    encounters: [encounterRow('encounter-1'), encounterRow('encounter-2')],
    importedEncounterRecordIds: [],
    importErrors: [],
  };
  const updated = reconcileScannerEncounterImport(
    extraction,
    extraction.encounters,
    {
      savedRecords: [{ id: 'encounter-1' }],
      errors: [{ id: 'encounter-2', message: 'Temporary save failure.' }],
    }
  );

  assert.deepEqual(updated.importedEncounterRecordIds, ['encounter-1']);
  assert.deepEqual(pendingScannerEncounterRows(updated).map(({ recordId }) => recordId), ['encounter-2']);
  assert.equal(scannerEncounterImportError(updated, 'encounter-2'), 'Temporary save failure.');
});
