import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CalendarDays,
  ClipboardList,
  Pencil,
  Plus,
  ScanLine,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import DiagnosisAutocomplete from '../components/common/DiagnosisAutocomplete';
import { SEX } from '../constants';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  calculateMonthlyDiagnosisTotals,
  emptyMonthlyDiagnosisCounts,
  MONTHLY_DIAGNOSIS_AGE_GROUPS,
  MONTHLY_DIAGNOSIS_COUNT_FIELDS,
  validateMonthlyDiagnosisCount,
} from '../services/monthlyDiagnosisCounts.mjs';
import {
  monthlyDiagnosisCountIdentity,
  DEPARTMENTS,
  isDepartment,
} from '../services/departments.mjs';
import {
  createScannerMonthlySummary,
  pendingScannerMonthlyRows,
  reconcileScannerMonthlyImport,
  scannerMonthlyImportError,
} from '../services/scannerMonthlySummaries.mjs';
import {
  createScannerEncounterEntry,
  pendingScannerEncounterRows,
  reconcileScannerEncounterImport,
  scannerEncounterImportError,
} from '../services/scannerEncounters.mjs';
import {
  hasIndividualEncounterOverlap,
  hasMonthlyAggregateOverlap,
} from '../services/scannerSourceOverlap.mjs';
import {
  createDocumentImport,
  deleteDocumentImportHistory,
  extractDocument,
  hashDocument,
  loadDocumentImportHistory,
  updateDocumentImport,
  validateDocumentFile,
} from '../services/documentImports';
import { resolveScannerDiagnosis } from '../services/scannerDiagnosisMatching.mjs';
import { createId } from '../services/storage';
import {
  appendExtractedEncounter,
  assignTodayToExtractedEncounters,
  removeExtractedEncounter,
  reviewedEncounterDate,
  todayEncounterDateISO,
  updateExtractedEncounter,
} from '../services/scannerEncounterDates.mjs';
import {
  daysInEthiopianMonth,
  ETHIOPIAN_MONTH_NAMES,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  ethiopianDateToGregorianISO,
  formatEthiopianDate,
  getEthiopianDateParts,
  ethiopianReportingPeriod,
} from '../utils/ethiopianCalendar';
import { validateEncounter } from '../utils/validation';
import './DocumentScanner.css';

const EMPTY_EXTRACTION = {
  documentType: '',
  reportingMonth: null,
  reportingYear: null,
  encounters: [],
  summaries: [],
  notes: [],
  importedEncounterRecordIds: [],
  importedSummaryRowIds: [],
  importErrors: [],
};

function normalizeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function DiagnosisConfirmation({ row, diagnosis, onConfirm, disabled = false }) {
  if (!row.diagnosisNeedsReview || !diagnosis) return null;

  return (
    <label className="aopd-diagnosis-confirm">
      <input
        type="checkbox"
        checked={Boolean(row.diagnosisConfirmed)}
        onChange={(event) => onConfirm(event.target.checked)}
        disabled={disabled}
      />
      Confirm diagnosis
    </label>
  );
}

function EthiopianEncounterDateEditor({ value, onSave, onCancel }) {
  const initialDate = getEthiopianDateParts(value) || getEthiopianDateParts(new Date());
  const [date, setDate] = useState({
    year: initialDate?.year || '',
    month: initialDate?.month || '',
    day: initialDate?.day || '',
  });
  const daysInMonth = daysInEthiopianMonth(Number(date.year), date.month);
  const gregorianDate = ethiopianDateToGregorianISO(date);

  function updatePart(part, nextValue) {
    setDate((current) => {
      const updated = { ...current, [part]: nextValue };
      if (part !== 'day' && updated.day
          && Number(updated.day) > daysInEthiopianMonth(Number(updated.year), updated.month)) {
        updated.day = '';
      }
      return updated;
    });
  }

  return (
    <div className="aopd-scanner-ethiopian-date-editor" role="dialog" aria-label="Edit Ethiopian date">
      <label>
        Year
        <input
          type="number"
          min="1"
          max="9999"
          step="1"
          value={date.year}
          onChange={(event) => updatePart('year', event.target.value)}
        />
      </label>
      <label>
        Month
        <select value={date.month} onChange={(event) => updatePart('month', Number(event.target.value) || '')}>
          <option value="">Select</option>
          {ETHIOPIAN_MONTH_NAMES.map((month, index) => (
            <option key={month} value={index + 1}>{month}</option>
          ))}
        </select>
      </label>
      <label>
        Day
        <select value={date.day} onChange={(event) => updatePart('day', Number(event.target.value) || '')}>
          <option value="">Select</option>
          {Array.from({ length: daysInMonth }, (_, index) => (
            <option key={index + 1} value={index + 1}>{index + 1}</option>
          ))}
        </select>
      </label>
      <div className="aopd-scanner-ethiopian-date-editor-actions">
        <button type="button" className="aopd-btn secondary" onClick={() => onSave(gregorianDate)} disabled={!gregorianDate}>
          Save date
        </button>
        <button type="button" className="aopd-btn secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function recognizedExtraction(extraction, diagnoses, documentType, { assignToday = false, now = new Date() } = {}) {
  if (documentType === 'individual') {
    const encounters = (extraction.encounters || []).map((row) => {
      const diagnosisResolution = resolveScannerDiagnosis(diagnoses, row);
      return {
        ...row,
        recordId: row.recordId || createId('enc'),
        date: assignToday ? null : reviewedEncounterDate(row.date),
        diagnosis: diagnosisResolution.diagnosis?.name || row.diagnosis || '',
        diagnosisId: diagnosisResolution.diagnosis?.id || '',
        originalDiagnosisText: diagnosisResolution.originalDiagnosisText,
        diagnosisRecognitionMethod: diagnosisResolution.diagnosisRecognitionMethod,
        diagnosisMatchConfidence: diagnosisResolution.diagnosisMatchConfidence,
        diagnosisNeedsReview: diagnosisResolution.diagnosisNeedsReview,
        diagnosisConfirmed: diagnosisResolution.diagnosisConfirmed,
        age: row.age == null ? '' : String(row.age),
        sex: row.sex === SEX.FEMALE || row.sex === SEX.MALE ? row.sex : '',
      };
    });
    return {
      ...EMPTY_EXTRACTION,
      ...extraction,
      encounters: assignToday ? assignTodayToExtractedEncounters(encounters, now) : encounters,
      summaries: [],
    };
  }
  return {
    ...EMPTY_EXTRACTION,
    ...extraction,
    encounters: [],
    summaries: (extraction.summaries || []).map((summary) => {
      const diagnosisResolution = resolveScannerDiagnosis(diagnoses, summary);
      return {
        ...summary,
        diagnosis: diagnosisResolution.diagnosis?.name || summary.diagnosis || '',
        diagnosisId: diagnosisResolution.diagnosis?.id || '',
        originalDiagnosisText: diagnosisResolution.originalDiagnosisText,
        diagnosisRecognitionMethod: diagnosisResolution.diagnosisRecognitionMethod,
        diagnosisMatchConfidence: diagnosisResolution.diagnosisMatchConfidence,
        diagnosisNeedsReview: diagnosisResolution.diagnosisNeedsReview,
        diagnosisConfirmed: diagnosisResolution.diagnosisConfirmed,
        ...Object.fromEntries(MONTHLY_DIAGNOSIS_COUNT_FIELDS.map((field) => [
          field,
          summary[field] == null ? '' : String(summary[field]),
        ])),
        registrationBookTotal: summary.registrationBookTotal == null
          ? ''
          : String(summary.registrationBookTotal),
        discrepancyConfirmed: false,
        id: summary.id || createId('aggregate'),
      };
    }),
  };
}

function fileSizeLabel(size) {
  return size < 1024 * 1024
    ? `${(size / 1024).toFixed(0)} KB`
    : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(status, importedEntries = 0) {
  if (['awaiting_review', 'draft'].includes(status) && importedEntries > 0) {
    return 'Partial import — retry remaining';
  }
  return ({
    uploaded: 'Uploaded',
    processing: 'Processing',
    awaiting_review: 'Awaiting Review',
    draft: 'Draft',
    imported: 'Imported',
    failed: 'Failed',
    cancelled: 'Cancelled',
  })[status] || status;
}

function fieldErrors(row, diagnoses) {
  const diagnosis = diagnoses.find((item) =>
    item.id === row.diagnosisId && item.active !== false
  );
  const errors = validateEncounter({
    date: row.date,
    age: row.age,
    sex: row.sex,
    diagnosis: diagnosis?.name || '',
  }, { diagnoses }).errors;
  if (row.diagnosisNeedsReview && !row.diagnosisConfirmed) {
    errors.diagnosis = 'Confirm the ESV match or select the correct diagnosis.';
  }
  return errors;
}

function isSameEncounter(left, right) {
  return left.date === right.date
    && Number(left.age) === Number(right.age)
    && left.sex === right.sex
    && normalizeName(left.diagnosis) === normalizeName(right.diagnosis);
}

function summaryStatus(row, year, month, diagnoses, existing, allRows, department, alreadyImported) {
  const candidate = createScannerMonthlySummary(row, year, month, diagnoses, department);
  const validation = validateMonthlyDiagnosisCount(candidate, { diagnoses });
  const errors = { ...validation.errors };
  if (!alreadyImported && existing.some((item) =>
    item.reportingCalendar !== 'gregorian'
    && Number(item.reportingYear) === Number(year)
    && Number(item.reportingMonth) === Number(month)
    && monthlyDiagnosisCountIdentity(item) === monthlyDiagnosisCountIdentity(candidate)
  )) {
    errors.conflict = 'A saved summary already exists for this diagnosis and reporting month. Reconcile it in Patient Entry under Registration-book counts before importing this sheet.';
  }
  if (allRows.some((item) => item.id !== row.id && item.diagnosisId
      && monthlyDiagnosisCountIdentity({
        diagnosisId: item.diagnosisId,
        department: department || item.department,
      }) === monthlyDiagnosisCountIdentity(candidate))) {
    errors.duplicate = 'The document contains this diagnosis more than once. Resolve the duplicate rows before importing.';
  }
  if (row.diagnosisNeedsReview && !row.diagnosisConfirmed) {
    errors.diagnosis = 'Confirm the ESV match or select the correct diagnosis.';
  }
  const totals = calculateMonthlyDiagnosisTotals(candidate);
  return { errors, totals, candidate };
}

export default function DocumentScanner() {
  const {
    facilityId,
    isCloud,
    role,
    diagnoses,
    records,
    monthlyDiagnosisCounts,
    addRecords,
    saveMonthlyDiagnosisCounts,
  } = useAdultOpd();
  const [documentType, setDocumentType] = useState('individual');
  const [file, setFile] = useState(null);
  const [department, setDepartment] = useState('');
  const [extraction, setExtraction] = useState(null);
  const [importId, setImportId] = useState('');
  const [period, setPeriod] = useState({ month: '', year: '' });
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
  const [sourceOverlapConfirmed, setSourceOverlapConfirmed] = useState(false);
  const [editingAgeId, setEditingAgeId] = useState('');
  const [editingDateId, setEditingDateId] = useState('');
  const [deletingHistoryId, setDeletingHistoryId] = useState('');
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!isCloud || !facilityId) {
      setHistory([]);
      setHistoryError('Document scanning requires a signed-in cloud facility and the migration.');
      return undefined;
    }
    let active = true;
    loadDocumentImportHistory(facilityId)
      .then((rows) => {
        if (active) {
          setHistory(rows);
          setHistoryError('');
        }
      })
      .catch((loadError) => {
        if (active) setHistoryError(loadError.message);
      });
    return () => {
      active = false;
    };
  }, [facilityId, isCloud]);

  const activeDiagnoses = useMemo(
    () => diagnoses.filter((item) => item.active !== false),
    [diagnoses]
  );
  const extractedRows = documentType === 'individual'
    ? extraction?.encounters || []
    : extraction?.summaries || [];
  const encounterReview = useMemo(() => {
    if (documentType !== 'individual' || !extraction) return [];
    return extraction.encounters.map((row, index) => {
      const encounter = { ...row, date: row.date || todayEncounterDateISO() };
      const alreadyImported = (extraction.importedEncounterRecordIds || []).includes(row.recordId);
      const errors = fieldErrors(encounter, diagnoses);
      const duplicate = !alreadyImported && (records.some((record) => isSameEncounter(encounter, record))
        || extraction.encounters.slice(0, index).some((previous) => isSameEncounter(encounter, previous)));
      const sourceOverlap = !alreadyImported && hasMonthlyAggregateOverlap({
        ...encounter,
        department: department || row.department || extraction.department,
      }, monthlyDiagnosisCounts, diagnoses);
      return {
        id: index,
        errors,
        duplicate,
        alreadyImported,
        sourceOverlap,
        importError: scannerEncounterImportError(extraction, row.recordId),
      };
    });
  }, [department, diagnoses, documentType, extraction, monthlyDiagnosisCounts, records]);

  const summaryReview = useMemo(() => {
    if (documentType !== 'monthly_tally' || !extraction) return [];
    return extraction.summaries.map((row) => {
      const alreadyImported = (extraction.importedSummaryRowIds || []).includes(row.id);
      const status = summaryStatus(
        row,
        period.year,
        period.month,
        diagnoses,
        monthlyDiagnosisCounts,
        extraction.summaries,
        department,
        alreadyImported
      );
      return {
        id: row.id,
        alreadyImported,
        importError: scannerMonthlyImportError(extraction, row.id),
        ...status,
        sourceOverlap: !alreadyImported && hasIndividualEncounterOverlap(
          status.candidate,
          records,
          diagnoses,
          period.year,
          period.month,
          department || row.department
        ),
      };
    });
  }, [department, diagnoses, documentType, extraction, monthlyDiagnosisCounts, period, records]);

  const invalidEncounterCount = encounterReview.filter((item) =>
    !item.alreadyImported && Object.keys(item.errors).length
  ).length;
  const potentialDuplicateCount = encounterReview.filter((item) =>
    !item.alreadyImported && item.duplicate
  ).length;
  const invalidSummaryCount = summaryReview.filter((item) =>
    !item.alreadyImported && Object.keys(item.errors).length
  ).length;
  const potentialSourceOverlapCount = documentType === 'individual'
    ? encounterReview.filter((item) => !item.alreadyImported && item.sourceOverlap).length
    : summaryReview.filter((item) => !item.alreadyImported && item.sourceOverlap).length;
  const selectedSummaryCounts = extraction?.summaries || [];
  const aggregateTotals = selectedSummaryCounts.reduce((result, row) => {
    const totals = calculateMonthlyDiagnosisTotals(row);
    const hasMissingCells = MONTHLY_DIAGNOSIS_COUNT_FIELDS.some((field) => row[field] === '');
    result.female += totals.female;
    result.male += totals.male;
    result.overall += totals.total;
    result.hasMissingCells ||= hasMissingCells;
    return result;
  }, { female: 0, male: 0, overall: 0, hasMissingCells: false });

  function chooseFile(nextFile) {
    setError('');
    setMessage('');
    setEditingAgeId('');
    setEditingDateId('');
    if (!nextFile) {
      setFile(null);
      setDepartment('');
      setExtraction(null);
      setImportId('');
      setProgress(0);
      setReviewConfirmed(false);
      setDuplicateConfirmed(false);
      setSourceOverlapConfirmed(false);
      return;
    }
    try {
      validateDocumentFile(nextFile);
    } catch (validationError) {
      setError(validationError.message);
      return;
    }
    setFile(nextFile);
    setExtraction(null);
    setImportId('');
    setReviewConfirmed(false);
    setDuplicateConfirmed(false);
    setSourceOverlapConfirmed(false);
    setProgress(0);
  }

  function updateEncounter(index, field, value) {
    setExtraction((previous) => ({
      ...previous,
      encounters: updateExtractedEncounter(previous.encounters, index, field, value).map((row, rowIndex) => {
        if (rowIndex !== index || field !== 'diagnosis') return row;
        const diagnosis = activeDiagnoses.find((item) => item.name === value);
        return {
          ...row,
          diagnosisId: diagnosis?.id || '',
          diagnosisRecognitionMethod: 'Manual Review',
          diagnosisMatchConfidence: diagnosis ? 1 : 0,
          diagnosisNeedsReview: !diagnosis,
          diagnosisConfirmed: Boolean(diagnosis),
        };
      }),
    }));
    setReviewConfirmed(false);
    setSourceOverlapConfirmed(false);
  }

  function updateReviewDepartment(value) {
    setDepartment(value);
    setExtraction((previous) => ({
      ...previous,
      department: value,
      departmentSelectionConfirmed: true,
    }));
    setReviewConfirmed(false);
    setDuplicateConfirmed(false);
    setSourceOverlapConfirmed(false);
  }

  function updateSummary(index, field, value) {
    setExtraction((previous) => ({
      ...previous,
      summaries: previous.summaries.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        const updated = { ...row, [field]: value };
        if (field === 'diagnosis') {
          const diagnosis = activeDiagnoses.find((item) => item.name === value);
          updated.diagnosisId = diagnosis?.id || '';
          updated.diagnosisRecognitionMethod = 'Manual Review';
          updated.diagnosisMatchConfidence = diagnosis ? 1 : 0;
          updated.diagnosisNeedsReview = !diagnosis;
          updated.diagnosisConfirmed = Boolean(diagnosis);
        }
        if (field === 'registrationBookTotal' || MONTHLY_DIAGNOSIS_COUNT_FIELDS.includes(field)) {
          updated.discrepancyConfirmed = false;
        }
        return updated;
      }),
    }));
    setReviewConfirmed(false);
    setSourceOverlapConfirmed(false);
  }

  async function refreshHistory() {
    const rows = await loadDocumentImportHistory(facilityId);
    setHistory(rows);
    setHistoryError('');
  }

  async function removeDocumentHistory(item) {
    if (!window.confirm(
      'Remove this entry from document import history? Previously imported patient or tally records will not be deleted.'
    )) return;
    setHistoryError('');
    setDeletingHistoryId(item.id);
    try {
      await deleteDocumentImportHistory(facilityId, item.id);
      setHistory((previous) => previous.filter((entry) => entry.id !== item.id));
    } catch (deleteError) {
      setHistoryError(deleteError.message);
    } finally {
      setDeletingHistoryId('');
    }
  }

  async function processDocument() {
    const scanStartedAt = new Date();
    setError('');
    setMessage('');
    if (!isDepartment(department)) {
      setError('Select a department before uploading a document.');
      return;
    }
    setProgress(5);
    setProcessing(true);
    let createdImportId = '';
    try {
      validateDocumentFile(file);
      const fileSha256 = await hashDocument(file);
      createdImportId = await createDocumentImport({
        facilityId,
        file,
        fileSha256,
        documentType,
      });
      setImportId(createdImportId);
      setProgress(20);
      await updateDocumentImport(facilityId, createdImportId, { status: 'processing' });
      setProgress(35);
      const result = await extractDocument({ facilityId, file, documentType });
      setProgress(85);
      const normalized = recognizedExtraction(result, activeDiagnoses, documentType, {
        assignToday: true,
        now: scanStartedAt,
      });
      const reviewableExtraction = {
        ...normalized,
        department,
        departmentSelectionConfirmed: true,
      };
      const reportingMonth = normalized.reportingMonth || null;
      const reportingYear = normalized.reportingYear || null;
      setExtraction(reviewableExtraction);
      setPeriod({
        month: reportingMonth ? String(reportingMonth) : '',
        year: reportingYear ? String(reportingYear) : '',
      });
      setReviewConfirmed(false);
      setDuplicateConfirmed(false);
      setSourceOverlapConfirmed(false);
      await updateDocumentImport(facilityId, createdImportId, {
        status: 'awaiting_review',
        extraction_result: reviewableExtraction,
        reporting_month: reportingMonth,
        reporting_year: reportingYear,
        recognized_entries: documentType === 'individual'
          ? normalized.encounters.length
          : normalized.summaries.length,
      });
      setProgress(100);
      setMessage('Extraction finished. Review every row; no information has been imported.');
      await refreshHistory();
    } catch (processError) {
      setError(processError.message || 'The document could not be processed.');
      if (createdImportId) {
        try {
          await updateDocumentImport(facilityId, createdImportId, { status: 'failed' });
          await refreshHistory();
        } catch (historyUpdateError) {
          setError(`${processError.message || 'The document could not be processed.'} Import history could not be updated: ${historyUpdateError.message}`);
        }
      }
    } finally {
      setProcessing(false);
    }
  }

  async function saveDraft() {
    if (!importId || !extraction) return;
    setError('');
    try {
      await updateDocumentImport(facilityId, importId, {
        status: 'draft',
        extraction_result: extraction,
        reporting_month: period.month ? Number(period.month) : null,
        reporting_year: period.year ? Number(period.year) : null,
        recognized_entries: extractedRows.length,
      });
      await refreshHistory();
      setMessage('Draft saved. The original document was not retained; reopen this draft from import history to continue reviewing.');
    } catch (draftError) {
      setError(draftError.message);
    }
  }

  async function cancelImport() {
    if (!importId) {
      setExtraction(null);
      setFile(null);
      setDepartment('');
      setEditingAgeId('');
      setEditingDateId('');
      setSourceOverlapConfirmed(false);
      setMessage('Review cancelled.');
      return;
    }
    setError('');
    try {
      await updateDocumentImport(facilityId, importId, {
        status: 'cancelled',
        extraction_result: null,
      });
      setExtraction(null);
      setFile(null);
      setDepartment('');
      setEditingAgeId('');
      setEditingDateId('');
      setImportId('');
      setSourceOverlapConfirmed(false);
      await refreshHistory();
      setMessage('Import cancelled. The original document was not retained.');
    } catch (cancelError) {
      setError(cancelError.message);
    }
  }

  async function markImported(importedEntries) {
    if (!importId) throw new Error('Import history could not be identified.');
    await updateDocumentImport(facilityId, importId, {
      status: 'imported',
      imported_at: new Date().toISOString(),
      imported_entries: importedEntries,
      extraction_result: null,
      reporting_month: period.month ? Number(period.month) : null,
      reporting_year: period.year ? Number(period.year) : null,
    });
    setExtraction(null);
    setFile(null);
    setDepartment('');
    setEditingAgeId('');
    setEditingDateId('');
    setSourceOverlapConfirmed(false);
    setMessage(`Import complete: ${importedEntries} ${documentType === 'individual' ? 'encounter(s)' : 'diagnosis summary row(s)'} confirmed saved.`);
    try {
      await refreshHistory();
    } catch (historyRefreshError) {
      setHistoryError(`Import was confirmed, but history could not be refreshed: ${historyRefreshError.message}`);
    }
  }

  async function importIndividualEncounters() {
    setError('');
    if (!isDepartment(department)) {
      setError('Select a department before importing encounters.');
      return;
    }
    const duplicateRequiresConfirm = potentialDuplicateCount > 0 && !duplicateConfirmed;
    if (invalidEncounterCount || duplicateRequiresConfirm
        || (potentialSourceOverlapCount > 0 && !sourceOverlapConfirmed)
        || !reviewConfirmed) return;
    setProcessing(true);
    try {
      const pendingRows = pendingScannerEncounterRows(extraction);
      const entries = pendingRows.map((row) => createScannerEncounterEntry(
        row,
        activeDiagnoses,
        department,
        row.recordId || createId('enc')
      ));
      const result = await addRecords(entries);
      if (!result.ok) throw new Error(result.error);
      const updatedExtraction = reconcileScannerEncounterImport(extraction, pendingRows, result);
      setExtraction(updatedExtraction);
      const importedEntries = updatedExtraction.importedEncounterRecordIds.length;
      if (pendingScannerEncounterRows(updatedExtraction).length > 0) {
        await updateDocumentImport(facilityId, importId, {
          status: 'awaiting_review',
          imported_entries: importedEntries,
          recognized_entries: extraction.encounters.length,
          extraction_result: updatedExtraction,
        });
        setError(`${importedEntries} of ${extraction.encounters.length} encounter(s) were confirmed saved. Saved rows are marked and will not be retried; correct or retry the remaining rows.`);
        await refreshHistory();
        return;
      }
      await markImported(importedEntries);
    } catch (importError) {
      setError(importError.message || 'The encounters could not be imported.');
    } finally {
      setProcessing(false);
    }
  }

  async function importMonthlySummaries() {
    setError('');
    if (!isDepartment(department)) {
      setError('Select a department before importing summaries.');
      return;
    }
    if (invalidSummaryCount || (potentialSourceOverlapCount > 0 && !sourceOverlapConfirmed)
        || !reviewConfirmed) return;
    setProcessing(true);
    try {
      const pendingRows = pendingScannerMonthlyRows(extraction);
      const summaries = pendingRows.map((row) =>
        createScannerMonthlySummary(row, period.year, period.month, activeDiagnoses, department)
      );
      if (summaries.length === 0) {
        await markImported((extraction.importedSummaryRowIds || []).length);
        return;
      }
      const result = await saveMonthlyDiagnosisCounts(summaries);
      if (!result.ok) throw new Error(result.error);
      const updatedExtraction = reconcileScannerMonthlyImport(extraction, summaries, result);
      setExtraction(updatedExtraction);
      const importedEntries = updatedExtraction.importedSummaryRowIds.length;
      if (pendingScannerMonthlyRows(updatedExtraction).length > 0) {
        try {
          await updateDocumentImport(facilityId, importId, {
            status: 'awaiting_review',
            imported_entries: importedEntries,
            recognized_entries: extraction.summaries.length,
            extraction_result: updatedExtraction,
            reporting_month: period.month ? Number(period.month) : null,
            reporting_year: period.year ? Number(period.year) : null,
          });
        } catch (historyError) {
          throw new Error(
            `${result.savedRecords.length} summary row(s) were confirmed saved, but import progress could not be recorded: ${historyError.message}. Do not refresh until import history is updated.`
          );
        }
        await refreshHistory();
        setError(
          `${result.savedRecords.length} of ${summaries.length} pending summary row(s) were confirmed saved. Saved rows are marked and will not be retried; correct or retry the remaining rows.`
        );
        return;
      }
      await markImported(importedEntries);
    } catch (importError) {
      setError(importError.message || 'The summaries could not be imported.');
    } finally {
      setProcessing(false);
    }
  }

  function resumeDraft(row) {
    if (!row.extraction_result) return;
    setDocumentType(row.document_type);
    const restoredExtraction = recognizedExtraction(
      row.extraction_result,
      activeDiagnoses,
      row.document_type
    );
    setExtraction(restoredExtraction);
    const retainedDepartment = restoredExtraction.departmentSelectionConfirmed
      && isDepartment(restoredExtraction.department);
    setDepartment(retainedDepartment ? restoredExtraction.department : '');
    setImportId(row.id);
    setPeriod({
      month: row.reporting_month ? String(row.reporting_month) : '',
      year: row.reporting_year ? String(row.reporting_year) : '',
    });
    setFile(null);
    setReviewConfirmed(false);
    setDuplicateConfirmed(false);
    setSourceOverlapConfirmed(false);
    setEditingAgeId('');
    setEditingDateId('');
    setError('');
    setMessage(retainedDepartment
      ? 'Draft restored. The original document is not stored; review the saved extraction before importing.'
      : 'Draft restored. Select a department before importing; the original document is not stored.');
  }

  const canEdit = role === 'owner' || role === 'admin' || role === 'data_entry';
  const departmentLocked = processing || (documentType === 'individual'
    ? (extraction?.importedEncounterRecordIds || []).length > 0
    : (extraction?.importedSummaryRowIds || []).length > 0);
  const isValidPeriod = Number.isInteger(Number(period.year))
    && Number(period.year) >= 2 && Number(period.year) <= 9999
    && Number.isInteger(Number(period.month)) && Number(period.month) >= 1 && Number(period.month) <= 12;
  const recognizedRecordCount = extractedRows.length;
  const recognizedDiagnosisCount = documentType === 'individual'
    ? new Set((extraction?.encounters || []).map((row) => row.diagnosisId || row.diagnosis).filter(Boolean)).size
    : (extraction?.summaries || []).length;
  const reviewIssueCount = documentType === 'individual'
    ? invalidEncounterCount + potentialDuplicateCount + Number(potentialSourceOverlapCount > 0)
    : invalidSummaryCount + Number(potentialSourceOverlapCount > 0);
  const encounterPeriods = [...new Set((extraction?.encounters || [])
    .map((row) => ethiopianReportingPeriod(row.date || todayEncounterDateISO()))
    .filter(({ reportingMonth, reportingYear }) => reportingMonth && reportingYear)
    .map(({ reportingMonth, reportingYear }) => `${reportingMonth}/${reportingYear}`))];
  const reportingPeriodLabel = documentType === 'individual'
    ? encounterPeriods.length === 1
      ? `${ETHIOPIAN_REPORTING_MONTH_NAMES[Number(encounterPeriods[0].split('/')[0]) - 1]} ${encounterPeriods[0].split('/')[1]} E.C.`
      : encounterPeriods.length > 1 ? `${encounterPeriods.length} months` : 'Not detected'
    : period.month && period.year
      ? `${ETHIOPIAN_REPORTING_MONTH_NAMES[Number(period.month) - 1]} ${period.year} E.C.`
      : 'Not detected';

  function addExtractionRow() {
    setReviewConfirmed(false);
    setDuplicateConfirmed(false);
    setSourceOverlapConfirmed(false);
    if (documentType === 'individual') {
      setExtraction((previous) => ({
        ...previous,
        encounters: appendExtractedEncounter(previous.encounters, {
          recordId: createId('enc'),
          diagnosis: '', diagnosisId: '', age: '', sex: '',
          confidence: 0, issues: ['Manually added; verify against the document.'], page: null,
        }),
      }));
      return;
    }

    setExtraction((previous) => ({
      ...previous,
      summaries: [...previous.summaries, {
        ...emptyMonthlyDiagnosisCounts(),
        ...Object.fromEntries(MONTHLY_DIAGNOSIS_COUNT_FIELDS.map((field) => [field, ''])),
        diagnosis: '', diagnosisId: '', registrationBookTotal: '',
        discrepancyConfirmed: false, confidence: 0,
        issues: ['Manually added; verify against the document.'], page: null, id: createId('aggregate'),
      }],
    }));
  }

  return (
    <main className="aopd-page aopd-document-scanner">
      <header className="aopd-scanner-heading">
        <div>
          <h2>AI Document Scanner</h2>
          <p className="aopd-lede">Upload an OPD document, review the extracted information, then explicitly import verified entries.</p>
        </div>
        <span className="aopd-scanner-icon" aria-hidden="true"><ScanLine size={30} /></span>
      </header>

      {(!isCloud || !facilityId || !canEdit) && (
        <p className="aopd-error" role="alert">
          The scanner is available to authorized facility staff in cloud mode only. Manual patient and aggregate entry remain available.
        </p>
      )}

      {!extraction && (
      <section className="aopd-scanner-setup" aria-label="Document type and upload">
        {!extraction && (
          <label className="aopd-scanner-department">
            <span>Department</span>
            <select
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              required
              disabled={processing}
            >
              <option value="">Select department</option>
              {DEPARTMENTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        )}
        <fieldset className="aopd-document-types" disabled={processing || Boolean(extraction)}>
          <legend>Select document type</legend>
          <label>
            <input
              type="radio"
              name="documentType"
              value="individual"
              checked={documentType === 'individual'}
              onChange={() => setDocumentType('individual')}
            />
            <span>
              <strong>Individual Patient Registration</strong>
              <small>Extract age, sex, and diagnosis. All encounters start on today’s Ethiopian date; changing a date updates that row and all following rows.</small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              name="documentType"
              value="monthly_tally"
              checked={documentType === 'monthly_tally'}
              onChange={() => setDocumentType('monthly_tally')}
            />
            <span>
              <strong>Monthly OPD Tally Sheet</strong>
              <small>Extract diagnosis-specific Female/Male counts for the six reporting age groups.</small>
            </span>
          </label>
        </fieldset>

        <div
          className={`aopd-document-dropzone${dragging ? ' is-dragging' : ''}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            chooseFile(event.dataTransfer.files[0]);
          }}
        >
          <input
            id="aopd-document-file"
            type="file"
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            onChange={(event) => {
              chooseFile(event.target.files[0]);
              event.target.value = '';
            }}
            disabled={processing || !isCloud || !canEdit}
          />
          <label htmlFor="aopd-document-file">
            <strong>Drop an OPD document here</strong>
            <span>or browse for a JPG, PNG, or PDF (maximum 10 MB)</span>
            <span className="aopd-btn secondary">Browse files</span>
          </label>
          {file && (
            <div className="aopd-document-file-info">
              <span>{file.name} · {fileSizeLabel(file.size)}</span>
              <button
                type="button"
                className="aopd-btn secondary"
                onClick={() => chooseFile(null)}
                disabled={processing}
              >
                Remove
              </button>
            </div>
          )}
          <button
            type="button"
            className="aopd-btn"
            onClick={processDocument}
            disabled={!file || processing || !isCloud || !canEdit || Boolean(extraction)}
          >
            {processing && !extraction ? 'Processing document…' : 'Upload and recognize'}
          </button>
          {processing && !extraction && (
            <div className="aopd-document-progress" role="status" aria-live="polite">
              <progress max="100" value={progress} />
              <span>{progress < 35 ? 'Preparing secure upload…' : 'Recognizing document structure and handwriting…'}</span>
            </div>
          )}
        </div>
      </section>
      )}

      {error && <p className="aopd-error" role="alert">{error}</p>}
      {message && <p className="aopd-success" role="status">{message}</p>}

      {extraction && (
        <section className="aopd-scanner-review" aria-labelledby="aopd-scanner-review-title">
          <div className="aopd-scanner-section-heading">
            <div>
              <span className="aopd-scanner-eyebrow">DOCUMENT REVIEW</span>
              <h3 id="aopd-scanner-review-title">Review Extraction</h3>
              <p>Uncertain fields require correction. No data is imported until you confirm.</p>
            </div>
            <div className="aopd-scanner-review-controls">
              <button type="button" className="aopd-btn secondary" onClick={cancelImport} disabled={processing}>
                Cancel Import
              </button>
              <button type="button" className="aopd-btn" onClick={addExtractionRow} disabled={processing}>
                <Plus size={16} aria-hidden="true" />
                Add Row
              </button>
            </div>
          </div>

          <div className="aopd-scanner-summary-cards" aria-label="Extraction summary">
            <article className="aopd-scanner-summary-card">
              <span className="aopd-summary-card-icon" aria-hidden="true"><ClipboardList size={20} /></span>
              <div><small>Recognized records</small><strong>{recognizedRecordCount}</strong></div>
            </article>
            <article className="aopd-scanner-summary-card">
              <span className="aopd-summary-card-icon" aria-hidden="true"><Stethoscope size={20} /></span>
              <div><small>Diagnoses</small><strong>{recognizedDiagnosisCount}</strong></div>
            </article>
            <article className="aopd-scanner-summary-card">
              <span className="aopd-summary-card-icon" aria-hidden="true"><CalendarDays size={20} /></span>
              <div><small>Reporting period</small><strong>{reportingPeriodLabel}</strong></div>
            </article>
            <article className={`aopd-scanner-summary-card${reviewIssueCount ? ' is-attention' : ''}`}>
              <span className="aopd-summary-card-icon" aria-hidden="true">
                {reviewIssueCount ? <AlertCircle size={20} /> : <BadgeCheck size={20} />}
              </span>
              <div><small>Review status</small><strong>{reviewIssueCount ? `${reviewIssueCount} review item(s)` : 'Ready to verify'}</strong></div>
            </article>
          </div>

          <label className="aopd-scanner-department">
            <span>Department</span>
            <select
              value={department}
              onChange={(event) => updateReviewDepartment(event.target.value)}
              required
              disabled={departmentLocked}
            >
              <option value="">Select department</option>
              {DEPARTMENTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>

          <div className="aopd-document-review-grid">
            <section className="aopd-document-extracted" aria-label="Extracted information">
              {documentType === 'individual' ? (
                <>
                  <div className="aopd-scanner-section-heading">
                    <div>
                      <h4>Individual encounters</h4>
                      <p>Edit each field and resolve any highlighted items before importing.</p>
                    </div>
                  </div>
                  <div className="aopd-document-table-wrap aopd-encounter-table-wrap">
                    <table className="aopd-document-table aopd-encounter-table">
                      <thead><tr><th>Ethiopian Date</th><th>Diagnosis</th><th>Code</th><th>Age</th><th>Sex</th><th>Actions</th></tr></thead>
                      <tbody>
                        {extraction.encounters.map((row, index) => {
                          const review = encounterReview[index];
                          const encounterDate = row.date || todayEncounterDateISO();
                          const selectedDiagnosis = activeDiagnoses.find((diagnosis) => diagnosis.id === row.diagnosisId);
                          const isEditingRow = editingAgeId === row.recordId || editingDateId === row.recordId;
                          return (
                            <tr key={`encounter-${index}`} className={isEditingRow ? 'is-being-edited' : ''}>
                              <td data-label="Ethiopian Date" className={review.errors.date ? 'has-uncertain-field' : ''}>
                                <div className="aopd-encounter-date-cell">
                                  <time dateTime={encounterDate}>
                                    {formatEthiopianDate(encounterDate)}
                                  </time>
                                  {editingDateId === row.recordId ? (
                                    <EthiopianEncounterDateEditor
                                      key={`${row.recordId}-${encounterDate}`}
                                      value={encounterDate}
                                      onSave={(date) => {
                                        updateEncounter(index, 'date', date);
                                        setEditingDateId('');
                                      }}
                                      onCancel={() => setEditingDateId('')}
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      className="aopd-scanner-edit-date"
                                      aria-label={`Edit encounter ${index + 1} date`}
                                      onClick={() => setEditingDateId(row.recordId)}
                                      disabled={processing || records.some((record) => record.id === row.recordId)}
                                    >
                                      <CalendarDays size={14} aria-hidden="true" />
                                      Edit date
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td data-label="Diagnosis" className={review.errors.diagnosis ? 'has-uncertain-field' : ''}>
                                {review.alreadyImported
                                  ? <strong>{row.diagnosis || 'Diagnosis unavailable'}</strong>
                                  : <DiagnosisAutocomplete
                                    diagnoses={activeDiagnoses}
                                    value={row.diagnosis}
                                    onChange={(value) => updateEncounter(index, 'diagnosis', value)}
                                    inputTitle={row.diagnosis}
                                    showSelectedCode={false}
                                  />}
                                <DiagnosisConfirmation
                                  row={row}
                                  diagnosis={selectedDiagnosis}
                                  onConfirm={(value) => updateEncounter(index, 'diagnosisConfirmed', value)}
                                  disabled={review.alreadyImported}
                                />
                              </td>
                              <td data-label="Code">
                                <span className="aopd-diagnosis-code-cell">{selectedDiagnosis?.code || '—'}</span>
                              </td>
                              <td data-label="Age" className={review.errors.age ? 'has-uncertain-field' : ''}>
                                <span className="aopd-field-value">{row.age || '—'}</span>
                              </td>
                              <td data-label="Sex" className={review.errors.sex ? 'has-uncertain-field' : ''}>
                                <select aria-label={`Encounter ${index + 1} sex`} value={row.sex} onChange={(event) => updateEncounter(index, 'sex', event.target.value)} disabled={review.alreadyImported}>
                                  <option value="">Unclear</option>
                                  <option value={SEX.FEMALE}>Female</option>
                                  <option value={SEX.MALE}>Male</option>
                                </select>
                              </td>
                              <td data-label="Actions">
                                <div className="aopd-scanner-row-actions">
                                  <button
                                    type="button"
                                    className="aopd-row-edit"
                                    aria-label={`Edit age for encounter ${index + 1}`}
                                    aria-expanded={editingAgeId === row.recordId}
                                    onClick={() => setEditingAgeId((current) => current === row.recordId ? '' : row.recordId)}
                                    disabled={review.alreadyImported}
                                  >
                                    <Pencil size={14} aria-hidden="true" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="aopd-row-remove"
                                    aria-label={`Remove encounter ${index + 1}`}
                                    onClick={() => setExtraction((previous) => ({ ...previous, encounters: removeExtractedEncounter(previous.encounters, index) }))}
                                    disabled={review.alreadyImported}
                                  >
                                    <Trash2 size={14} aria-hidden="true" />
                                    Remove
                                  </button>
                                  {editingAgeId === row.recordId && (
                                    <div className="aopd-scanner-age-popover">
                                      <label>
                                        Age
                                        <input
                                          aria-label={`Encounter ${index + 1} age`}
                                          type="number"
                                          min="0"
                                          max="120"
                                          value={row.age}
                                          onChange={(event) => updateEncounter(index, 'age', event.target.value)}
                                        />
                                      </label>
                                      <button type="button" className="aopd-scanner-popover-close" onClick={() => setEditingAgeId('')}>
                                        Done
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {extraction.encounters.length === 0 && <tr><td colSpan="6">No encounters extracted. Add a row or cancel.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <p className="aopd-scanner-summary">
                    {extraction.encounters.length} row(s) · {extraction.encounters.length - invalidEncounterCount} valid · {invalidEncounterCount} invalid · {potentialDuplicateCount} potential duplicate(s)
                  </p>
                  {extraction.notes?.map((note, index) => <p className="aopd-warn-text" key={index}>{note}</p>)}
                  {potentialDuplicateCount > 0 && (
                    <label className="aopd-scanner-check">
                      <input type="checkbox" checked={duplicateConfirmed} onChange={(event) => setDuplicateConfirmed(event.target.checked)} />
                      I reviewed the potential duplicates and want to import them.
                    </label>
                  )}
                </>
              ) : (
                <>
                  <div className="aopd-scanner-section-heading">
                    <div>
                      <h4>Monthly diagnosis summaries</h4>
                      <p>Verify diagnosis counts and reporting period before confirming.</p>
                    </div>
                  </div>
                  <div className="aopd-period-selectors">
                      <label>Ethiopian month
                        <select
                          value={period.month}
                          onChange={(event) => { setPeriod((current) => ({ ...current, month: event.target.value })); setReviewConfirmed(false); setSourceOverlapConfirmed(false); }}
                          disabled={processing || (extraction.importedSummaryRowIds || []).length > 0}
                        >
                        <option value="">Select month</option>
                        {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                      </select>
                    </label>
                    <label>Ethiopian year
                        <input
                          type="number"
                          min="2"
                          max="9999"
                          value={period.year}
                          onChange={(event) => { setPeriod((current) => ({ ...current, year: event.target.value })); setReviewConfirmed(false); setSourceOverlapConfirmed(false); }}
                          disabled={processing || (extraction.importedSummaryRowIds || []).length > 0}
                        />
                    </label>
                      {!isValidPeriod && <span className="aopd-error-text">Select a reporting month and an Ethiopian reporting year of 2 or later.</span>}
                  </div>
                  <div className="aopd-document-table-wrap">
                    <table className="aopd-document-table aopd-tally-table">
                      <thead>
                        <tr>
                          <th rowSpan="2">Diagnosis</th>
                          {MONTHLY_DIAGNOSIS_AGE_GROUPS.map((group) => <th key={group.key} colSpan="2">{group.label}</th>)}
                          <th rowSpan="2">Book total</th><th rowSpan="2">Review</th><th rowSpan="2" />
                        </tr>
                        <tr>{MONTHLY_DIAGNOSIS_AGE_GROUPS.flatMap((group) => [
                          <th key={`${group.key}-f`}>F</th>,
                          <th key={`${group.key}-m`}>M</th>,
                        ])}</tr>
                      </thead>
                      <tbody>
                        {extraction.summaries.map((row, index) => {
                          const review = summaryReview[index];
                          const selectedDiagnosis = activeDiagnoses.find((item) => item.id === row.diagnosisId);
                          return (
                            <tr key={row.id} className={Object.keys(review.errors).length ? 'has-review-error' : ''}>
                              <td className="aopd-tally-diagnosis">
                                {review.alreadyImported
                                  ? <strong>{row.diagnosis || 'Diagnosis unavailable'}</strong>
                                  : <DiagnosisAutocomplete diagnoses={activeDiagnoses} value={row.diagnosis} onChange={(value) => updateSummary(index, 'diagnosis', value)} />}
                                <DiagnosisConfirmation
                                  row={row}
                                  diagnosis={selectedDiagnosis}
                                  onConfirm={(value) => updateSummary(index, 'diagnosisConfirmed', value)}
                                  disabled={review.alreadyImported}
                                />
                                {selectedDiagnosis?.code && (
                                  <small className="aopd-diagnosis-code-cell">{selectedDiagnosis.code}</small>
                                )}
                              </td>
                              {MONTHLY_DIAGNOSIS_AGE_GROUPS.flatMap((group) => [
                                <td key={`${group.key}-f`}><input aria-label={`${row.diagnosis || `Row ${index + 1}`} ${group.label} Female`} type="number" min="0" value={row[group.femaleField]} onChange={(event) => updateSummary(index, group.femaleField, event.target.value)} disabled={review.alreadyImported} /></td>,
                                <td key={`${group.key}-m`}><input aria-label={`${row.diagnosis || `Row ${index + 1}`} ${group.label} Male`} type="number" min="0" value={row[group.maleField]} onChange={(event) => updateSummary(index, group.maleField, event.target.value)} disabled={review.alreadyImported} /></td>,
                              ])}
                              <td><input aria-label={`Row ${index + 1} registration book total`} type="number" min="0" value={row.registrationBookTotal} onChange={(event) => updateSummary(index, 'registrationBookTotal', event.target.value)} disabled={review.alreadyImported} /></td>
                              <td className="aopd-tally-review">
                                <span>Calculated: F {review.totals.female}, M {review.totals.male}, Total {review.totals.total}</span>
                                {review.alreadyImported && <strong>Imported; excluded from retry.</strong>}
                                {Object.entries(review.errors).map(([field, detail]) => <small className="aopd-error-text" key={field}>{field}: {detail}</small>)}
                                {review.importError && <small className="aopd-error-text">Import: {review.importError}</small>}
                                {review.sourceOverlap && <small className="aopd-warn-text">Saved individual encounters may already be represented by this summary.</small>}
                                {row.issues?.map((issue, issueIndex) => <small className="aopd-warn-text" key={issueIndex}>{issue}</small>)}
                                {row.registrationBookTotal !== '' && Number(row.registrationBookTotal) !== review.totals.total && (
                                  <label className="aopd-scanner-check">
                                    <input type="checkbox" checked={Boolean(row.discrepancyConfirmed)} onChange={(event) => updateSummary(index, 'discrepancyConfirmed', event.target.checked)} />
                                    Confirm difference
                                  </label>
                                )}
                              </td>
                              <td><button type="button" className="aopd-row-remove" onClick={() => setExtraction((previous) => ({ ...previous, summaries: previous.summaries.filter((_, rowIndex) => rowIndex !== index) }))} disabled={review.alreadyImported}>Remove</button></td>
                            </tr>
                          );
                        })}
                        {extraction.summaries.length === 0 && <tr><td colSpan="16">No tally rows extracted. Add a row or cancel.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  {extraction.summaries.length > 0 && (
                    <p className="aopd-scanner-summary">
                      {extraction.summaries.length} diagnosis row(s) · Female {aggregateTotals.hasMissingCells ? 'at least ' : ''}{aggregateTotals.female} · Male {aggregateTotals.hasMissingCells ? 'at least ' : ''}{aggregateTotals.male} · Overall {aggregateTotals.hasMissingCells ? 'at least ' : ''}{aggregateTotals.overall} · {invalidSummaryCount} row(s) need correction
                    </p>
                  )}
                  <p className="aopd-warn-text">A matching saved diagnosis/month blocks import to prevent overwriting or double-counting. Reconcile it in Patient Entry under Registration-book counts first.</p>
                  {extraction.notes?.map((note, index) => <p className="aopd-warn-text" key={index}>{note}</p>)}
                </>
              )}

              {potentialSourceOverlapCount > 0 && (
                <>
                  <p className="aopd-warn-text" role="alert">
                    {potentialSourceOverlapCount} row(s) match data already saved in the other reporting source.
                    Monthly and yearly reports add the sources together. Do not import data that represents the same visits.
                  </p>
                  <label className="aopd-scanner-check">
                    <input
                      type="checkbox"
                      checked={sourceOverlapConfirmed}
                      onChange={(event) => setSourceOverlapConfirmed(event.target.checked)}
                    />
                    I confirmed these rows do not duplicate data already saved in the other source.
                  </label>
                </>
              )}

              <label className="aopd-scanner-check aopd-review-confirm">
                <input type="checkbox" checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} />
                I reviewed the source and all extracted information. Import only the corrected rows shown above.
              </label>
              <div className="aopd-scanner-actions">
                <button
                  type="button"
                  className="aopd-btn"
                  onClick={documentType === 'individual' ? importIndividualEncounters : importMonthlySummaries}
                  disabled={
                    processing || !reviewConfirmed || !extractedRows.length
                    || !isDepartment(department)
                    || (potentialSourceOverlapCount > 0 && !sourceOverlapConfirmed)
                    || (documentType === 'individual'
                      ? invalidEncounterCount > 0 || (potentialDuplicateCount > 0 && !duplicateConfirmed)
                      : invalidSummaryCount > 0 || !isValidPeriod)
                  }
                >
                  {processing ? 'Importing…' : 'Accept and Import'}
                </button>
                <button type="button" className="aopd-btn secondary" onClick={saveDraft} disabled={processing || !importId}>
                  Save as Draft
                </button>
                <button type="button" className="aopd-btn secondary" onClick={cancelImport} disabled={processing}>
                  Cancel Import
                </button>
              </div>
            </section>
          </div>
        </section>
      )}

      <section className="aopd-document-history" aria-labelledby="aopd-document-history-heading">
        <div className="aopd-scanner-section-heading">
          <div>
            <h3 id="aopd-document-history-heading">Document Import History</h3>
            <p>History stores document metadata and draft extraction only. Original scans are not retained.</p>
          </div>
          <button type="button" className="aopd-btn secondary" onClick={() => refreshHistory().catch((loadError) => setHistoryError(loadError.message))}>
            Refresh
          </button>
        </div>
        {historyError && <p className="aopd-error" role="alert">{historyError}</p>}
        <div className="aopd-document-table-wrap">
          <table className="aopd-document-table">
            <thead><tr><th>Document</th><th>Type</th><th>Uploaded</th><th>Period</th><th>Status</th><th>Recognized / imported</th><th /></tr></thead>
            <tbody>
              {history.length === 0 && <tr><td colSpan="7">No document imports have been recorded.</td></tr>}
              {history.map((item) => (
                <tr key={item.id}>
                  <td>{item.file_name}<small>{fileSizeLabel(item.file_size_bytes)}</small></td>
                  <td>{item.document_type === 'individual' ? 'Patient registration' : 'Monthly tally'}</td>
                  <td>{new Date(item.created_at).toLocaleString()}<small>Staff ID: {item.uploaded_by?.slice(0, 8) || '—'}</small></td>
                  <td>{item.reporting_month && item.reporting_year ? `Month ${item.reporting_month}, ${item.reporting_year}` : '—'}</td>
                  <td>{statusLabel(item.status, item.imported_entries)}</td>
                  <td>{item.recognized_entries} / {item.imported_entries}</td>
                  <td>
                    {item.extraction_result && ['draft', 'awaiting_review'].includes(item.status) && (
                      <button type="button" className="aopd-btn secondary" onClick={() => resumeDraft(item)}>
                        {item.imported_entries > 0 ? 'Resume import' : 'Resume review'}
                      </button>
                    )}
                    {['imported', 'failed', 'cancelled'].includes(item.status) && (
                      <button
                        type="button"
                        className="aopd-btn secondary"
                        onClick={() => removeDocumentHistory(item)}
                        disabled={Boolean(deletingHistoryId)}
                      >
                        {deletingHistoryId === item.id ? 'Removing…' : 'Remove history'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
