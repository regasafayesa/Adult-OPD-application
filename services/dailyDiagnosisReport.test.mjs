import assert from 'node:assert/strict';
import test from 'node:test';
import { ethiopianDateToGregorianISO } from '../utils/ethiopianCalendar.js';
import { createDiagnosisColorMap } from './diagnosisColors.mjs';
import {
  buildDailyDiagnosisReport,
  buildEthiopianDailyDiagnosisReport,
} from './dailyDiagnosisReport.mjs';
import { createDailyDiagnosisReportPdf } from './dailyDiagnosisReportPdf.mjs';
import { DEPARTMENTS } from './departments.mjs';

function pdfRgbOperator(color, precision = 3) {
  return `${color.map((channel) => Number((channel / 255).toFixed(precision))).join(' ')} rg`;
}

const diagnoses = [
  { id: 'official:amoebiasis', code: '1A07', name: 'Amoebiasis', active: true },
  { id: 'official:pneumonia', code: 'CA40', name: 'Pneumonia', active: true },
  { id: 'official:typhoid', code: '1A07.1', name: 'Typhoid fever', active: false },
];

function encounter(id, year, month, day, diagnosisId, diagnosis, age, sex) {
  return {
    id,
    date: ethiopianDateToGregorianISO({ year, month, day }),
    diagnosisId,
    diagnosis,
    age,
    sex,
  };
}

test('groups each diagnosis together and sorts its individual patients by Ethiopian date', () => {
  const records = [
    encounter('pneumonia-new', 2018, 3, 25, 'official:pneumonia', 'Pneumonia', 46, 'Female'),
    encounter('amoebiasis-new', 2018, 3, 28, 'official:amoebiasis', 'Amoebiasis', 28, 'Female'),
    encounter('typhoid', 2018, 3, 30, 'official:typhoid', 'Typhoid fever', 39, 'Female'),
    encounter('amoebiasis-old', 2018, 3, 22, 'official:amoebiasis', 'Amoebiasis', 25, 'Male'),
    encounter('pneumonia-old', 2018, 3, 21, 'official:pneumonia', 'Pneumonia', 52, 'Male'),
    encounter('amoebiasis-old', 2018, 3, 22, 'official:amoebiasis', 'Amoebiasis', 25, 'Male'),
  ];

  const report = buildDailyDiagnosisReport(records, diagnoses, 2018, 4);

  assert.deepEqual(report.records.map((record) => [
    record.number,
    record.diagnosisName,
    record.age,
    record.sex,
    record.date,
  ]), [
    [1, 'Amoebiasis', 25, 'Male', 'Hidar 22, 2018'],
    [2, 'Amoebiasis', 28, 'Female', 'Hidar 28, 2018'],
    [3, 'Pneumonia', 52, 'Male', 'Hidar 21, 2018'],
    [4, 'Pneumonia', 46, 'Female', 'Hidar 25, 2018'],
    [5, 'Typhoid fever', 39, 'Female', 'Hidar 30, 2018'],
  ]);
  assert.equal(new Set(report.records.map((record) => record.number)).size, 5);
  assert.equal(report.monthName, 'Tahsas');
});

test('Hidar reporting period includes Tikimt 21 through Hidar 20 only', () => {
  const records = [
    encounter('start', 2019, 2, 21, 'official:amoebiasis', 'Amoebiasis', 25, 'Male'),
    encounter('before', 2019, 2, 20, 'official:amoebiasis', 'Amoebiasis', 26, 'Male'),
    encounter('end', 2019, 3, 20, 'official:amoebiasis', 'Amoebiasis', 27, 'Female'),
    encounter('after', 2019, 3, 21, 'official:amoebiasis', 'Amoebiasis', 28, 'Female'),
  ];

  const report = buildDailyDiagnosisReport(records, diagnoses, 2019, 3);

  assert.deepEqual(report.records.map(({ number, age, date }) => [number, age, date]), [
    [1, 25, 'Tikimt 21, 2019'],
    [2, 27, 'Hidar 20, 2019'],
  ]);
  assert.equal(report.monthName, 'Hidar');
});

test('Tikimt reporting period includes Meskerem 21 through Tikimt 20 only', () => {
  const records = [
    encounter('start', 2019, 1, 21, 'official:pneumonia', 'Pneumonia', 25, 'Male'),
    encounter('before', 2019, 1, 20, 'official:pneumonia', 'Pneumonia', 26, 'Male'),
    encounter('end', 2019, 2, 20, 'official:pneumonia', 'Pneumonia', 27, 'Female'),
    encounter('after', 2019, 2, 21, 'official:pneumonia', 'Pneumonia', 28, 'Female'),
  ];

  const report = buildDailyDiagnosisReport(records, diagnoses, 2019, 2);

  assert.deepEqual(report.records.map(({ number, age, date }) => [number, age, date]), [
    [1, 25, 'Meskerem 21, 2019'],
    [2, 27, 'Tikimt 20, 2019'],
  ]);
  assert.equal(report.monthName, 'Tikimt');
});

test('monthly patient PDFs filter each department and all classified departments', () => {
  const records = DEPARTMENTS.map(({ id }, index) => ({
    ...encounter(`department-${id}`, 2019, 2, 5, 'official:amoebiasis', 'Amoebiasis', 25 + index, 'Female'),
    department: id,
  }));
  records.push({
    ...encounter('unclassified', 2019, 2, 5, 'official:amoebiasis', 'Amoebiasis', 40, 'Male'),
    department: null,
  });

  DEPARTMENTS.forEach(({ id }) => {
    const report = buildDailyDiagnosisReport(records, diagnoses, 2019, 2, id);
    assert.equal(report.department, id);
    assert.deepEqual(report.records.map(({ number }) => number), [1]);
    assert.equal(report.records[0].age, 25 + DEPARTMENTS.findIndex((item) => item.id === id));
  });

  const allDepartmentsReport = buildDailyDiagnosisReport(
    records,
    diagnoses,
    2019,
    2,
    'ALL_DEPARTMENTS'
  );
  assert.equal(allDepartmentsReport.records.length, 3);
  assert.deepEqual(allDepartmentsReport.records.map(({ number }) => number), [1, 2, 3]);
});

test('daily patient PDFs match the exact Ethiopian date and selected department', () => {
  const records = DEPARTMENTS.map(({ id }, index) => ({
    ...encounter(`daily-${id}`, 2019, 2, 5, 'official:amoebiasis', 'Amoebiasis', 25 + index, 'Female'),
    department: id,
  }));
  records.push(
    {
      ...encounter('same-month-other-day', 2019, 2, 6, 'official:amoebiasis', 'Amoebiasis', 40, 'Male'),
      department: 'ADULT_OPD',
    },
    {
      ...encounter('unclassified-daily', 2019, 2, 5, 'official:amoebiasis', 'Amoebiasis', 41, 'Male'),
      department: null,
    },
    {
      ...records[0],
    }
  );

  DEPARTMENTS.forEach(({ id }, index) => {
    const report = buildEthiopianDailyDiagnosisReport(
      records,
      diagnoses,
      { year: 2019, month: 2, day: 5 },
      id
    );
    assert.equal(report.department, id);
    assert.equal(report.dailyDateLabel, '05 Tikimt 2019');
    assert.deepEqual(report.records.map(({ age }) => age), [25 + index]);
  });

  const allDepartmentsReport = buildEthiopianDailyDiagnosisReport(
    records,
    diagnoses,
    { year: 2019, month: 2, day: 5 },
    'ALL_DEPARTMENTS'
  );
  assert.equal(allDepartmentsReport.records.length, 3);
  assert.deepEqual(allDepartmentsReport.records.map(({ number }) => number), [1, 2, 3]);
  assert.throws(() => buildEthiopianDailyDiagnosisReport(
    records,
    diagnoses,
    { year: 2019, month: 2, day: 31 },
    'ALL_DEPARTMENTS'
  ), /valid Ethiopian encounter date/);
});

test('uses the patient-record diagnosis name and does not create catalog-only or empty rows', () => {
  const record = encounter(
    'renamed',
    2019,
    2,
    5,
    'official:amoebiasis',
    'Patient-record diagnosis',
    34,
    'Female'
  );
  const report = buildDailyDiagnosisReport([record], diagnoses, 2019, 2);
  const emptyReport = buildDailyDiagnosisReport([], diagnoses, 2019, 2);

  assert.equal(report.records[0].diagnosisName, 'Patient-record diagnosis');
  assert.equal(report.records[0].diagnosisCode, '1A07');
  assert.deepEqual(emptyReport.records, []);
});

test('generates a paginated A4 PDF with patient columns, repeated headings, and page numbers', async () => {
  const records = Array.from({ length: 40 }, (_, index) =>
    encounter(`patient-${index}`, 2019, 2, 5, 'official:amoebiasis', 'Amoebiasis', 20 + index, 'Female')
  );
  const report = buildDailyDiagnosisReport(records, diagnoses, 2019, 2);
  const pdf = await createDailyDiagnosisReportPdf(report);
  const output = Buffer.from(pdf.output('arraybuffer')).toString('latin1');

  assert.equal(output.slice(0, 4), '%PDF');
  assert.ok(output.includes('Buta Bedaso Health Center'));
  assert.ok(output.includes('MONTHLY DIAGNOSIS REPORT'));
  assert.ok(output.includes('Diagnosis Code'));
  assert.ok(output.includes('Diagnosis Name'));
  assert.ok(output.includes('Ethiopian Date'));
  assert.ok(output.includes('Tikimt 5, 2019'));
  assert.ok(output.includes('Page 1 of'));
  assert.ok(output.includes('Page 2 of'));
  assert.ok(pdf.internal.getNumberOfPages() > 1);
  const amoebiasisColors = createDiagnosisColorMap([
    'code:1A07|name:amoebiasis',
  ]).get('code:1a07|name:amoebiasis');
  assert.ok(output.includes('40 cases'));
  for (let page = 1; page <= pdf.internal.getNumberOfPages(); page += 1) {
    const pageContent = pdf.internal.pages[page].join('');
    assert.ok(pageContent.includes(pdfRgbOperator(amoebiasisColors.text)));
    assert.ok(pageContent.includes(pdfRgbOperator(amoebiasisColors.background, 2)));
  }
  assert.equal(
    (output.match(/Diagnosis Code/g) || []).length,
    pdf.internal.getNumberOfPages()
  );
  assert.ok(pdf.internal.pageSize.getWidth() > pdf.internal.pageSize.getHeight());
});

test('prints the selected department and date in the daily PDF heading', async () => {
  const record = {
    ...encounter('adult', 2019, 2, 5, 'official:amoebiasis', 'Amoebiasis', 30, 'Female'),
    department: 'ADULT_OPD',
  };
  const report = buildEthiopianDailyDiagnosisReport(
    [record],
    diagnoses,
    { year: 2019, month: 2, day: 5 },
    'ALL_DEPARTMENTS'
  );
  const pdf = await createDailyDiagnosisReportPdf(report);
  const output = Buffer.from(pdf.output('arraybuffer')).toString('latin1');

  assert.ok(output.includes('DAILY PATIENT RECORDS REPORT'));
  assert.ok(output.includes('ALL DEPARTMENTS'));
  assert.ok(output.includes('05 Tikimt 2019'));
});

test('separates diagnosis groups with a subtle top border', async () => {
  const records = ['Amoebiasis', 'Pneumonia'].map((diagnosisName, index) => ({
    number: index + 1,
    diagnosisCode: '',
    diagnosisName,
    age: 30,
    sex: 'Female',
    date: 'Tikimt 1, 2019',
  }));
  const pdf = await createDailyDiagnosisReportPdf({
    records,
    monthName: 'Tikimt',
    year: 2019,
  });
  const pageContent = pdf.internal.pages[1].join('');
  const colors = createDiagnosisColorMap(
    records.map(({ diagnosisName }) => `code:|name:${diagnosisName}`)
  );
  const output = Buffer.from(pdf.output('arraybuffer')).toString('latin1');

  assert.ok(pageContent.includes('1. w'));
  assert.ok(output.includes('1 case'));
  for (const { text, background } of colors.values()) {
    assert.ok(pageContent.includes(pdfRgbOperator(text)));
    assert.ok(pageContent.includes(pdfRgbOperator(background, 2)));
  }
});

test('diagnosis group colors and case counts use both code and name', async () => {
  const records = [
    { number: 1, diagnosisCode: 'A01', diagnosisName: 'Fever', age: 30, sex: 'Female', date: 'Tikimt 1, 2019' },
    { number: 2, diagnosisCode: 'A01', diagnosisName: 'Fever', age: 31, sex: 'Male', date: 'Tikimt 2, 2019' },
    { number: 3, diagnosisCode: 'A02', diagnosisName: 'Fever', age: 32, sex: 'Female', date: 'Tikimt 3, 2019' },
  ];
  const pdf = await createDailyDiagnosisReportPdf({
    records,
    monthName: 'Tikimt',
    year: 2019,
  });
  const output = Buffer.from(pdf.output('arraybuffer')).toString('latin1');
  const pageContent = pdf.internal.pages[1].join('');
  const colors = createDiagnosisColorMap([
    'code:a01|name:fever',
    'code:a02|name:fever',
  ]);
  const groupColors = [...colors.values()].map(({ background }) =>
    background.join(',')
  );

  assert.ok(output.includes('2 cases'));
  assert.ok(output.includes('1 case'));
  assert.equal(new Set(groupColors).size, 2);
  for (const { background } of colors.values()) {
    assert.ok(pageContent.includes(pdfRgbOperator(background, 2)));
  }
});
