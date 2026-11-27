import {
  getEthiopianReportingPeriodBounds,
  ethiopianMonthName,
  getEthiopianDateParts,
  matchesEthiopianReportingPeriod,
} from '../utils/ethiopianCalendar.js';

function normalizedName(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

function getDiagnosis(record, diagnosesById, diagnosesByName) {
  const catalogDiagnosis = diagnosesById.get(String(record.diagnosisId || ''))
    || diagnosesByName.get(normalizedName(record.diagnosis));
  const name = String(record.diagnosis || '').trim() || catalogDiagnosis?.name || '';
  if (!name) throw new Error('An encounter in the selected reporting period has no diagnosis.');

  return {
    code: record.diagnosisCode || catalogDiagnosis?.code || '',
    name,
  };
}

export function buildDailyDiagnosisReport(records, diagnoses, yearValue, monthValue) {
  const year = Number(yearValue);
  const month = Number(monthValue);
  const bounds = getEthiopianReportingPeriodBounds({ year, month });
  if (!Number.isInteger(year) || year > 9999 || !bounds) {
    throw new Error('Select a valid Ethiopian year and month.');
  }

  const diagnosesById = new Map(diagnoses.map((item) => [String(item.id), item]));
  const diagnosesByName = new Map(diagnoses.map((item) => [normalizedName(item.name), item]));
  const monthName = ethiopianMonthName(month);
  const groups = new Map();
  const seenEncounterIds = new Set();

  records.forEach((record, index) => {
    if (record.isDemo) return;
    const date = getEthiopianDateParts(record.date);
    if (!date || !matchesEthiopianReportingPeriod(record.date, year, month)) return;
    if (record.id && seenEncounterIds.has(String(record.id))) return;
    if (record.id) seenEncounterIds.add(String(record.id));

    const diagnosis = getDiagnosis(record, diagnosesById, diagnosesByName);
    const identity = record.diagnosisId
      ? `id:${String(record.diagnosisId)}`
      : `name:${normalizedName(diagnosis.name)}`;
    if (!groups.has(identity)) {
      groups.set(identity, {
        diagnosisName: diagnosis.name,
        diagnosisCode: diagnosis.code,
        records: [],
      });
    }
    groups.get(identity).records.push({
      dateParts: date,
      date: `${ethiopianMonthName(date.month)} ${date.day}, ${date.year}`,
      diagnosisCode: diagnosis.code,
      diagnosisName: diagnosis.name,
      age: record.age,
      sex: record.sex,
      sourceIndex: index,
    });
  });

  const orderedGroups = [...groups.values()].sort((left, right) =>
    left.diagnosisName.localeCompare(right.diagnosisName)
      || left.diagnosisCode.localeCompare(right.diagnosisCode)
  );
  const patientRows = orderedGroups.flatMap((group) => group.records
    .sort((left, right) =>
      left.dateParts.year - right.dateParts.year
      || left.dateParts.month - right.dateParts.month
      || left.dateParts.day - right.dateParts.day
      || left.sourceIndex - right.sourceIndex
    ));

  return {
    year,
    month,
    monthName,
    records: patientRows.map(({ sourceIndex, dateParts, ...record }, index) => ({
      number: index + 1,
      ...record,
      dateParts,
    })),
  };
}
