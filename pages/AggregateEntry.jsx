import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import DiagnosisAutocomplete from '../components/common/DiagnosisAutocomplete';
import HelpHint from '../components/common/HelpHint';
import { SEX } from '../constants';
import {
  currentEthiopianReportingPeriod,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  MIN_ETHIOPIAN_REPORTING_YEAR,
} from '../utils/ethiopianCalendar';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  calculateMonthlyDiagnosisTotals,
  emptyMonthlyDiagnosisCounts,
  MONTHLY_DIAGNOSIS_AGE_GROUPS,
  validateMonthlyDiagnosisCount,
} from '../services/monthlyDiagnosisCounts.mjs';
import {
  DEPARTMENTS,
  departmentLabel,
  isDepartment,
  monthlyDiagnosisCountIdentity,
} from '../services/departments.mjs';
import { createId } from '../services/storage';
import './AggregateEntry.css';

const BATCH_SIZE = 100;

function blankEntry() {
  return {
    diagnosisId: '',
    diagnosisName: '',
    ageGroupKey: MONTHLY_DIAGNOSIS_AGE_GROUPS[0].key,
    sex: SEX.FEMALE,
    count: '',
    registrationBookTotal: '',
    notes: '',
    discrepancyConfirmed: false,
  };
}

function getCountField(ageGroupKey, sex) {
  const group = MONTHLY_DIAGNOSIS_AGE_GROUPS.find(({ key }) => key === ageGroupKey);
  if (!group) return '';
  return sex === SEX.FEMALE ? group.femaleField : group.maleField;
}

const AggregateEntry = forwardRef(function AggregateEntry({
  embedded = false,
  bulk = false,
  sharedQueue,
  onQueueChange,
  showQueue = true,
  reportingYear,
  reportingMonth,
  department: sharedDepartment,
  onDepartmentChange,
  onReportingPeriodChange,
  onUncertainChange,
}, ref) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    diagnoses,
    monthlyDiagnosisCounts,
    canWriteMonthlyDiagnosisCounts,
    saveMonthlyDiagnosisCounts,
    aggregateCalendarReady,
    isCloud,
  } = useAdultOpd();
  const initialPeriod = currentEthiopianReportingPeriod();
  const [localYear, setYear] = useState(initialPeriod.year);
  const [localMonth, setMonth] = useState(initialPeriod.month);
  const [localDepartment, setLocalDepartment] = useState(() =>
    location.state?.aggregateEdit?.item?.department || ''
  );
  const activeDepartment = sharedDepartment === undefined ? localDepartment : sharedDepartment;
  const year = reportingYear === undefined ? localYear : reportingYear;
  const month = reportingMonth === undefined ? localMonth : reportingMonth;
  const [entry, setEntry] = useState(blankEntry);
  const [localQueued, setQueued] = useState([]);
  const [editingId, setEditingId] = useState('');
  const [editingSaved, setEditingSaved] = useState(false);
  const [editingDiagnosisId, setEditingDiagnosisId] = useState('');
  const [editingCell, setEditingCell] = useState(null);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(null);
  const [uncertainIds, setUncertainIds] = useState([]);
  const [bulkCounts, setBulkCounts] = useState(() => Object.fromEntries(
    MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key }) => [key, { male: '', female: '' }])
  ));
  const savingRef = useRef(false);
  const queued = Array.isArray(sharedQueue) ? sharedQueue : localQueued;

  function updateQueued(updater) {
    const next = typeof updater === 'function' ? updater(queued) : updater;
    if (Array.isArray(sharedQueue)) onQueueChange?.(next);
    else setQueued(next);
  }

  function changeReportingPeriod(nextYear, nextMonth) {
    if (nextYear !== undefined
        && (!Number.isInteger(Number(nextYear))
          || Number(nextYear) < MIN_ETHIOPIAN_REPORTING_YEAR
          || Number(nextYear) > 9999)) {
      setErrors((previous) => ({
        ...previous,
        reportingYear: `Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`,
      }));
      return;
    }
    if (onReportingPeriodChange) {
      onReportingPeriodChange({ year: nextYear, month: nextMonth });
      setErrors((previous) => ({ ...previous, reportingYear: '' }));
      return;
    }
    if (nextYear !== undefined) setYear(nextYear);
    if (nextMonth !== undefined) setMonth(nextMonth);
    setErrors((previous) => ({ ...previous, reportingYear: '' }));
  }

  function changeDepartment(nextDepartment) {
    if (sharedDepartment === undefined) setLocalDepartment(nextDepartment);
    else onDepartmentChange?.(nextDepartment);
    setErrors((previous) => ({ ...previous, department: '' }));
  }

  useEffect(() => {
    const editRequest = location.state?.aggregateEdit;
    if (!editRequest) return;

    const { item, ageGroupKey, sex } = editRequest;
    const group = MONTHLY_DIAGNOSIS_AGE_GROUPS.find(({ key }) => key === ageGroupKey);
    const field = group && (sex === SEX.FEMALE ? group.femaleField : group.maleField);
    if (!item || !field || !item.diagnosisId) {
      navigate(location.pathname, { replace: true, state: null });
      return;
    }

    changeReportingPeriod(Number(item.reportingYear), Number(item.reportingMonth));
    changeDepartment(item.department || '');
    setEntry({
      diagnosisId: item.diagnosisId,
      diagnosisName: item.diagnosisName,
      ageGroupKey,
      sex,
      count: String(item[field] ?? '0'),
      registrationBookTotal: item.registrationBookTotal ?? '',
      notes: item.notes || '',
      discrepancyConfirmed: false,
      department: item.department || null,
      summaryId: item.id,
      expectedUpdatedAt: item.updatedAt,
    });
    if (bulk) {
      const countKey = sex === SEX.MALE ? 'male' : 'female';
      setEditingCell({ ageGroupKey, sex });
      setBulkCounts(Object.fromEntries(MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key }) => [
        key,
        { male: '', female: '' },
      ])));
      setBulkCounts((previous) => ({
        ...previous,
        [ageGroupKey]: { ...previous[ageGroupKey], [countKey]: String(item[field] ?? '0') },
      }));
    }
    setEditingSaved(true);
    setEditingDiagnosisId(item.diagnosisId);
    setErrors({});
    setSaveError('');
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  const savedForPeriod = monthlyDiagnosisCounts.filter((item) =>
    item.reportingCalendar !== 'gregorian'
    && Number(item.reportingYear) === Number(year)
    && Number(item.reportingMonth) === Number(month)
  );
  const queuedSummaries = useMemo(() => {
    const summariesByDiagnosis = new Map();
    queued.forEach((item) => {
      const identity = monthlyDiagnosisCountIdentity(item);
      let summary = summariesByDiagnosis.get(identity);
      if (!summary) {
        const saved = savedForPeriod.find((record) =>
          monthlyDiagnosisCountIdentity(record) === identity
        );
        summary = saved
          ? { ...saved }
          : {
              ...emptyMonthlyDiagnosisCounts(),
              id: item.summaryId,
              facilityId: item.facilityId || '',
              department: item.department || null,
              registrationBookTotal: '',
              notes: '',
              discrepancyConfirmed: false,
            };
        summary = {
          ...summary,
          id: summary.id || item.summaryId,
          expectedUpdatedAt: summary.updatedAt || summary.expectedUpdatedAt || item.expectedUpdatedAt,
          reportingYear: Number(year),
          reportingMonth: Number(month),
          reportingCalendar: 'ethiopian',
          department: item.department || null,
          diagnosisId: item.diagnosisId,
          diagnosisName: item.diagnosisName,
          diagnosisCode: item.diagnosisCode,
          diagnosisSource: item.diagnosisSource,
        };
      }
      const field = getCountField(item.ageGroupKey, item.sex);
      if (field) summary[field] = item.count;
      summary.registrationBookTotal = item.registrationBookTotal;
      summary.notes = item.notes;
      summary.discrepancyConfirmed = item.discrepancyConfirmed;
      summariesByDiagnosis.set(identity, summary);
    });
    return [...summariesByDiagnosis.values()];
  }, [month, queued, savedForPeriod, year]);
  const queuedValidations = useMemo(() => queuedSummaries.map((item) => ({
    id: item.id,
    errors: validateMonthlyDiagnosisCount(item, { diagnoses }).errors,
  })), [diagnoses, queuedSummaries]);
  const queuedTotals = useMemo(() => queued.reduce((totals, item) => {
    const count = Number(item.count) || 0;
    totals.cases += count;
    totals[item.sex === SEX.MALE ? 'male' : 'female'] += count;
    return totals;
  }, { cases: 0, male: 0, female: 0 }), [queued]);
  const bulkTotals = useMemo(() => MONTHLY_DIAGNOSIS_AGE_GROUPS.reduce((totals, group) => {
    totals.male += Number(bulkCounts[group.key].male) || 0;
    totals.female += Number(bulkCounts[group.key].female) || 0;
    return totals;
  }, { male: 0, female: 0 }), [bulkCounts]);
  const selectedDiagnosis = diagnoses.find((item) => item.id === entry.diagnosisId);
  const selectedIdentity = monthlyDiagnosisCountIdentity({
    department: activeDepartment,
    diagnosisId: entry.diagnosisId,
  });
  const selectedSummary = queuedSummaries.find((item) =>
    monthlyDiagnosisCountIdentity(item) === selectedIdentity
  ) || savedForPeriod.find((item) =>
    monthlyDiagnosisCountIdentity(item) === selectedIdentity
  );
  const countField = getCountField(entry.ageGroupKey, entry.sex);
  const candidateSummary = selectedDiagnosis && countField
    ? {
        ...(selectedSummary || emptyMonthlyDiagnosisCounts()),
        reportingYear: Number(year),
        reportingMonth: Number(month),
        reportingCalendar: 'ethiopian',
        department: activeDepartment,
        diagnosisId: selectedDiagnosis.id,
        diagnosisName: selectedDiagnosis.name,
        [countField]: entry.count,
        registrationBookTotal: entry.registrationBookTotal,
        notes: entry.notes,
        discrepancyConfirmed: entry.discrepancyConfirmed,
      }
    : null;
  const candidateTotals = candidateSummary
    ? calculateMonthlyDiagnosisTotals(candidateSummary)
    : null;
  const bulkCandidateSummary = selectedDiagnosis
    ? {
        ...(selectedSummary || emptyMonthlyDiagnosisCounts()),
        reportingYear: Number(year),
        reportingMonth: Number(month),
        reportingCalendar: 'ethiopian',
        department: activeDepartment,
        diagnosisId: selectedDiagnosis.id,
        diagnosisName: selectedDiagnosis.name,
        ...Object.fromEntries(MONTHLY_DIAGNOSIS_AGE_GROUPS.flatMap((group) => [
          [group.maleField, bulkCounts[group.key].male === ''
            ? selectedSummary?.[group.maleField] ?? '0'
            : bulkCounts[group.key].male],
          [group.femaleField, bulkCounts[group.key].female === ''
            ? selectedSummary?.[group.femaleField] ?? '0'
            : bulkCounts[group.key].female],
        ])),
        registrationBookTotal: entry.registrationBookTotal,
        notes: entry.notes,
        discrepancyConfirmed: entry.discrepancyConfirmed,
      }
    : null;
  const bulkCandidateTotals = bulkCandidateSummary
    ? calculateMonthlyDiagnosisTotals(bulkCandidateSummary)
    : null;
  function changeCount(field, value) {
    setEntry((previous) => ({
      ...previous,
      [field]: value,
      ...(field === 'count'
        || field === 'ageGroupKey'
        || field === 'sex'
        || field === 'registrationBookTotal'
        ? { discrepancyConfirmed: false }
        : {}),
    }));
    setSuccess('');
  }

  function selectDiagnosis(value) {
    const diagnosis = diagnoses.find((item) => item.name === value && item.active !== false);
    const identity = monthlyDiagnosisCountIdentity({
      department: activeDepartment,
      diagnosisId: diagnosis?.id || '',
    });
    const summary = diagnosis
      ? queuedSummaries.find((item) => monthlyDiagnosisCountIdentity(item) === identity)
        || savedForPeriod.find((item) => monthlyDiagnosisCountIdentity(item) === identity)
      : null;
    setEntry((previous) => ({
      ...previous,
      diagnosisId: diagnosis?.id || '',
      diagnosisName: value,
      registrationBookTotal: summary?.registrationBookTotal ?? '',
      notes: summary?.notes || '',
      discrepancyConfirmed: false,
    }));
    setErrors((previous) => ({ ...previous, diagnosisId: '' }));
    setSuccess('');
  }

  function queueEntry(event) {
    event.preventDefault();
    setSaveError('');
    setSuccess('');
    const diagnosis = diagnoses.find((item) =>
      item.id === entry.diagnosisId && item.active !== false
    );
    const originalQueued = queued.find((item) => item.id === editingId);
    const originalDiagnosisId = originalQueued?.diagnosisId || editingDiagnosisId;
    if (!isDepartment(activeDepartment)) {
      setErrors({ department: 'Select a department before adding registration-book counts.' });
      return;
    }
    if (originalQueued && originalQueued.department !== activeDepartment) {
      setErrors({ department: 'A pending count cannot be moved to another department. Cancel editing and start a new count.' });
      return;
    }
    if (editingSaved && isDepartment(entry.department) && entry.department !== activeDepartment) {
      setErrors({ department: 'A saved count cannot be moved to another department from this form.' });
      return;
    }
    if (diagnosis && originalDiagnosisId && originalDiagnosisId !== diagnosis.id) {
      setErrors({ diagnosisId: 'A pending count cannot be moved to another diagnosis. Cancel and start a new count.' });
      return;
    }
    const identity = monthlyDiagnosisCountIdentity({
      department: activeDepartment,
      diagnosisId: diagnosis?.id || '',
    });
    if (diagnosis && uncertainIds.includes(identity)) {
      setErrors({ diagnosisId: 'This diagnosis has an unconfirmed save. Retry or resolve that save before adding more counts.' });
      return;
    }
    const field = getCountField(entry.ageGroupKey, entry.sex);
    const nextCount = String(entry.count).trim();
    const nextErrors = {};
    if (!diagnosis) nextErrors.diagnosisId = 'Select an active diagnosis from the configured list.';
    if (!field) nextErrors.ageGroupKey = 'Select an age group.';
    if (![SEX.MALE, SEX.FEMALE].includes(entry.sex)) nextErrors.sex = 'Select a sex.';
    if (!Number.isInteger(Number(year))
        || Number(year) < MIN_ETHIOPIAN_REPORTING_YEAR
        || Number(year) > 9999) {
      nextErrors.reportingYear = `Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`;
    }
    if (!Number.isInteger(Number(month)) || Number(month) < 1 || Number(month) > 12) {
      nextErrors.reportingMonth = 'Select a valid Ethiopian reporting month.';
    }
    if (!/^\d+$/.test(nextCount)) {
      nextErrors.count = 'Number of cases must be a non-negative whole number.';
    } else if (!Number.isSafeInteger(Number(nextCount)) || Number(nextCount) > 2147483647) {
      nextErrors.count = 'Number of cases is larger than the supported whole-number range.';
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    const existingSummary = queuedSummaries.find((item) =>
      monthlyDiagnosisCountIdentity(item) === identity
    ) || savedForPeriod.find((item) =>
      monthlyDiagnosisCountIdentity(item) === identity
    ) || (editingSaved
      ? savedForPeriod.find((item) => item.id === entry.summaryId)
      : null);
    const nextSummary = {
      ...(existingSummary || emptyMonthlyDiagnosisCounts()),
      id: existingSummary?.id || entry.summaryId || createId('aggregate'),
      reportingYear: Number(year),
      reportingMonth: Number(month),
      reportingCalendar: 'ethiopian',
      department: activeDepartment,
      diagnosisId: diagnosis.id,
      diagnosisName: diagnosis.name,
      diagnosisCode: diagnosis.code || '',
      diagnosisSource: diagnosis.official ? 'official' : 'facility',
      [field]: nextCount,
      registrationBookTotal: entry.registrationBookTotal,
      notes: entry.notes,
      discrepancyConfirmed: entry.discrepancyConfirmed,
    };
    const validation = validateMonthlyDiagnosisCount(nextSummary, { diagnoses });
    if (!validation.valid) {
      setErrors({
        ...(validation.errors.discrepancyConfirmed
          ? { discrepancyConfirmed: validation.errors.discrepancyConfirmed }
          : {}),
        ...(validation.errors.registrationBookTotal
          ? { registrationBookTotal: validation.errors.registrationBookTotal }
          : {}),
        ...(validation.errors[field]
          ? { count: validation.errors[field] }
          : {}),
      });
      return;
    }
    const duplicate = queued.find((item) =>
      monthlyDiagnosisCountIdentity(item) === identity
      && item.ageGroupKey === entry.ageGroupKey
      && item.sex === entry.sex
      && item.id !== editingId
    );
    const next = {
      id: editingId || duplicate?.id || createId('aggregate-count'),
      summaryId: nextSummary.id,
      facilityId: existingSummary?.facilityId || '',
      expectedUpdatedAt: existingSummary?.updatedAt || existingSummary?.expectedUpdatedAt || entry.expectedUpdatedAt,
      reportingYear: Number(year),
      reportingMonth: Number(month),
      reportingCalendar: 'ethiopian',
      department: activeDepartment,
      diagnosisId: diagnosis.id,
      diagnosisName: diagnosis.name,
      diagnosisCode: diagnosis.code || '',
      diagnosisSource: diagnosis.official ? 'official' : 'facility',
      ageGroupKey: entry.ageGroupKey,
      sex: entry.sex,
      count: nextCount,
      registrationBookTotal: entry.registrationBookTotal,
      notes: entry.notes,
      discrepancyConfirmed: entry.discrepancyConfirmed,
    };
    updateQueued((previous) => {
      const withoutReplaced = previous.filter((item) =>
        item.id !== editingId && item.id !== duplicate?.id
      );
      return [...withoutReplaced, next];
    });
    setSuccess(duplicate
      ? `${entry.sex} ${MONTHLY_DIAGNOSIS_AGE_GROUPS.find(({ key }) => key === entry.ageGroupKey)?.label} count replaced in the pending queue.`
      : 'Count added to the pending queue.');
    setEntry(blankEntry());
    setEditingId('');
    setEditingSaved(false);
    setEditingDiagnosisId('');
    setErrors({});
  }

  function queueBulkEntry(event) {
    event.preventDefault();
    setSaveError('');
    setSuccess('');
    const diagnosis = diagnoses.find((item) =>
      item.id === entry.diagnosisId && item.active !== false
    );
    if (!isDepartment(activeDepartment)) {
      setErrors({ department: 'Select a department before adding registration-book counts.' });
      return;
    }
    if (!diagnosis) {
      setErrors({ diagnosisId: 'Select an active diagnosis from the configured list.' });
      return;
    }
    const identity = monthlyDiagnosisCountIdentity({
      department: activeDepartment,
      diagnosisId: diagnosis.id,
    });
    if (uncertainIds.includes(identity)) {
      setErrors({ diagnosisId: 'This diagnosis has an unconfirmed save. Retry or resolve that save before adding more counts.' });
      return;
    }
    const originalQueued = queued.find((item) => item.id === editingId);
    const originalDiagnosisId = originalQueued?.diagnosisId || editingDiagnosisId;
    if (originalQueued && originalQueued.department !== activeDepartment) {
      setErrors({ department: 'A pending count cannot be moved to another department. Cancel editing and start a new count.' });
      return;
    }
    if (editingSaved && isDepartment(entry.department) && entry.department !== activeDepartment) {
      setErrors({ department: 'A saved count cannot be moved to another department from this form.' });
      return;
    }
    if (originalDiagnosisId && originalDiagnosisId !== diagnosis.id) {
      setErrors({ diagnosisId: 'A pending count cannot be moved to another diagnosis. Cancel and start a new count.' });
      return;
    }
    if (!Number.isInteger(Number(year)) || Number(year) < 1 || Number(year) > 9999
        || !Number.isInteger(Number(month)) || Number(month) < 1 || Number(month) > 12) {
      setErrors({ reportingPeriod: 'Select a valid Ethiopian reporting period.' });
      return;
    }

    const suppliedFields = [];
    const nextSummary = {
      ...(queuedSummaries.find((item) => monthlyDiagnosisCountIdentity(item) === identity)
        || savedForPeriod.find((item) => monthlyDiagnosisCountIdentity(item) === identity)
        || (editingSaved
          ? savedForPeriod.find((item) => item.id === entry.summaryId)
          : null)
        || emptyMonthlyDiagnosisCounts()),
      reportingYear: Number(year),
      reportingMonth: Number(month),
      reportingCalendar: 'ethiopian',
      department: activeDepartment,
      diagnosisId: diagnosis.id,
      diagnosisName: diagnosis.name,
      diagnosisCode: diagnosis.code || '',
      diagnosisSource: diagnosis.official ? 'official' : 'facility',
      registrationBookTotal: entry.registrationBookTotal,
      notes: entry.notes,
      discrepancyConfirmed: entry.discrepancyConfirmed,
    };
    const nextErrors = {};

    MONTHLY_DIAGNOSIS_AGE_GROUPS.forEach((group) => {
      [SEX.MALE, SEX.FEMALE].forEach((sex) => {
        const value = String(bulkCounts[group.key][sex.toLowerCase()] ?? '').trim();
        if (value === '') return;
        const field = sex === SEX.MALE ? group.maleField : group.femaleField;
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) {
          nextErrors[`${group.key}-${sex}`] = 'Enter a supported non-negative whole number.';
          return;
        }
        suppliedFields.push({ group, sex, field, value });
        nextSummary[field] = value;
      });
    });

    if (!suppliedFields.length && !Object.keys(nextErrors).length) {
      nextErrors.counts = 'Enter at least one male or female count.';
    }
    if (editingCell && suppliedFields.some(({ group, sex }) =>
      group.key !== editingCell.ageGroupKey || sex !== editingCell.sex
    )) {
      nextErrors.counts = 'Edit the existing age-group and sex cell only. Start a new count to enter another cell.';
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    const validation = validateMonthlyDiagnosisCount(nextSummary, { diagnoses });
    if (!validation.valid) {
      setErrors({
        ...(validation.errors.discrepancyConfirmed
          ? { discrepancyConfirmed: validation.errors.discrepancyConfirmed }
          : {}),
        ...(validation.errors.registrationBookTotal
          ? { registrationBookTotal: validation.errors.registrationBookTotal }
          : {}),
      });
      return;
    }

    const summaryId = nextSummary.id || createId('aggregate');
    const existingIds = new Set(suppliedFields.map(({ group, sex }) => `${group.key}:${sex}`));
    const updatedQueue = queued.filter((item) => (
      item.id !== editingId
      && (monthlyDiagnosisCountIdentity(item) !== identity
        || !existingIds.has(`${item.ageGroupKey}:${item.sex}`))
    ));
    suppliedFields.forEach(({ group, sex, value }) => {
      const previous = queued.find((item) =>
        monthlyDiagnosisCountIdentity(item) === identity
        && item.ageGroupKey === group.key
        && item.sex === sex
      );
      updatedQueue.push({
        id: previous?.id || createId('aggregate-count'),
        summaryId,
        facilityId: nextSummary.facilityId || '',
        expectedUpdatedAt: nextSummary.updatedAt || nextSummary.expectedUpdatedAt || entry.expectedUpdatedAt,
        reportingYear: Number(year),
        reportingMonth: Number(month),
        reportingCalendar: 'ethiopian',
        department: activeDepartment,
        diagnosisId: diagnosis.id,
        diagnosisName: diagnosis.name,
        diagnosisCode: diagnosis.code || '',
        diagnosisSource: diagnosis.official ? 'official' : 'facility',
        ageGroupKey: group.key,
        sex,
        count: value,
        registrationBookTotal: entry.registrationBookTotal,
        notes: entry.notes,
        discrepancyConfirmed: entry.discrepancyConfirmed,
      });
    });
    updateQueued(updatedQueue);
    setBulkCounts(Object.fromEntries(MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key }) => [key, { male: '', female: '' }])));
    setEntry(blankEntry());
    setEditingId('');
    setEditingSaved(false);
    setEditingDiagnosisId('');
    setEditingCell(null);
    setErrors({});
    setSuccess('Registration-book counts added to the pending queue.');
  }

  function editEntry(item, ageGroupKey, sex) {
    const group = MONTHLY_DIAGNOSIS_AGE_GROUPS.find(({ key }) => key === ageGroupKey);
    const field = group && (sex === SEX.FEMALE ? group.femaleField : group.maleField);
    changeReportingPeriod(Number(item.reportingYear), Number(item.reportingMonth));
    changeDepartment(item.department || '');
    setEntry({
      diagnosisId: item.diagnosisId,
      diagnosisName: item.diagnosisName,
      ageGroupKey,
      sex,
      count: String(item[field] ?? '0'),
      registrationBookTotal: item.registrationBookTotal ?? '',
      notes: item.notes || '',
      discrepancyConfirmed: false,
      department: item.department || null,
      summaryId: item.summaryId || item.id,
      expectedUpdatedAt: item.expectedUpdatedAt || item.updatedAt,
    });
    setEditingId(item.id);
    setEditingSaved(false);
    setEditingDiagnosisId(item.diagnosisId);
    setEditingCell({ ageGroupKey, sex });
    setErrors({});
    setSaveError('');
    if (bulk) {
      setBulkCounts(Object.fromEntries(MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key }) => [
        key,
        { male: '', female: '' },
      ])));
      setBulkCounts((previous) => ({
        ...previous,
        [ageGroupKey]: {
          ...previous[ageGroupKey],
          [sex.toLowerCase()]: String(item.count ?? '0'),
        },
      }));
    }
  }

  function removeEntry(id) {
    updateQueued((previous) => previous.filter((record) => record.id !== id));
    if (editingId === id) {
      setEditingId('');
      setEditingSaved(false);
      setEditingDiagnosisId('');
      setEditingCell(null);
      setEntry(blankEntry());
      setBulkCounts(Object.fromEntries(MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key }) => [
        key,
        { male: '', female: '' },
      ])));
      setErrors({});
    }
  }

  async function saveAll() {
    if (savingRef.current || queuedSummaries.length === 0) return { ok: false, error: 'No aggregate counts are pending.' };
    const invalid = queuedValidations.filter(({ errors: validationErrors }) =>
      Object.keys(validationErrors).length > 0
    ).length;
    if (invalid > 0) {
      setSaveError(`${invalid} pending summar${invalid === 1 ? 'y needs' : 'ies need'} correction.`);
      return { ok: false, error: `${invalid} pending summaries need correction.` };
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    setSuccess('');
    setProgress({ completed: 0, total: queuedSummaries.length, saved: 0 });
    try {
      const result = await saveMonthlyDiagnosisCounts(queuedSummaries, {
        batchSize: BATCH_SIZE,
        verifyDiagnosisIds: uncertainIds,
        onProgress: setProgress,
      });
      if (!result.ok) {
        setSaveError(result.error);
        return result;
      }
      const savedIds = new Set(result.savedRecords.map(monthlyDiagnosisCountIdentity));
      const remainingCount = queued.filter((item) =>
        !savedIds.has(monthlyDiagnosisCountIdentity(item))
      ).length;
      updateQueued((previous) => previous.filter((item) =>
        !savedIds.has(monthlyDiagnosisCountIdentity(item))
      ));
      setUncertainIds(result.uncertainDiagnosisIds);
      onUncertainChange?.(result.uncertainDiagnosisIds);
      setSuccess(`${savedIds.size} summary${savedIds.size === 1 ? '' : 'ies'} confirmed saved; ${remainingCount} counts remain pending.`);
      if (result.errors.length) {
        setSaveError(result.errors.map(({ diagnosisId, department, message }) => {
          const diagnosis = diagnoses.find((item) => item.id === diagnosisId);
          return `${departmentLabel(department) ? `${departmentLabel(department)} · ` : ''}${diagnosis?.name || diagnosisId}: ${message}`;
        }).join(' '));
      }
      return result;
    } catch (error) {
      const message = error.message || 'The aggregate batch could not be saved. Pending summaries were retained.';
      setSaveError(message);
      return { ok: false, error: message };
    } finally {
      savingRef.current = false;
      setSaving(false);
      setProgress(null);
    }
  }

  const discrepancy = candidateTotals && entry.count !== '' && entry.registrationBookTotal !== ''
    && /^\d+$/.test(String(entry.registrationBookTotal))
    && Number(entry.registrationBookTotal) !== candidateTotals.total;
  const bulkDiscrepancy = bulkCandidateTotals && entry.registrationBookTotal !== ''
    && /^\d+$/.test(String(entry.registrationBookTotal))
    && Number(entry.registrationBookTotal) !== bulkCandidateTotals.total;
  const periodLocked = saving || queued.length > 0 || Boolean(editingId || editingSaved);

  useImperativeHandle(ref, () => ({
    editEntry: (item) => editEntry(item, item.ageGroupKey, item.sex),
    saveAll,
  }));

  const RootTag = embedded ? 'div' : 'main';
  return (
    <RootTag className={`aopd-page aopd-aggregate-page${embedded ? ' is-embedded' : ''}`}>
      {!embedded && (
        <header className="aopd-aggregate-page-heading">
          <div>
            <span className="aopd-aggregate-eyebrow">Monthly reporting workspace</span>
            <h2>Aggregate Reporting</h2>
          </div>
          <HelpHint label="Registration-book counts">Enter monthly counts from the book by diagnosis, age group, and sex. These numbers are added to eligible encounter counts in reports; do not include the same cases in both sources.</HelpHint>
        </header>
      )}

      {reportingYear === undefined && (
      <section className="aopd-aggregate-period-bar" aria-label="Reporting period">
        <div className="aopd-aggregate-period-title">
          <span className="aopd-aggregate-period-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M7 3v3m10-3v3M4 9h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5Z" /><path d="M8 12h2m4 0h2M8 16h2" /></svg>
          </span>
          <div>
            <strong>Ethiopian reporting period</strong>
          </div>
        </div>
        <div className="aopd-aggregate-period-selector">
          {!embedded && (
            <label>
              Department
              <select
                value={activeDepartment}
                onChange={(event) => changeDepartment(event.target.value)}
                disabled={saving || Boolean(editingId || editingSaved)}
                aria-label="Aggregate-entry department"
              >
                <option value="">Select department</option>
                {DEPARTMENTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          )}
          <label>
            Ethiopian month
            <select
              value={month}
              onChange={(event) => changeReportingPeriod(undefined, Number(event.target.value))}
              disabled={periodLocked}
              aria-label="Aggregate reporting month"
            >
              {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Ethiopian year
            <input
              type="number"
              min={MIN_ETHIOPIAN_REPORTING_YEAR}
              max="9999"
              step="1"
              value={year}
              onChange={(event) => changeReportingPeriod(event.target.value === '' ? '' : Number(event.target.value), undefined)}
              disabled={periodLocked}
              aria-label="Aggregate reporting year"
            />
          </label>
        </div>
        {errors.reportingYear && <p className="aopd-error" role="alert">{errors.reportingYear}</p>}
        {isCloud && !aggregateCalendarReady && (
          <p className="aopd-alert" role="status">
            Ethiopian reporting-month aggregates can be saved after
            {' '}<code>supabase/migrations/20261115_ethiopian_reporting_calendar.sql</code> is applied.
            Existing summaries are unchanged.
          </p>
        )}
        {periodLocked && (
          <p className="aopd-aggregate-period-note">
            Save or remove pending counts, or finish editing, before changing the reporting period.
          </p>
        )}
      </section>
      )}
      {reportingYear !== undefined && isCloud && !aggregateCalendarReady && (
        <p className="aopd-alert" role="status">
          Ethiopian registration-book counts can be saved after
          {' '}<code>supabase/migrations/20261115_ethiopian_reporting_calendar.sql</code> is applied.
          Existing summaries are unchanged.
        </p>
      )}

      <div className="aopd-aggregate-workspace">
        <section className="aopd-panel aopd-aggregate-editor" aria-labelledby="aggregate-editor-heading">
          <div className="aopd-aggregate-section-heading">
            <div className="aopd-aggregate-heading-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 5H6.5A2.5 2.5 0 0 0 4 7.5v10A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V12" /><path d="m15 5 4 4M10 14l7.8-7.8a1.7 1.7 0 0 1 2.4 2.4L12.4 17 9 18z" /></svg>
            </div>
            <div>
              <h3 id="aggregate-editor-heading">{editingId || editingSaved ? 'Edit aggregate count' : 'Add a count'}</h3>
            </div>
          </div>
          <form className={`aopd-aggregate-count-form${bulk ? ' is-bulk' : ''}`} onSubmit={bulk ? queueBulkEntry : queueEntry}>
            {!isDepartment(activeDepartment) && (
              <p className="aopd-error" role="status">Select a department before adding registration-book counts.</p>
            )}
            {errors.department && <p className="aopd-error" role="alert">{errors.department}</p>}
            <label className="aopd-aggregate-diagnosis-field">
              <span>Diagnosis</span>
              <DiagnosisAutocomplete
                diagnoses={diagnoses}
                value={entry.diagnosisName}
                onChange={selectDiagnosis}
                disabled={saving || !canWriteMonthlyDiagnosisCounts}
              />
              {selectedDiagnosis?.code && <span className="aopd-diagnosis-selected-code">{selectedDiagnosis.code}</span>}
              {diagnoses.filter((item) => item.active !== false).length === 0 && (
                <span className="aopd-error" role="status">No active diagnosis catalog is configured for this facility.</span>
              )}
              {errors.diagnosisId && <span className="aopd-error">{errors.diagnosisId}</span>}
            </label>

            {!bulk && <label className="aopd-aggregate-age-field">
              Age group
              <select
                value={entry.ageGroupKey}
                onChange={(event) => changeCount('ageGroupKey', event.target.value)}
                disabled={saving || !canWriteMonthlyDiagnosisCounts}
              >
                {MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key, label }) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              {errors.ageGroupKey && <span className="aopd-error">{errors.ageGroupKey}</span>}
            </label>}

            {!bulk && <fieldset className="aopd-aggregate-sex-field">
              <legend>Sex</legend>
              <div className="aopd-aggregate-sex-options">
                {[SEX.MALE, SEX.FEMALE].map((sex) => (
                  <label key={sex}>
                    <input
                      type="radio"
                      name="aggregate-sex"
                      value={sex}
                      checked={entry.sex === sex}
                      onChange={() => changeCount('sex', sex)}
                      disabled={saving || !canWriteMonthlyDiagnosisCounts}
                    />
                    <span>{sex === SEX.MALE ? '♂' : '♀'}</span>
                    {sex}
                  </label>
                ))}
              </div>
              {errors.sex && <span className="aopd-error">{errors.sex}</span>}
            </fieldset>}

            {!bulk && <label className="aopd-aggregate-count-field">
              Number of cases
              <input
                type="number"
                min="0"
                max="2147483647"
                step="1"
                inputMode="numeric"
                value={entry.count}
                onChange={(event) => changeCount('count', event.target.value)}
                required
                disabled={saving || !canWriteMonthlyDiagnosisCounts}
              />
              {errors.count && <span className="aopd-error">{errors.count}</span>}
            </label>}

            {bulk && (
              <div className="aopd-entry-age-count-grid">
                {MONTHLY_DIAGNOSIS_AGE_GROUPS.map((group, index) => (
                  <fieldset className={`aopd-entry-age-count-card age-tone-${index + 1}`} key={group.key}>
                    <legend>{group.label}</legend>
                    <label>
                      Male
                      <input
                        type="number"
                        min="0"
                        max="2147483647"
                        step="1"
                        inputMode="numeric"
                        value={bulkCounts[group.key].male}
                        onChange={(event) => setBulkCounts((previous) => ({
                          ...previous,
                          [group.key]: { ...previous[group.key], male: event.target.value },
                        }))}
                        disabled={saving || !canWriteMonthlyDiagnosisCounts}
                        aria-label={`${group.label} male count`}
                      />
                    </label>
                    <label>
                      Female
                      <input
                        type="number"
                        min="0"
                        max="2147483647"
                        step="1"
                        inputMode="numeric"
                        value={bulkCounts[group.key].female}
                        onChange={(event) => setBulkCounts((previous) => ({
                          ...previous,
                          [group.key]: { ...previous[group.key], female: event.target.value },
                        }))}
                        disabled={saving || !canWriteMonthlyDiagnosisCounts}
                        aria-label={`${group.label} female count`}
                      />
                    </label>
                    {errors[`${group.key}-Male`] && <span className="aopd-error">{errors[`${group.key}-Male`]}</span>}
                    {errors[`${group.key}-Female`] && <span className="aopd-error">{errors[`${group.key}-Female`]}</span>}
                  </fieldset>
                ))}
                {errors.counts && <span className="aopd-error">{errors.counts}</span>}
                {errors.reportingPeriod && <span className="aopd-error">{errors.reportingPeriod}</span>}
              </div>
            )}
            {bulk && <div className="aopd-entry-bulk-totals" aria-live="polite">
              <span><strong>Male total</strong><b>{bulkTotals.male.toLocaleString()}</b></span>
              <span><strong>Female total</strong><b>{bulkTotals.female.toLocaleString()}</b></span>
            </div>}

            <details className="aopd-aggregate-optional">
              <summary>Registration-book total and notes <span>Optional</span></summary>
              <div className="aopd-aggregate-meta">
                <label>
                  Registration-book total (optional)
                  <input
                    type="number"
                    min="0"
                    max="9007199254740991"
                    step="1"
                    inputMode="numeric"
                    value={entry.registrationBookTotal}
                    onChange={(event) => changeCount('registrationBookTotal', event.target.value)}
                    disabled={saving || !canWriteMonthlyDiagnosisCounts}
                  />
                  {errors.registrationBookTotal && <span className="aopd-error">{errors.registrationBookTotal}</span>}
                </label>
                <label>
                  Notes or source reference (optional)
                  <textarea
                    value={entry.notes}
                    onChange={(event) => setEntry((previous) => ({ ...previous, notes: event.target.value }))}
                    disabled={saving || !canWriteMonthlyDiagnosisCounts}
                  />
                </label>
              </div>
            </details>

            {(bulk ? bulkDiscrepancy : discrepancy) && (
              <div className="aopd-alert aopd-aggregate-discrepancy" role="alert">
                <strong>Registration-book total differs from the calculated total.</strong>
                <span>Book: {Number(entry.registrationBookTotal)}</span>
                <span>Calculated: {(bulk ? bulkCandidateTotals : candidateTotals).total}</span>
                <span>Difference: {Number(entry.registrationBookTotal) - (bulk ? bulkCandidateTotals : candidateTotals).total}</span>
                <label className="aopd-inline">
                  <input
                    type="checkbox"
                    checked={entry.discrepancyConfirmed}
                    onChange={(event) => setEntry((previous) => ({ ...previous, discrepancyConfirmed: event.target.checked }))}
                    disabled={saving || !canWriteMonthlyDiagnosisCounts}
                  />
                  I reviewed and confirm this discrepancy
                </label>
                {errors.discrepancyConfirmed && <span className="aopd-error">{errors.discrepancyConfirmed}</span>}
              </div>
            )}

            <div className="aopd-aggregate-form-actions">
              <button className="aopd-btn" type="submit" disabled={saving || !canWriteMonthlyDiagnosisCounts}>
                <span aria-hidden="true">{editingId || editingSaved ? '✓' : '+'}</span>
                {editingId || editingSaved ? 'Update count' : (bulk ? 'Add Count to Pending Queue' : 'Add count')}
              </button>
              {(editingId || editingSaved) && (
                <button
                  className="aopd-btn secondary"
                  type="button"
                  onClick={() => {
                    setEditingId('');
                    setEditingSaved(false);
                    setEditingDiagnosisId('');
                    setEditingCell(null);
                    setEntry(blankEntry());
                    setBulkCounts(Object.fromEntries(MONTHLY_DIAGNOSIS_AGE_GROUPS.map(({ key }) => [
                      key,
                      { male: '', female: '' },
                    ])));
                    setErrors({});
                  }}
                  disabled={saving}
                >
                  Cancel edit
                </button>
              )}
            </div>
            {!canWriteMonthlyDiagnosisCounts && <p className="aopd-aggregate-readonly">You have read-only access to registration-book summaries.</p>}
          </form>
        </section>

        {showQueue && <section className="aopd-pending aopd-aggregate-list" aria-labelledby="aggregate-queued-heading">
          <div className="aopd-aggregate-list-heading">
            <div>
              <span className="aopd-aggregate-eyebrow">Submission queue</span>
              <h3 id="aggregate-queued-heading">Added counts</h3>
            </div>
            <span className="aopd-aggregate-queue-count" aria-label={`${queued.length} aggregate entries`}>
              {queued.length}
            </span>
          </div>

          <div className="aopd-aggregate-summary" aria-label="Pending count summary">
            <div><span>Total entries</span><strong>{queued.length}</strong></div>
            <div><span>Total cases</span><strong>{queuedTotals.cases.toLocaleString()}</strong></div>
            <div><span>Male cases</span><strong>{queuedTotals.male.toLocaleString()}</strong></div>
            <div><span>Female cases</span><strong>{queuedTotals.female.toLocaleString()}</strong></div>
          </div>

          {progress && (
            <p className="aopd-pending-progress" role="status">
              Saving summaries: {progress.completed} of {progress.total} processed; {progress.saved} confirmed.
            </p>
          )}
          {saveError && <p className="aopd-error aopd-aggregate-feedback" role="alert">{saveError}</p>}
          {success && <p className="aopd-success aopd-aggregate-feedback" role="status">{success}</p>}

          {queued.length > 0 ? (
            <ul className="aopd-aggregate-queue">
              {queued.map((item) => {
                const validation = queuedValidations.find((result) => result.id === item.summaryId)?.errors || {};
                const uncertain = uncertainIds.includes(monthlyDiagnosisCountIdentity(item));
                const ageGroup = MONTHLY_DIAGNOSIS_AGE_GROUPS.find(({ key }) => key === item.ageGroupKey);
                return (
                  <li className="aopd-aggregate-queue-item" key={item.id}>
                    <div className="aopd-aggregate-entry-main">
                      <strong>{item.diagnosisName}</strong>
                        <span className="aopd-aggregate-entry-department">{departmentLabel(item.department) || 'Unassigned'}</span>
                      {item.diagnosisCode && <span className="aopd-aggregate-entry-code">{item.diagnosisCode}</span>}
                    </div>
                    <div className="aopd-aggregate-entry-details">
                      <span>{ageGroup?.label || '—'}</span>
                      <span className={`aopd-aggregate-sex-tag${item.sex === SEX.MALE ? ' is-male' : ' is-female'}`}>{item.sex}</span>
                      <strong className="aopd-aggregate-entry-count">{Number(item.count).toLocaleString()}</strong>
                    </div>
                    <div className="aopd-aggregate-entry-actions">
                      <span className={uncertain ? 'is-uncertain' : Object.values(validation).some(Boolean) ? 'has-validation' : 'is-ready'}>
                        {uncertain ? 'Save unconfirmed' : Object.values(validation).filter(Boolean).join(' ') || 'Ready to save'}
                      </span>
                      <button type="button" onClick={() => editEntry(item, item.ageGroupKey, item.sex)} disabled={saving || uncertain}>Edit</button>
                      <button type="button" className="danger-text" onClick={() => removeEntry(item.id)} disabled={saving || uncertain}>Remove</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="aopd-aggregate-empty">
              <span aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" />
                  <path d="M14 3.75v4h4M8.5 12h7M8.5 15.5h7" />
                </svg>
              </span>
              <p>Add a diagnosis count to get started.</p>
            </div>
          )}

          <div className="aopd-aggregate-save-bar">
            {queued.length > 0 && (
              <span>{`${queued.length} ${queued.length === 1 ? 'entry' : 'entries'} ready for review`}</span>
            )}
            <button
              className="aopd-btn"
              type="button"
              onClick={saveAll}
              disabled={saving || !canWriteMonthlyDiagnosisCounts || queuedSummaries.length === 0}
            >
              {saving ? 'Saving to cloud…' : `Save All to the Cloud${queuedSummaries.length ? ` (${queuedSummaries.length})` : ''}`}
            </button>
          </div>
        </section>}
      </div>

    </RootTag>
  );
});

export default AggregateEntry;
