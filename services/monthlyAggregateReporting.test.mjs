import assert from 'node:assert/strict';
import test from 'node:test';
import { generateDashboardStats, generateMonthlyReport, generateYearlyReport } from './reporting.js';
import { emptyMonthlyDiagnosisCounts } from './monthlyDiagnosisCounts.mjs';
import {
  buildMonthlyIctTallyRows,
  buildMonthlyIctPdfRows,
  buildMonthlyReportDocx,
  getMonthlyPdfTheme,
  MONTHLY_PDF_COLOR_OPTIONS,
  tallyMarks,
} from './export.js';
import { ethiopianDateToGregorianISO } from '../utils/ethiopianCalendar.js';
import { DEPARTMENTS } from './departments.mjs';

const REPORT_YEAR = 2026;
const REPORT_MONTH = 10;
const REPORT_DATE = ethiopianDateToGregorianISO({ year: REPORT_YEAR, month: 9, day: 21 });

function aggregate(overrides = {}) {
  return {
    id: 'monthly-1',
    facilityId: 'facility-1',
    reportingYear: 2026,
    reportingMonth: 10,
    diagnosisId: 'official:esv1-1A07',
    diagnosisName: 'Typhoid fever',
    diagnosisCode: '1A07',
    ...emptyMonthlyDiagnosisCounts(),
    ...overrides,
  };
}

test('keeps aggregate totals separate from encounter-only statistics and accepts under-five ages', () => {
  const report = generateMonthlyReport([
    { date: REPORT_DATE, reportingYear: REPORT_YEAR, reportingMonth: REPORT_MONTH, age: 30, sex: 'Female', diagnosis: 'Typhoid fever' },
  ], REPORT_YEAR, REPORT_MONTH, [
    aggregate({ below1Female: '2', months12To59Male: '3', years5To14Female: '4' }),
  ]);

  assert.equal(report.overall.total, 1);
  assert.equal(report.aggregate.overall.total, 9);
  assert.equal(report.aggregate.ageGroups.below1.female, 2);
  assert.equal(report.aggregate.ageGroups.months12To59.male, 3);
  assert.equal(report.aggregate.diagnoses[0].totals.female, 6);
  assert.equal(report.aggregate.diagnoses[0].totals.male, 3);
});

test('department-scoped reports include only matching encounters and aggregate counts', () => {
  const records = DEPARTMENTS.map(({ id }, index) => ({
    date: REPORT_DATE,
    reportingYear: REPORT_YEAR,
    reportingMonth: REPORT_MONTH,
    age: 30,
    sex: index === 1 ? 'Female' : 'Male',
    diagnosis: 'Typhoid fever',
    diagnosisId: 'official:esv1-1A07',
    diagnosisCode: '1A07',
    department: id,
  }));
  records.push({
    ...records[0],
    id: 'legacy-unclassified',
    department: null,
  });
  const summaries = DEPARTMENTS.map(({ id }, index) => aggregate({
    id: `aggregate-${id}`,
    department: id,
    years30To64Female: String(index + 1),
  }));

  DEPARTMENTS.forEach(({ id }, index) => {
    const report = generateMonthlyReport(records, REPORT_YEAR, REPORT_MONTH, summaries, [], id);
    const pdfRows = buildMonthlyIctPdfRows(report);

    assert.equal(report.department, id);
    assert.equal(report.recordCount, 1);
    assert.equal(report.overall.total, 1);
    assert.equal(report.aggregate.overall.total, index + 1);
    assert.equal(report.combined.overall.total, index + 2);
    assert.equal(pdfRows.length, 1);
    assert.equal(pdfRows[0].totalCount, index + 2);
    assert.equal(pdfRows[0].counts[4].female, index + 1 + (index === 1 ? 1 : 0));
  });

  const allDepartmentsReport = generateMonthlyReport(
    records,
    REPORT_YEAR,
    REPORT_MONTH,
    summaries,
    [],
    'ALL_DEPARTMENTS'
  );
  const allDepartmentsRows = buildMonthlyIctPdfRows(allDepartmentsReport);
  assert.equal(allDepartmentsReport.recordCount, 3);
  assert.equal(allDepartmentsReport.overall.total, 3);
  assert.equal(allDepartmentsReport.aggregate.overall.total, 6);
  assert.equal(allDepartmentsReport.combined.overall.total, 9);
  assert.equal(allDepartmentsRows[0].totalCount, 9);
  assert.equal(allDepartmentsReport.department, 'ALL_DEPARTMENTS');
});

test('yearly department filter scopes both encounter and registration-book totals', () => {
  const records = DEPARTMENTS.map(({ id }, index) => ({
    date: REPORT_DATE,
    age: 30,
    sex: 'Male',
    diagnosis: 'Typhoid fever',
    diagnosisId: 'official:esv1-1A07',
    diagnosisCode: '1A07',
    department: id,
  }));
  const summaries = DEPARTMENTS.map(({ id }, index) => aggregate({
    id: `yearly-aggregate-${id}`,
    department: id,
    years30To64Female: String(index + 1),
  }));

  const report = generateYearlyReport(records, REPORT_YEAR, summaries, [], 'EMERGENCY');

  assert.equal(report.yearTotal.total, 3);
  assert.equal(report.encounterYearTotal.total, 1);
  assert.equal(report.aggregate.overall.total, 2);
  assert.equal(report.diagnoses['Typhoid fever'].total, 3);
});

test('merges aggregate and encounter counts into one canonical diagnosis row across all cells', () => {
  const encounter = {
    date: REPORT_DATE,
    reportingYear: REPORT_YEAR,
    reportingMonth: REPORT_MONTH,
    age: 30,
    sex: 'Male',
    diagnosis: 'Typhoid encounter label',
    diagnosisId: 'facility-typhoid',
    diagnosisCode: '1A07',
  };
  const summary = aggregate({
    diagnosisName: 'Typhoid aggregate label',
    below1Female: '1',
    below1Male: '2',
    months12To59Female: '3',
    months12To59Male: '4',
    years5To14Female: '5',
    years5To14Male: '6',
    years15To29Female: '7',
    years15To29Male: '8',
    years30To64Female: '9',
    years30To64Male: '10',
    years65PlusFemale: '11',
    years65PlusMale: '12',
  });
  const catalog = [{ id: 'facility-typhoid', name: 'Typhoid encounter label', code: '1A07' }];
  const report = generateMonthlyReport([encounter], 2026, 10, [summary], catalog);
  const rows = buildMonthlyIctTallyRows(report);
  const pdfRows = buildMonthlyIctPdfRows(report);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, '1A07');
  assert.equal(rows[0].hasAggregate, true);
  assert.deepEqual(rows[0].counts, [
    { male: 2, female: 1 },
    { male: 4, female: 3 },
    { male: 6, female: 5 },
    { male: 8, female: 7 },
    { male: 11, female: 9 },
    { male: 12, female: 11 },
  ]);
  assert.equal(tallyMarks(rows[0].counts[5].male), tallyMarks(12));
  assert.equal(pdfRows[0].totalCount, 79);
  assert.deepEqual(pdfRows[0], { ...rows[0], totalCount: 79 });
});

test('provides coordinated themes for every PDF color and preserves original black', () => {
  const expectedColors = {
    blue: [37, 99, 235],
    green: [21, 128, 61],
    purple: [126, 34, 206],
    red: [185, 28, 28],
    teal: [15, 118, 110],
  };
  const colorOptions = MONTHLY_PDF_COLOR_OPTIONS.filter(({ value }) => value !== 'custom');

  assert.deepEqual(colorOptions.map(({ value }) => value), [
    'black',
    'blue',
    'green',
    'purple',
    'red',
    'teal',
  ]);
  assert.deepEqual(getMonthlyPdfTheme(), {
    ink: [0, 0, 0],
    grid: [45, 45, 45],
    tally: [25, 25, 25],
    headerFill: [255, 255, 255],
  });
  colorOptions.filter(({ value }) => value !== 'black').forEach(({ value, color }) => {
    const theme = getMonthlyPdfTheme(color);
    assert.deepEqual(theme.ink, expectedColors[value]);
    assert.deepEqual(theme.grid, theme.ink);
    assert.deepEqual(theme.tally, theme.ink);
    assert.notDeepEqual(theme.headerFill, [255, 255, 255]);
  });
  assert.deepEqual(getMonthlyPdfTheme('#123456').ink, [18, 52, 86]);
  assert.throws(() => getMonthlyPdfTheme('#12345'), TypeError);
});

test('builds a DOCX with the same grouped table, counts, totals, and signoff', async () => {
  const report = generateMonthlyReport([
    {
      date: REPORT_DATE,
      reportingYear: REPORT_YEAR,
      reportingMonth: REPORT_MONTH,
      age: 30,
      sex: 'Male',
      diagnosis: 'Typhoid encounter label',
      diagnosisId: 'facility-typhoid',
      diagnosisCode: '1A07',
    },
  ], REPORT_YEAR, REPORT_MONTH, [
    aggregate({
      below1Female: '1',
      months12To59Male: '2',
      years5To14Female: '3',
      years15To29Male: '4',
      years30To64Female: '5',
      years65PlusMale: '6',
    }),
  ], [{ id: 'facility-typhoid', name: 'Typhoid encounter label', code: '1A07' }]);
  const bytes = await buildMonthlyReportDocx(report, {
    healthCenterName: 'Test Health Center',
    responsiblePersonName: 'Test User',
    position: 'OPD Lead',
  });
  const { strFromU8, unzipSync } = await import('fflate');
  const archive = unzipSync(bytes);
  const document = strFromU8(archive['word/document.xml']);
  const pageHeader = strFromU8(archive['word/header1.xml']);

  assert.ok(archive['[Content_Types].xml']);
  assert.ok(archive['word/header1.xml']);
  assert.ok(pageHeader.includes('OPD – ICT TALLY SHEET'));
  assert.ok(document.includes('DIAGNOSIS'));
  assert.ok(document.includes('MALE'));
  assert.ok(document.includes('FEMALE'));
  assert.ok(document.includes('TOTAL'));
  assert.ok(document.includes('COUNT'));
  assert.ok(document.includes('1A07'));
  assert.ok(document.includes(tallyMarks(6)));
  assert.ok(document.includes('>22<'));
  assert.ok(document.includes('Test Health Center'));
  assert.ok(document.includes('Prepared by: Test User'));
  assert.ok(document.includes('Position: OPD Lead'));
  assert.equal((document.match(/<w:gridCol /g) || []).length, 26);
  assert.equal((document.match(/<w:tc>/g) || []).length, 70);
});

test('includes aggregate-only diagnoses and counts duplicate summaries once', () => {
  const summary = aggregate({ below1Female: '2', years5To14Male: '4' });
  const duplicate = { ...summary, id: 'duplicate', below1Female: '200' };
  const report = generateMonthlyReport([], 2026, 10, [summary, duplicate]);
  const rows = buildMonthlyIctTallyRows(report);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Typhoid fever');
  assert.deepEqual(rows[0].counts[0], { male: 0, female: 2 });
  assert.deepEqual(rows[0].counts[2], { male: 4, female: 0 });
  assert.equal(rows[0].counts.flatMap(({ male, female }) => [male, female]).reduce((sum, count) => sum + count, 0), 6);
});

test('keeps distinct catalog diagnoses separate when their display names match', () => {
  const encounters = [
    {
      date: REPORT_DATE,
      reportingYear: 2026,
      reportingMonth: 10,
      age: 30,
      sex: 'Male',
      diagnosis: 'Same display name',
      diagnosisId: 'facility-dx-a',
      diagnosisCode: 'A01',
    },
    {
      date: REPORT_DATE,
      reportingYear: 2026,
      reportingMonth: 10,
      age: 30,
      sex: 'Female',
      diagnosis: 'Same display name',
      diagnosisId: 'facility-dx-b',
      diagnosisCode: 'B02',
    },
  ];
  const catalog = [
    { id: 'facility-dx-a', name: 'Same display name', code: 'A01' },
    { id: 'facility-dx-b', name: 'Same display name', code: 'B02' },
  ];
  const report = generateMonthlyReport(encounters, 2026, 10, [], catalog);
  const rows = buildMonthlyIctTallyRows(report);

  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(({ code }) => code).sort(), ['A01', 'B02']);
  assert.deepEqual(rows.map((row) => row.counts[4]).sort((left, right) => left.male - right.male), [
    { male: 0, female: 1 },
    { male: 1, female: 0 },
  ]);
});

test('yearly aggregate summaries retain their source totals while contributing to combined year totals', () => {
  const report = generateYearlyReport([], 2026, [
    aggregate({ below1Female: '2', years65PlusMale: '1' }),
    aggregate({
      id: 'monthly-2',
      reportingMonth: 11,
      below1Female: '3',
      years65PlusMale: '4',
    }),
    aggregate({
      id: 'legacy-pagume',
      reportingMonth: 13,
      below1Female: '100',
    }),
  ]);

  assert.equal(report.months.length, 12);
  assert.equal(report.yearTotal.total, 10);
  assert.equal(report.encounterYearTotal.total, 0);
  assert.equal(report.ageGroups.below1.female, 5);
  assert.equal(report.ageGroups.years65Plus.male, 5);
  assert.equal(report.aggregate.overall.total, 10);
  assert.equal(report.aggregate.months[9].total, 3);
  assert.equal(report.aggregate.months[10].total, 7);
  assert.equal(report.aggregate.diagnoses[0].ageGroups.below1.female, 5);
  assert.equal(report.aggregate.diagnoses[0].ageGroups.years65Plus.male, 5);
});

test('dashboard and yearly totals combine encounters and aggregate counts exactly once', () => {
  const records = [{
    date: REPORT_DATE,
    reportingYear: REPORT_YEAR,
    reportingMonth: REPORT_MONTH,
    age: 30,
    sex: 'Male',
    diagnosis: 'Typhoid fever',
    diagnosisId: 'facility-typhoid',
    diagnosisCode: '1A07',
  }];
  const summary = aggregate({
    below1Female: '2',
    years30To64Female: '3',
  });
  const duplicate = { ...summary, id: 'duplicate', below1Female: '200' };

  const dashboard = generateDashboardStats(records, 2026, 10, [summary, duplicate]);
  const yearly = generateYearlyReport(records, 2026, [summary, duplicate]);
  const diagnosis = Object.values(yearly.diagnoses)[0];

  assert.deepEqual(dashboard.monthly.combined.overall, { male: 1, female: 5, total: 6 });
  assert.equal(dashboard.monthly.combined.ageGroups.below1.female, 2);
  assert.equal(dashboard.monthly.combined.ageGroups.years30To64.female, 3);
  assert.equal(dashboard.diagnosisBars.length, 1);
  assert.equal(dashboard.diagnosisBars[0].total, 6);
  assert.equal(dashboard.trend[9].total, 6);
  assert.deepEqual(yearly.yearTotal, { male: 1, female: 5, total: 6 });
  assert.deepEqual(yearly.encounterYearTotal, { male: 1, female: 0, total: 1 });
  assert.equal(yearly.ageGroups.below1.female, 2);
  assert.equal(yearly.ageGroups.years30To64.total, 4);
  assert.deepEqual(
    { male: diagnosis.male, female: diagnosis.female, total: diagnosis.total },
    { male: 1, female: 5, total: 6 }
  );
  assert.equal(yearly.diagnosisByMonth['Typhoid fever'][9], 6);
});
