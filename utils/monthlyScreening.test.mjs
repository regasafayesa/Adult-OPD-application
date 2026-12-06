import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyScreeningEntries,
  getScreeningIndicatorTotals,
  getScreeningSummary,
  mapScreeningEntries,
  validateScreeningEntries,
} from './monthlyScreening.mjs';

test('creates all 48 official indicator, sex, and age-group entries', () => {
  const entries = createEmptyScreeningEntries();
  assert.equal(entries.length, 48);
  assert.equal(new Set(entries.map((entry) => entry.key)).size, 48);
  assert.equal(entries[0].count, 0);
});

test('maps saved values onto the complete entry set and totals without mixing indicators', () => {
  const saved = mapScreeningEntries([
    { indicator_code: 'htn_screened', sex: 'male', age_group: '18_29', count: 5 },
    { indicator_code: 'htn_screened', sex: 'female', age_group: '30_39', count: 3 },
    { indicator_code: 'dm_screened', sex: 'male', age_group: '40_69', count: 8 },
    { indicator_code: 'htn_referred', sex: 'female', age_group: '70_plus', count: 2 },
  ]);
  assert.equal(saved.length, 48);
  assert.deepEqual(getScreeningIndicatorTotals(saved, 'htn_screened'), {
    male: 5,
    female: 3,
    total: 8,
  });
  assert.deepEqual(getScreeningSummary(saved), {
    htnScreened: 8,
    diabetesScreened: 8,
    raisedBp: 0,
    raisedBloodSugar: 0,
    referrals: 2,
  });
});

test('validates complete entry sets and non-negative whole counts', () => {
  const entries = createEmptyScreeningEntries();
  assert.equal(validateScreeningEntries(entries), '');

  entries[0] = { ...entries[0], count: -1 };
  assert.match(validateScreeningEntries(entries), /non-negative whole numbers/);

  entries[0] = { ...entries[0], count: 1.5 };
  assert.match(validateScreeningEntries(entries), /non-negative whole numbers/);

  entries[0] = { ...entries[0], count: 0 };
  assert.match(validateScreeningEntries(entries.slice(1)), /all screening indicators/);
});
