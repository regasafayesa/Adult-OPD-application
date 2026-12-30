import { calculateMonthlyDiagnosisTotals, isGregorianAggregate } from './monthlyDiagnosisCounts.mjs';
import { matchesEthiopianReportingPeriod } from '../utils/ethiopianCalendar.js';

function normalizedName(value) {
  return String(value || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function diagnosisIdentity(entry, diagnoses) {
  const diagnosis = diagnoses.find((item) => item.id === entry.diagnosisId);
  const code = entry.diagnosisCode || diagnosis?.code;
  if (code) return `code:${String(code).trim().toUpperCase()}`;
  const id = entry.diagnosisId || diagnosis?.id;
  if (id) return `id:${String(id).replace(/^official:/, '')}`;
  return `name:${normalizedName(entry.diagnosis || entry.diagnosisName)}`;
}

function hasSummaryCounts(summary) {
  return calculateMonthlyDiagnosisTotals(summary).total > 0;
}

function summaryCellForEncounter(summary, encounter) {
  const age = Number(encounter.age);
  const ageGroup = age === 0
    ? 'below1'
    : age >= 1 && age < 5
      ? 'months12To59'
      : age >= 5 && age <= 14
        ? 'years5To14'
        : age >= 15 && age <= 29
          ? 'years15To29'
          : age >= 30 && age <= 64
            ? 'years30To64'
            : age >= 65 && age <= 120
              ? 'years65Plus'
              : '';
  const sex = encounter.sex === 'Female' ? 'Female' : encounter.sex === 'Male' ? 'Male' : '';
  return ageGroup && sex ? Number(summary[`${ageGroup}${sex[0].toUpperCase()}${sex.slice(1)}`]) > 0 : false;
}

function matchesEncounter(summary, encounter, diagnoses) {
  return !isGregorianAggregate(summary)
    && summary.department === encounter.department
    && diagnosisIdentity(summary, diagnoses) === diagnosisIdentity(encounter, diagnoses)
    && hasSummaryCounts(summary)
    && summaryCellForEncounter(summary, encounter)
    && matchesEthiopianReportingPeriod(
      encounter.date,
      summary.reportingYear,
      summary.reportingMonth
    );
}

export function hasMonthlyAggregateOverlap(encounter, summaries, diagnoses) {
  return summaries.some((summary) => matchesEncounter(summary, encounter, diagnoses));
}

export function hasIndividualEncounterOverlap(summary, records, diagnoses, year, month, department) {
  if (!hasSummaryCounts(summary)) return false;
  return records.some((record) =>
    !record.isDemo
    && record.department === department
    && diagnosisIdentity(summary, diagnoses) === diagnosisIdentity(record, diagnoses)
    && summaryCellForEncounter(summary, record)
    && matchesEthiopianReportingPeriod(record.date, year, month)
  );
}
