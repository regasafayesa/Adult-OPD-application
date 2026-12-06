import {
  emptyMonthlyDiagnosisCounts,
  MONTHLY_DIAGNOSIS_COUNT_FIELDS,
} from './monthlyDiagnosisCounts.mjs';
import { isDepartment, monthlyDiagnosisCountIdentity } from './departments.mjs';

export function createScannerMonthlySummary(row, year, month, diagnoses, department) {
  const diagnosis = diagnoses.find((item) => item.id === row.diagnosisId);
  return {
    ...emptyMonthlyDiagnosisCounts(),
    ...Object.fromEntries(MONTHLY_DIAGNOSIS_COUNT_FIELDS.map((field) => [
      field,
      row[field],
    ])),
    id: row.id,
    facilityId: '',
    reportingYear: Number(year),
    reportingMonth: Number(month),
    reportingCalendar: 'ethiopian',
    department: department || row.department || null,
    diagnosisId: row.diagnosisId,
    diagnosisName: diagnosis?.name || row.diagnosis,
    diagnosisCode: diagnosis?.code || '',
    diagnosisSource: row.diagnosisId.startsWith('official:') ? 'official' : 'facility',
    registrationBookTotal: row.registrationBookTotal,
    discrepancyConfirmed: Boolean(row.discrepancyConfirmed),
    notes: '',
  };
}

export function recognizedScannerDepartment(extraction) {
  if (isDepartment(extraction?.department)) return extraction.department;
  const departments = [...new Set((extraction?.summaries || [])
    .map((summary) => summary.department)
    .filter(isDepartment))];
  return departments.length === 1 ? departments[0] : '';
}

export function pendingScannerMonthlyRows(extraction) {
  const importedIds = new Set(extraction?.importedSummaryRowIds || []);
  return (extraction?.summaries || []).filter((row) => !importedIds.has(row.id));
}

export function scannerMonthlyImportError(extraction, rowId) {
  return (extraction?.importErrors || []).find((item) => item.rowId === rowId)?.message || '';
}

export function reconcileScannerMonthlyImport(extraction, attemptedSummaries, result) {
  const savedIdentities = new Set((result.savedRecords || []).map(monthlyDiagnosisCountIdentity));
  const savedRowIds = attemptedSummaries
    .filter((summary) => savedIdentities.has(monthlyDiagnosisCountIdentity(summary)))
    .map((summary) => summary.id);
  const importedSummaryRowIds = [...new Set([
    ...(extraction.importedSummaryRowIds || []),
    ...savedRowIds,
  ])];
  const attemptedIds = new Set(attemptedSummaries.map((summary) => summary.id));
  const errorsByIdentity = new Map((result.errors || []).map((item) => [
    monthlyDiagnosisCountIdentity(item),
    item.message,
  ]));
  const importErrors = [
    ...(extraction.importErrors || []).filter((item) => !attemptedIds.has(item.rowId)),
    ...attemptedSummaries
      .filter((summary) => !savedIdentities.has(monthlyDiagnosisCountIdentity(summary)))
      .map((summary) => ({
        rowId: summary.id,
        message: errorsByIdentity.get(monthlyDiagnosisCountIdentity(summary))
          || 'The cloud did not confirm this summary. Review saved records before retrying.',
      })),
  ];

  return { ...extraction, importedSummaryRowIds, importErrors };
}
