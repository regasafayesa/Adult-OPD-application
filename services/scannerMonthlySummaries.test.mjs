import assert from 'node:assert/strict';
import test from 'node:test';
import { monthlyDiagnosisCountPayload, validateMonthlyDiagnosisCount } from './monthlyDiagnosisCounts.mjs';
import { saveMonthlyDiagnosisCountBatches } from './monthlyDiagnosisCounts.mjs';
import {
  createScannerMonthlySummary,
  pendingScannerMonthlyRows,
  reconcileScannerMonthlyImport,
  scannerMonthlyImportError,
} from './scannerMonthlySummaries.mjs';

const diagnoses = [{ id: 'dx-typhoid', name: 'Typhoid fever', active: true }];

function makeRow(id, diagnosisId = 'dx-typhoid') {
  return {
    id,
    diagnosis: 'Typhoid fever',
    diagnosisId,
    below1Female: '1',
    below1Male: '0',
    months12To59Female: '0',
    months12To59Male: '1',
    years5To14Female: '0',
    years5To14Male: '0',
    years15To29Female: '0',
    years15To29Male: '0',
    years30To64Female: '0',
    years30To64Male: '0',
    years65PlusFemale: '0',
    years65PlusMale: '0',
    registrationBookTotal: '',
    discrepancyConfirmed: false,
  };
}

function createSummary(row) {
  return createScannerMonthlySummary(row, 2019, 3, diagnoses, 'ADULT_OPD');
}

test('scanner-generated summaries include a department and pass the normal save workflow', async () => {
  const summary = createSummary(makeRow('summary-1'));
  assert.equal(summary.department, 'ADULT_OPD');
  assert.equal(validateMonthlyDiagnosisCount(summary, { diagnoses }).valid, true);

  let writtenPayload;
  const result = await saveMonthlyDiagnosisCountBatches([summary], {
    saveBatch: async (entries) => {
      writtenPayload = monthlyDiagnosisCountPayload(entries[0], 'facility-1');
      return entries.map((entry) => ({ ...entry, facilityId: 'facility-1' }));
    },
    findByDiagnosisIds: async () => [],
  });

  assert.equal(writtenPayload.department, 'ADULT_OPD');
  assert.equal(writtenPayload.facility_id, 'facility-1');
  assert.equal(result.errors.length, 0);
  assert.equal(result.savedRecords.length, 1);
});

test('partial scanner imports retain failures and only retry unresolved rows', async () => {
  const extraction = {
    summaries: [makeRow('summary-1'), makeRow('summary-2', 'dx-other')],
    importedSummaryRowIds: [],
    importErrors: [],
  };
  const attempted = extraction.summaries.map(createSummary);
  const partial = reconcileScannerMonthlyImport(extraction, attempted, {
    savedRecords: [attempted[0]],
    errors: [{
      diagnosisId: 'dx-other',
      department: 'ADULT_OPD',
      message: 'Temporary save failure.',
    }],
  });

  assert.deepEqual(partial.importedSummaryRowIds, ['summary-1']);
  assert.equal(scannerMonthlyImportError(partial, 'summary-2'), 'Temporary save failure.');
  assert.deepEqual(pendingScannerMonthlyRows(partial).map(({ id }) => id), ['summary-2']);

  const retry = pendingScannerMonthlyRows(partial).map(createSummary);
  const retryResult = await saveMonthlyDiagnosisCountBatches(retry, {
    saveBatch: async (entries) => entries.map((entry) => ({ ...entry, facilityId: 'facility-1' })),
    findByDiagnosisIds: async () => [],
  });
  const completed = reconcileScannerMonthlyImport(partial, retry, retryResult);

  assert.deepEqual(completed.importedSummaryRowIds, ['summary-1', 'summary-2']);
  assert.deepEqual(pendingScannerMonthlyRows(completed), []);
  assert.equal(scannerMonthlyImportError(completed, 'summary-2'), '');
});
