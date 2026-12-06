import assert from 'node:assert/strict';
import test from 'node:test';
import { ethiopianDateToGregorianISO } from '../utils/ethiopianCalendar.js';
import {
  buildPictMonthComparison,
  countPictServicesByDay,
  filterPictServiceRecords,
  getPictPeriodAvailability,
  getPictReportingPeriodLabel,
  preparePictServiceRecord,
} from './pictReporting.mjs';

test('assigns service dates to the existing Ethiopian 21st-to-20th reporting periods', () => {
  const tikimt20 = ethiopianDateToGregorianISO({ year: 2019, month: 2, day: 20 });
  const tikimt21 = ethiopianDateToGregorianISO({ year: 2019, month: 2, day: 21 });
  const hidar20 = ethiopianDateToGregorianISO({ year: 2019, month: 3, day: 20 });

  assert.deepEqual(preparePictServiceRecord(tikimt20), {
    serviceDate: tikimt20,
    reportingYear: 2019,
    reportingMonth: 2,
    notes: '',
  });
  assert.equal(preparePictServiceRecord(tikimt21).reportingMonth, 3);
  assert.equal(preparePictServiceRecord(hidar20).reportingMonth, 3);
});

test('rejects service dates assigned to unsupported Ethiopian reporting year 1', () => {
  const yearOneDate = ethiopianDateToGregorianISO({ year: 1, month: 1, day: 1 });
  assert.throws(
    () => preparePictServiceRecord(yearOneDate),
    /Ethiopian reporting year must be 2 or later/
  );
});

test('keeps an unavailable report distinct from a confirmed zero', () => {
  assert.deepEqual(getPictPeriodAvailability([], null), {
    total: 0,
    available: false,
    zeroConfirmed: false,
  });
  assert.deepEqual(getPictPeriodAvailability([], { zeroConfirmed: false }), {
    total: 0,
    available: false,
    zeroConfirmed: false,
  });
  assert.deepEqual(getPictPeriodAvailability([], { zeroConfirmed: true }), {
    total: 0,
    available: true,
    zeroConfirmed: true,
  });

  assert.deepEqual(buildPictMonthComparison({
    currentTotal: 0,
    currentAvailable: true,
    previousTotal: 0,
    previousAvailable: false,
  }), {
    currentTotal: 0,
    previousTotal: null,
    difference: null,
    currentLabel: '0',
    previousLabel: 'No previous data available',
    differenceLabel: '—',
  });
});

test('calculates the signed difference only when both monthly reports are available', () => {
  const comparison = buildPictMonthComparison({
    currentTotal: 7,
    currentAvailable: true,
    previousTotal: 4,
    previousAvailable: true,
  });

  assert.equal(comparison.difference, 3);
  assert.equal(comparison.differenceLabel, '+3');
  assert.equal(getPictReportingPeriodLabel(2019, 3), '21 Tikimt 2019 – 20 Hidar 2019');
});

test('groups daily service counts and filters records without age or identity fields', () => {
  const records = [
    { recordNumber: 12, serviceDate: '2026-09-11', notes: '' },
    { recordNumber: 13, serviceDate: '2026-09-11', notes: 'Follow-up' },
    { recordNumber: 14, serviceDate: '2026-09-12', notes: '' },
  ];

  assert.deepEqual(countPictServicesByDay(records).map(({ total }) => total), [1, 2]);
  assert.deepEqual(
    filterPictServiceRecords(records, 'follow-up').map(({ recordNumber }) => recordNumber),
    [13]
  );
  assert.deepEqual(
    filterPictServiceRecords(records, '', 'without_notes').map(({ recordNumber }) => recordNumber),
    [12, 14]
  );
});
