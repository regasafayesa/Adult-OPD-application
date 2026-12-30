import { isDepartment } from './departments.mjs';

export function createScannerEncounterEntry(row, diagnoses, department, id = row.recordId) {
  const diagnosis = diagnoses.find((item) =>
    item.id === row.diagnosisId && item.active !== false
  );
  if (!id) throw new Error('An encounter ID is required before importing.');
  if (!diagnosis) throw new Error('Select an active diagnosis before importing this encounter.');
  if (!isDepartment(department)) {
    throw new Error('Select a department before importing encounters.');
  }

  return {
    id,
    date: row.date,
    age: Number(row.age),
    sex: row.sex,
    diagnosis: diagnosis.name,
    diagnosisId: diagnosis.id,
    diagnosisCode: diagnosis.code || '',
    department,
  };
}

export function pendingScannerEncounterRows(extraction) {
  const importedIds = new Set(extraction?.importedEncounterRecordIds || []);
  return (extraction?.encounters || []).filter((row) => !importedIds.has(row.recordId));
}

export function reconcileScannerEncounterImport(extraction, attemptedRows, result) {
  const savedIds = new Set((result.savedRecords || []).map((record) => record.id));
  const importedEncounterRecordIds = [...new Set([
    ...(extraction.importedEncounterRecordIds || []),
    ...attemptedRows
      .filter((row) => savedIds.has(row.recordId))
      .map((row) => row.recordId),
  ])];
  const attemptedIds = new Set(attemptedRows.map((row) => row.recordId));
  const errorsById = new Map((result.errors || []).map((item) => [item.id, item.message]));
  const importErrors = [
    ...(extraction.importErrors || []).filter((item) => !attemptedIds.has(item.rowId)),
    ...attemptedRows
      .filter((row) => !savedIds.has(row.recordId))
      .map((row) => ({
        rowId: row.recordId,
        message: errorsById.get(row.recordId)
          || 'The cloud did not confirm this encounter. Review saved records before retrying.',
      })),
  ];

  return { ...extraction, importedEncounterRecordIds, importErrors };
}

export function scannerEncounterImportError(extraction, recordId) {
  return (extraction?.importErrors || []).find((item) => item.rowId === recordId)?.message || '';
}
