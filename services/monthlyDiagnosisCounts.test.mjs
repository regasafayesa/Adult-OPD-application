import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateMonthlyDiagnosisTotals,
  emptyMonthlyDiagnosisCounts,
  mapMonthlyDiagnosisCountRow,
  MONTHLY_DIAGNOSIS_AGE_GROUPS,
  monthlyDiagnosisCountPayload,
  monthlyDiagnosisCountRowsMatch,
  saveMonthlyDiagnosisCountBatches,
  validateMonthlyDiagnosisCount,
} from './monthlyDiagnosisCounts.mjs';

const diagnoses = [{ id: 'dx-typhoid', name: 'Typhoid fever', active: true }];

function makeEntry(overrides = {}) {
  return {
    id: 'aggregate-1',
    facilityId: 'facility-1',
    reportingYear: 2026,
    reportingMonth: 10,
    department: 'ADULT_OPD',
    diagnosisId: 'dx-typhoid',
    diagnosisName: 'Typhoid fever',
    registrationBookTotal: '',
    notes: '',
    discrepancyConfirmed: false,
    ...emptyMonthlyDiagnosisCounts(),
    ...overrides,
  };
}

test('keeps the six aggregate age groups in the required order', () => {
  assert.deepEqual(MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ label }) => label), [
    'Below 1 year',
    '12–59 months',
    '5–14 years',
    '15–29 years',
    '30–64 years',
    '65 years and above',
  ]);
});

test('calculates age-group, female, male, and grand totals', () => {
  const totals = calculateMonthlyDiagnosisTotals(makeEntry({
    below1Female: '2',
    months12To59Male: '3',
    years5To14Female: '4',
  }));

  assert.deepEqual(totals.ageGroups.below1, {
    label: 'Below 1 year',
    female: 2,
    male: 0,
    total: 2,
  });
  assert.equal(totals.female, 6);
  assert.equal(totals.male, 3);
  assert.equal(totals.total, 9);
});

test('requires a valid department on each aggregate summary', () => {
  assert.equal(validateMonthlyDiagnosisCount(makeEntry(), { diagnoses }).valid, true);
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({ department: '' }), { diagnoses })
    .errors.department, 'Select a department.');
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({ department: 'OTHER' }), { diagnoses })
    .errors.department, 'Select a department.');
});

test('serializes and maps the department identifier without changing counts', () => {
  const entry = makeEntry({ department: 'EMERGENCY', below1Female: '2' });
  const payload = monthlyDiagnosisCountPayload(entry, 'facility-1');
  const mapped = mapMonthlyDiagnosisCountRow({
    ...payload,
    facility_id: 'facility-1',
    reporting_calendar: 'ethiopian',
    diagnosis_id: entry.diagnosisId,
    below_1_female: 2,
    below_1_male: 0,
    months_12_59_female: 0,
    months_12_59_male: 0,
    years_5_14_female: 0,
    years_5_14_male: 0,
    years_15_29_female: 0,
    years_15_29_male: 0,
    years_30_64_female: 0,
    years_30_64_male: 0,
    years_65_plus_female: 0,
    years_65_plus_male: 0,
  }, diagnoses);

  assert.equal(payload.department, 'EMERGENCY');
  assert.equal(mapped.department, 'EMERGENCY');
  assert.equal(mapped.below1Female, 2);
});

test('accepts zero and positive whole-number counts including under-five ages', () => {
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({
    below1Female: '0',
    months12To59Male: '8',
  }), { diagnoses, reportingYear: 2026 }).valid, true);
});

test('rejects negative, decimal, invalid, and unsafe count values', () => {
  for (const invalidCount of ['-1', '1.5', 'not-a-count', '9007199254740992']) {
    const result = validateMonthlyDiagnosisCount(makeEntry({ below1Female: invalidCount }), {
      diagnoses,
      reportingYear: 2026,
    });
    assert.equal(result.valid, false, invalidCount);
    assert.ok(result.errors.below1Female);
  }
});

test('accepts twelve reporting months and rejects Pagume or invalid periods', () => {
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({ reportingMonth: 12 }), {
    diagnoses,
    reportingYear: 2026,
  }).valid, true);
  assert.ok(validateMonthlyDiagnosisCount(makeEntry({ reportingMonth: 13 }), {
    diagnoses,
    reportingYear: 2026,
  }).errors.reportingMonth);
  assert.ok(validateMonthlyDiagnosisCount(makeEntry({ reportingMonth: 14 }), {
    diagnoses,
    reportingYear: 2026,
  }).errors.reportingMonth);
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({ reportingYear: 2025 }), {
    diagnoses,
    reportingYear: 2026,
  }).valid, true);
  assert.ok(validateMonthlyDiagnosisCount(makeEntry({ reportingYear: 10000 }), {
    diagnoses,
    reportingYear: 2026,
  }).errors.reportingYear);
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({ reportingYear: 1 }), {
    diagnoses,
  }).errors.reportingYear, 'Ethiopian reporting year must be 2 or later.');
  assert.equal(validateMonthlyDiagnosisCount(makeEntry({
    reportingYear: 1,
    reportingCalendar: 'gregorian',
  }), { diagnoses }).errors.reportingYear, undefined);
  assert.ok(validateMonthlyDiagnosisCount(makeEntry({ diagnosisId: 'inactive' }), {
    diagnoses,
    reportingYear: 2026,
  }).errors.diagnosisId);
});

test('requires explicit confirmation of registration-book total discrepancies', () => {
  const entry = makeEntry({ below1Female: '2', registrationBookTotal: '3' });
  assert.ok(validateMonthlyDiagnosisCount(entry, { diagnoses, reportingYear: 2026 }).errors.discrepancyConfirmed);
  assert.equal(validateMonthlyDiagnosisCount({
    ...entry,
    discrepancyConfirmed: true,
  }, { diagnoses, reportingYear: 2026 }).valid, true);
});

test('saves multiple summaries through one batch request', async () => {
  const entries = [
    makeEntry({ below1Female: '2', months12To59Male: '3' }),
    makeEntry({ id: 'aggregate-2', diagnosisId: 'dx-uti', below1Male: '1' }),
  ];
  const requests = [];
  const result = await saveMonthlyDiagnosisCountBatches(entries, {
    saveBatch: async (batch) => {
      requests.push(batch);
      return batch;
    },
    findByDiagnosisIds: async () => [],
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].length, 2);
  assert.equal(result.savedRecords.length, 2);
  assert.equal(result.savedRecords[0].below1Female, '2');
  assert.deepEqual(result.uncertainDiagnosisIds, []);
});

test('saves the same diagnosis independently for all three departments in one batch', async () => {
  const entries = ['ADULT_OPD', 'EMERGENCY', 'YOUTH'].map((department, index) =>
    makeEntry({
      id: `aggregate-${department}`,
      department,
      years30To64Female: String(index + 1),
    })
  );
  const result = await saveMonthlyDiagnosisCountBatches(entries, {
    saveBatch: async (batch) => batch,
    findByDiagnosisIds: async () => [],
  });

  assert.equal(result.savedRecords.length, 3);
  assert.deepEqual(result.savedRecords.map((entry) => entry.department), [
    'ADULT_OPD',
    'EMERGENCY',
    'YOUTH',
  ]);
  assert.equal(new Set(result.savedRecords.map((entry) => entry.id)).size, 3);
});

test('updates an explicitly loaded monthly summary in a single batch', async () => {
  const existing = makeEntry({
    expectedUpdatedAt: '2026-10-01T10:00:00.000Z',
    below1Female: '1',
  });
  let requests = 0;
  const result = await saveMonthlyDiagnosisCountBatches([existing], {
    saveBatch: async (batch) => {
      requests += 1;
      assert.equal(batch[0].expectedUpdatedAt, existing.expectedUpdatedAt);
      return [batch[0]];
    },
    findByDiagnosisIds: async () => [],
  });

  assert.equal(requests, 1);
  assert.deepEqual(result.savedRecords, [existing]);
});

test('retains uncertain submissions and verifies before retrying', async () => {
  const entry = makeEntry();
  const interrupted = await saveMonthlyDiagnosisCountBatches([entry], {
    saveBatch: async () => {
      throw new Error('network interrupted');
    },
    findByDiagnosisIds: async () => {
      throw new Error('verification unavailable');
    },
  });
  assert.deepEqual(interrupted.uncertainDiagnosisIds, ['ADULT_OPD::dx-typhoid']);
  assert.deepEqual(interrupted.savedRecords, []);

  let insertCalls = 0;
  const reconciled = await saveMonthlyDiagnosisCountBatches([entry], {
    verifyDiagnosisIds: ['ADULT_OPD::dx-typhoid'],
    saveBatch: async () => {
      insertCalls += 1;
      return [entry];
    },
    findByDiagnosisIds: async () => [entry],
  });
  assert.equal(insertCalls, 0);
  assert.deepEqual(reconciled.savedRecords, [entry]);
});

test('does not treat a different saved value as a confirmed update', async () => {
  const attempted = makeEntry({ below1Female: '4' });
  const current = makeEntry({ below1Female: '2' });
  assert.equal(monthlyDiagnosisCountRowsMatch(current, attempted), false);
  const result = await saveMonthlyDiagnosisCountBatches([attempted], {
    saveBatch: async () => {
      throw new Error('response interrupted');
    },
    findByDiagnosisIds: async () => [current],
  });
  assert.deepEqual(result.savedRecords, []);
  assert.match(result.errors[0].message, /different saved summary/);
  assert.deepEqual(result.blockedDiagnosisIds, ['ADULT_OPD::dx-typhoid']);
  assert.deepEqual(result.uncertainDiagnosisIds, []);
});

test('splits large submissions into bounded batch requests', async () => {
  const entries = Array.from({ length: 5 }, (_, index) => makeEntry({
    id: `aggregate-${index}`,
    diagnosisId: `dx-${index}`,
  }));
  const sizes = [];
  await saveMonthlyDiagnosisCountBatches(entries, {
    batchSize: 2,
    saveBatch: async (batch) => {
      sizes.push(batch.length);
      return batch;
    },
    findByDiagnosisIds: async () => [],
  });
  assert.deepEqual(sizes, [2, 2, 1]);
});
