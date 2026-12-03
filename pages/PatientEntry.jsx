import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import DiagnosisAutocomplete from '../components/common/DiagnosisAutocomplete';
import HelpHint from '../components/common/HelpHint';
import { OPD_CATEGORY, SEX } from '../constants';
import { useAdultOpd } from '../context/AdultOpdContext';
import { retainPendingRecords } from '../services/batchInsert.mjs';
import { createId } from '../services/storage';
import { MONTHLY_DIAGNOSIS_AGE_GROUPS } from '../services/monthlyDiagnosisCounts.mjs';
import AggregateEntry from './AggregateEntry';
import { classifyAge } from '../utils/ageClassification';
import {
  currentEthiopianReportingPeriod,
  daysInEthiopianMonth,
  ETHIOPIAN_MONTH_NAMES,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  ethiopianDateToGregorianISO,
  getEthiopianReportingPeriodBounds,
  getEthiopianDateParts,
} from '../utils/ethiopianCalendar';
import { validateEncounter } from '../utils/validation';
import {
  DEPARTMENTS,
  departmentLabel,
  isDepartment,
  monthlyDiagnosisCountIdentity,
} from '../services/departments.mjs';
import './PatientEntry.css';

const ENTRY_MONTH_NAMES = ETHIOPIAN_MONTH_NAMES.map((name, index) =>
  index === 7 ? 'Miazia' : name
);
const BATCH_SIZE = 100;

function formatEntryDate(isoDate) {
  const date = getEthiopianDateParts(isoDate);
  if (!date) return '—';
  return `${String(date.day).padStart(2, '0')} ${ENTRY_MONTH_NAMES[date.month - 1]} ${date.year}`;
}

function getInitialEthiopianDate(isoDate) {
  const date = isoDate ? getEthiopianDateParts(isoDate) : getEthiopianDateParts(new Date());
  return date || { year: '', month: '', day: '' };
}

export default function PatientEntry({ editingRecord, onDone }) {
  const {
    diagnoses,
    addRecords,
    addRecord,
    updateRecord,
    settings,
    canWriteEncounters,
    canWriteMonthlyDiagnosisCounts,
    refreshDashboardData,
    syncStatus,
    isOnline,
  } = useAdultOpd();
  const [ethiopianDate, setEthiopianDate] = useState(() =>
    getInitialEthiopianDate(editingRecord?.date)
  );
  const initialPeriod = useMemo(() => currentEthiopianReportingPeriod(), []);
  const [reportingYear, setReportingYear] = useState(initialPeriod.year);
  const [reportingMonth, setReportingMonth] = useState(initialPeriod.month);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState(
    editingRecord
      ? {
          date: editingRecord.date,
          age: String(editingRecord.age),
          sex: editingRecord.sex,
          diagnosis: editingRecord.diagnosis,
        }
      : {
          date: ethiopianDateToGregorianISO(ethiopianDate) || '',
          age: '',
          sex: SEX.FEMALE,
          diagnosis: '',
        }
  );
  const [errors, setErrors] = useState({});
  const [success, setSuccess] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingRecords, setPendingRecords] = useState([]);
  const [pendingAggregates, setPendingAggregates] = useState([]);
  const [selectedDepartment, setSelectedDepartment] = useState(() =>
    isDepartment(editingRecord?.department) ? editingRecord.department : ''
  );
  const [editingPendingId, setEditingPendingId] = useState(null);
  const [uncertainIds, setUncertainIds] = useState([]);
  const [uncertainAggregateIds, setUncertainAggregateIds] = useState([]);
  const [saveProgress, setSaveProgress] = useState(null);
  const ageRef = useRef(null);
  const diagnosisRef = useRef(null);
  const aggregateRef = useRef(null);
  const savingRef = useRef(false);

  const preview = useMemo(() => {
    if (form.age === '' || !Number.isInteger(Number(form.age))) return null;
    return classifyAge(Number(form.age));
  }, [form.age]);

  const pendingValidations = useMemo(() => pendingRecords.map((record) => ({
    id: record.id,
    errors: validateEncounter(record, { diagnoses }).errors,
  })), [diagnoses, pendingRecords]);
  const pendingCount = pendingRecords.length + pendingAggregates.length;
  const pendingAggregateTotals = pendingAggregates.reduce((totals, item) => {
    const count = Number(item.count) || 0;
    totals.cases += count;
    totals[item.sex === SEX.MALE ? 'male' : 'female'] += count;
    return totals;
  }, { cases: 0, male: 0, female: 0 });
  const reportBounds = getEthiopianReportingPeriodBounds({ year: reportingYear, month: reportingMonth });
  const reportingRange = reportBounds
    ? `${formatEntryDate(reportBounds.from)} – ${formatEntryDate(reportBounds.through)}`
    : 'Select a valid Ethiopian reporting period';

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setSuccess('');
  }

  function chooseDepartment(department) {
    setSelectedDepartment(department);
    setErrors((previous) => ({ ...previous, department: '' }));
  }

  function handleEthiopianDateChange(part, value) {
    const next = { ...ethiopianDate, [part]: value };
    if (part !== 'day' && next.day) {
      const monthLength = daysInEthiopianMonth(next.year, next.month);
      if (Number(next.day) > monthLength) next.day = '';
    }
    setEthiopianDate(next);
    setForm((current) => ({
      ...current,
      date: ethiopianDateToGregorianISO(next) || '',
    }));
    setErrors((previousErrors) => ({ ...previousErrors, date: '' }));
    setSuccess('');
  }

  function resetForm() {
    setForm((prev) => ({ ...prev, age: '', diagnosis: '' }));
    setEditingPendingId(null);
    setErrors({});
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaveError('');
    setSuccess('');
    if (!isDepartment(selectedDepartment)) {
      setErrors({ department: 'Select a department before adding this encounter.' });
      return;
    }
    const result = validateEncounter(form, { diagnoses });
    if (!result.valid) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    const payload = {
      id: editingRecord?.id || editingPendingId || createId('enc'),
      date: form.date,
      age: Number(form.age),
      sex: form.sex,
      diagnosis: form.diagnosis.trim(),
      department: selectedDepartment,
      diagnosisId: diagnoses.find((item) => item.name === form.diagnosis)?.id || '',
      diagnosisCode: diagnoses.find((item) => item.name === form.diagnosis)?.code || '',
    };

    if (!editingRecord) {
      setPendingRecords((previous) => editingPendingId
        ? previous.map((record) => (record.id === editingPendingId ? payload : record))
        : [...previous, payload]);
      setSuccess(editingPendingId ? 'Pending encounter updated.' : 'Encounter added to the pending queue.');
      resetForm();
      ageRef.current?.focus();
      return;
    }

    setSaving(true);
    const saveResult = await (editingRecord ? updateRecord(editingRecord.id, payload) : addRecord(payload));
    setSaving(false);
    if (!saveResult.ok) {
      setSaveError(saveResult.error);
      return;
    }
    setSuccess(saveResult.refreshError
      ? 'Encounter updated in the cloud, but the latest facility records could not be reloaded.'
      : 'Encounter updated and synced to this facility.');
    onDone?.();
  }

  function editPendingRecord(record) {
    chooseDepartment(record.department || '');
    setEthiopianDate(getInitialEthiopianDate(record.date));
    setForm({
      date: record.date,
      age: String(record.age),
      sex: record.sex,
      diagnosis: record.diagnosis,
    });
    setEditingPendingId(record.id);
    setErrors({});
    setSuccess('');
    setSaveError('');
    ageRef.current?.focus();
  }

  function removePendingRecord(id) {
    setPendingRecords((previous) => previous.filter((record) => record.id !== id));
    setUncertainIds((previous) => previous.filter((uncertainId) => uncertainId !== id));
    if (editingPendingId === id) resetForm();
  }

  async function handleSaveAll() {
    if (savingRef.current || pendingCount === 0) return;
    const hasUnassignedDepartment = pendingRecords.some((record) => !isDepartment(record.department))
      || pendingAggregates.some((item) => !isDepartment(item.department));
    if (hasUnassignedDepartment) {
      setSaveError('Every pending entry must have a department before saving.');
      return;
    }
    const invalidCount = pendingValidations.filter(({ errors: validationErrors }) =>
      Object.keys(validationErrors).length > 0
    ).length;
    if (invalidCount > 0) {
      setSaveError(`${invalidCount} pending encounter${invalidCount === 1 ? '' : 's'} need correction before saving.`);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    setSuccess('');
    setSaveProgress({ completed: 0, total: pendingCount, saved: 0 });
    let encounterMessage = '';
    let aggregateMessage = '';
    try {
      if (pendingRecords.length > 0) {
      const result = await addRecords(pendingRecords, {
        verifyIds: uncertainIds,
        batchSize: BATCH_SIZE,
        onProgress: (progress) => setSaveProgress({
          ...progress,
          total: pendingCount,
        }),
      });
      if (!result.ok) {
        encounterMessage = result.error;
      } else {
        const savedIds = new Set(result.savedRecords.map((record) => record.id));
        setPendingRecords((previous) => retainPendingRecords(previous, result.savedRecords));
        setUncertainIds(result.uncertainIds);
        const errorSummary = result.errors.map(({ id, message }) => `${id}: ${message}`).join(' ');
        if (errorSummary) encounterMessage = errorSummary;
        if (result.refreshError) encounterMessage = `${encounterMessage} Facility records could not be refreshed.`.trim();
        setSaveProgress({
          completed: result.savedRecords.length,
          total: pendingCount,
          saved: result.savedRecords.length,
        });
      }
      }

      if (pendingAggregates.length > 0) {
      const aggregateResult = await aggregateRef.current?.saveAll();
      if (!aggregateResult?.ok) {
        aggregateMessage = aggregateResult?.error || 'Registration-book counts could not be saved.';
      } else if (aggregateResult.errors?.length) {
        aggregateMessage = aggregateResult.errors.map(({ diagnosisId, department, message }) =>
          `${departmentLabel(department) ? `${departmentLabel(department)} · ` : ''}${diagnosisId}: ${message}`
        ).join(' ');
      }
      }

      if (encounterMessage || aggregateMessage) {
      setSaveError([encounterMessage, aggregateMessage].filter(Boolean).join(' '));
      }
      setSuccess('Save All processing finished. Any unconfirmed entries remain in the pending queue.');
    } catch (error) {
      setSaveError(error.message || 'The batch could not be saved. Pending entries were retained.');
    } finally {
      savingRef.current = false;
      setSaving(false);
      setSaveProgress(null);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await refreshDashboardData();
      setLastUpdated(new Date());
    } catch {
      // The application shell reports facility sync failures.
    } finally {
      setRefreshing(false);
    }
  }

  function clearPendingQueue() {
    setPendingRecords([]);
    setPendingAggregates([]);
    setUncertainIds([]);
    setUncertainAggregateIds([]);
    setEditingPendingId(null);
    setForm((previous) => ({ ...previous, age: '', diagnosis: '' }));
    setErrors({});
  }

  function editAggregateQueueItem(item) {
    setSelectedDepartment(item.department || '');
    aggregateRef.current?.editEntry(item);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function removeAggregateQueueItem(id) {
    setPendingAggregates((previous) => previous.filter((item) => item.id !== id));
  }

  return (
    <main className="aopd-page aopd-entry-page">
      <header className="entry-workspace-header">
        <div className="entry-brand">
          <span className="entry-brand-mark" aria-hidden="true"><EntryMedicalIcon /></span>
          <span>
            <small>OPD MONTHLY REPORTING SYSTEM</small>
            <strong>{settings.healthCenterName || 'Buta Bedaso Health Center'}</strong>
          </span>
        </div>
        <div className="entry-header-controls">
          <label>
            Ethiopian year
            <input
              type="number"
              min="2"
              max="9999"
              value={reportingYear}
              disabled={saving || pendingAggregates.length > 0}
              onChange={(event) => setReportingYear(event.target.value === '' ? '' : Number(event.target.value))}
            />
          </label>
          <label>
            Ethiopian month
            <select value={reportingMonth} disabled={saving || pendingAggregates.length > 0} onChange={(event) => setReportingMonth(Number(event.target.value))}>
              {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>{name}</option>
              ))}
            </select>
          </label>
          <div className="entry-reporting-period">
            <CalendarEntryIcon />
            <span><small>Reporting period</small><strong>{reportingRange}</strong></span>
          </div>
          <div className="entry-last-updated">
            <span className={`entry-online-dot${isOnline ? '' : ' is-offline'}`} />
            <span><small>Last updated</small><strong>{lastUpdated.toLocaleString('en-ET', {
              day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
            })}</strong></span>
          </div>
          <button type="button" className="entry-refresh" onClick={handleRefresh} disabled={refreshing || syncStatus === 'loading'}>
            <RefreshEntryIcon /> {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          {canWriteEncounters && (
            <Link
              className="entry-new-shortcut"
              to="/adult-opd/entry"
              onClick={() => ageRef.current?.focus()}
            >
              + New Encounter
            </Link>
          )}
        </div>
      </header>

      <section className="entry-hero">
        <div className="entry-hero-copy">
          <span className="entry-hero-icon" aria-hidden="true"><PatientGroupIcon /></span>
          <span>
            <span className="entry-hero-kicker">PATIENT CARE • DATA ENTRY</span>
            <h1>{editingRecord ? 'Edit OPD encounter' : 'Patient Entry'}</h1>
            <p>Record each OPD encounter once. Age group and OPD category are calculated automatically.</p>
          </span>
        </div>
        <div className="entry-hero-visual" aria-hidden="true">
          <span className="hero-orbit orbit-one" /><span className="hero-orbit orbit-two" />
          <span className="hero-cross"><EntryMedicalIcon /></span>
          <span className="hero-pulse"><PulseEntryIcon /></span>
        </div>
        <div className="aopd-entry-help">
          <HelpHint label="Patient entry help">
            Enter age as a whole number of years and choose an active diagnosis from the suggestions. Individual encounters under age 5 are outside OPD report categories; use registration-book counts for the under-five report columns. Enter aggregate counts only for cases not already included as individual encounters.
          </HelpHint>
        </div>
      </section>

      <section className="entry-department-selector" aria-labelledby="entry-department-heading">
        <div className="entry-department-copy">
          <span className="entry-department-icon" aria-hidden="true"><EntryMedicalIcon /></span>
          <span>
            <h2 id="entry-department-heading">Select Department</h2>
            <p>This department applies to new entries in both panels. Existing queue items keep their original department.</p>
          </span>
        </div>
        <div className="entry-department-options" role="group" aria-labelledby="entry-department-heading">
          {DEPARTMENTS.map(({ id, label }) => (
            <button
              type="button"
              key={id}
              className={`entry-department-option department-${id.toLowerCase()}${selectedDepartment === id ? ' is-selected' : ''}`}
              aria-pressed={selectedDepartment === id}
              onClick={() => chooseDepartment(id)}
              disabled={saving || Boolean(editingPendingId)}
            >
              <DepartmentEntryIcon department={id} />
              <span>{label}</span>
              <span className="entry-department-check" aria-hidden="true">{selectedDepartment === id ? '✓' : ''}</span>
            </button>
          ))}
        </div>
        {errors.department && <p className="aopd-error entry-department-error" role="alert">{errors.department}</p>}
      </section>

      <section className="entry-panels" aria-label="OPD entry forms">
        <article className="entry-panel individual-entry-panel">
          <div className="entry-panel-heading individual-heading">
            <span className="entry-panel-icon" aria-hidden="true"><PatientIcon /></span>
            <span><h2>{editingRecord ? 'Edit individual encounter' : 'Individual patient entry'}</h2><p>Department: {departmentLabel(selectedDepartment) || 'Select above'}</p></span>
          </div>
          <form className="aopd-entry" onSubmit={handleSubmit}>
            <div className="aopd-entry-ethiopian-date">
              <span className="aopd-entry-field-label">Encounter date · Ethiopian calendar</span>
              <div className="aopd-entry-ethiopian-date-fields">
                <label><span>Year</span><input type="number" min="1" max="9999" step="1" value={ethiopianDate.year} onChange={(event) => handleEthiopianDateChange('year', event.target.value)} required disabled={saving} aria-label="Encounter year (Ethiopian)" /></label>
                <label><span>Month</span><select value={ethiopianDate.month} onChange={(event) => handleEthiopianDateChange('month', event.target.value)} required disabled={saving} aria-label="Encounter month (Ethiopian)"><option value="">Select month</option>{ENTRY_MONTH_NAMES.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></label>
                <label><span>Day</span><select value={ethiopianDate.day} onChange={(event) => handleEthiopianDateChange('day', event.target.value)} required disabled={saving || !Number(ethiopianDate.year) || !Number(ethiopianDate.month)} aria-label="Encounter day (Ethiopian)"><option value="">Select day</option>{Array.from({ length: daysInEthiopianMonth(ethiopianDate.year, ethiopianDate.month) }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
              </div>
              <p className="aopd-entry-date-preview" aria-live="polite">Selected date: {formatEntryDate(form.date)}</p>
              {errors.date && <span className="aopd-error">{errors.date}</span>}
            </div>

            <label className="aopd-entry-age">
              Age <span className="entry-input-hint">in completed years</span>
              <input ref={ageRef} type="number" min="0" step="1" value={form.age} onChange={(event) => handleChange('age', event.target.value)} required disabled={saving} placeholder="e.g. 24" />
              {errors.age && <span className="aopd-error">{errors.age}</span>}
            </label>

            <fieldset className="aopd-entry-sex">
              <legend>Sex</legend>
              <label className="aopd-inline"><input type="radio" name="sex" checked={form.sex === SEX.MALE} onChange={() => handleChange('sex', SEX.MALE)} disabled={saving} /><span aria-hidden="true">♂</span> Male</label>
              <label className="aopd-inline"><input type="radio" name="sex" checked={form.sex === SEX.FEMALE} onChange={() => handleChange('sex', SEX.FEMALE)} disabled={saving} /><span aria-hidden="true">♀</span> Female</label>
              {errors.sex && <span className="aopd-error">{errors.sex}</span>}
            </fieldset>

            {errors.department && <span className="aopd-error individual-department-error">{errors.department}</span>}

            <label className="aopd-entry-diagnosis">
              Diagnosis
              {diagnoses.filter((item) => item.active !== false).length === 0 && <span className="aopd-error" role="status">This facility has no active diagnosis catalog yet. Ask an owner or admin to initialize it.</span>}
              <DiagnosisAutocomplete diagnoses={diagnoses} value={form.diagnosis} onChange={(value) => handleChange('diagnosis', value)} inputRef={diagnosisRef} placeholder="Search diagnosis or ESV-1 code" disabled={saving || !canWriteEncounters} />
              {errors.diagnosis && <span className="aopd-error">{errors.diagnosis}</span>}
            </label>

            <div className="aopd-classification" aria-live="polite">
              <div className="classification-title"><PulseEntryIcon /><h3>Automatic classification</h3></div>
              {!preview && <p>Enter age to see age group and OPD category.</p>}
              {preview && <dl>
                <div><dt>Age group</dt><dd>{preview.ageGroup || 'None'}</dd></div>
                <div><dt>OPD category</dt><dd>{preview.opdCategory === OPD_CATEGORY.ADULT ? 'OPD' : preview.opdCategory === OPD_CATEGORY.OUTSIDE ? 'Outside OPD Categories' : preview.opdCategory}</dd></div>
                <div><dt>Included in OPD report</dt><dd>{preview.includedInAdultReport ? 'YES' : 'NO'}</dd></div>
              </dl>}
              {preview?.opdCategory === OPD_CATEGORY.OUTSIDE && <p className="aopd-warn">This age is outside OPD reporting categories.</p>}
            </div>

            <div className="aopd-actions">
              <button type="submit" className="aopd-btn" disabled={saving || !canWriteEncounters}>
                {editingRecord ? (saving ? 'Saving…' : 'Save changes') : (editingPendingId ? 'Update pending entry' : 'Add to Pending Queue')}
              </button>
              {(editingRecord || editingPendingId) && <button type="button" className="aopd-btn secondary" onClick={editingRecord ? onDone : resetForm} disabled={saving}>Cancel</button>}
            </div>
            {saveError && <p className="aopd-error entry-feedback" role="alert">{saveError}</p>}
            {success && <p className="aopd-success entry-feedback" role="status">{success}</p>}
          </form>
        </article>

        {!editingRecord && <article className="entry-panel aggregate-entry-panel">
          <div className="entry-panel-heading aggregate-heading">
            <span className="entry-panel-icon" aria-hidden="true"><BookIcon /></span>
            <span><h2>Registration-book counts</h2><p>{departmentLabel(selectedDepartment) || 'Select a department'} · Monthly totals by diagnosis, age group, and sex</p></span>
          </div>
          <AggregateEntry
            ref={aggregateRef}
            embedded
            bulk
            sharedQueue={pendingAggregates}
            onQueueChange={setPendingAggregates}
            onUncertainChange={setUncertainAggregateIds}
            showQueue={false}
            reportingYear={reportingYear}
            reportingMonth={reportingMonth}
            department={selectedDepartment}
            onDepartmentChange={chooseDepartment}
            onReportingPeriodChange={({ year: nextYear, month: nextMonth }) => {
              setReportingYear(nextYear);
              setReportingMonth(nextMonth);
            }}
          />
        </article>}
      </section>

      {!editingRecord && <section className="aopd-pending entry-pending" aria-labelledby="aopd-pending-heading">
        <div className="entry-pending-heading">
          <div className="entry-pending-title">
            <span className="entry-panel-icon" aria-hidden="true"><QueueIcon /></span>
            <span>
              <h2 id="aopd-pending-heading">Pending queue <span>{pendingCount}</span></h2>
              <p>Review both encounter records and registration-book counts before saving.</p>
            </span>
          </div>
          <button type="button" className="entry-clear-queue" onClick={clearPendingQueue} disabled={saving || pendingCount === 0 || uncertainIds.length > 0 || uncertainAggregateIds.length > 0}>Clear all</button>
        </div>

        <div className="entry-queue-summary">
          <span><strong>{pendingCount.toLocaleString()}</strong> entries</span>
          <span><strong>{pendingRecords.length.toLocaleString()}</strong> individual encounters</span>
          <span><strong>{pendingAggregateTotals.cases.toLocaleString()}</strong> registration-book cases</span>
          <span><strong>{(pendingRecords.filter((record) => record.sex === SEX.MALE).length + pendingAggregateTotals.male).toLocaleString()}</strong> male</span>
          <span><strong>{(pendingRecords.filter((record) => record.sex === SEX.FEMALE).length + pendingAggregateTotals.female).toLocaleString()}</strong> female</span>
        </div>

        {saveProgress && <p className="aopd-pending-progress" role="status">Processed {saveProgress.completed} of {saveProgress.total}; confirmed saved: {saveProgress.saved}.</p>}
        {saveError && <p className="aopd-error entry-queue-feedback" role="alert">{saveError}</p>}
        {success && <p className="aopd-success entry-queue-feedback" role="status">{success}</p>}
        {(pendingRecords.length > 0 || pendingAggregates.length > 0) ? (
          <div className="aopd-table-wrap">
            <table className="aopd-pending-table entry-unified-table">
              <thead><tr><th>Number</th><th>Type</th><th>Department</th><th>Diagnosis</th><th>Age group</th><th>Sex</th><th>Date</th><th>Details</th><th>Action</th></tr></thead>
              <tbody>
                {pendingRecords.map((record, index) => {
                  const classification = classifyAge(record.age);
                  const validation = pendingValidations.find((item) => item.id === record.id)?.errors || {};
                  const uncertain = uncertainIds.includes(record.id);
                  return <tr key={record.id}>
                    <td>{index + 1}</td>
                    <td><span className="queue-type individual">Individual</span></td>
                    <td>{departmentLabel(record.department) || 'Unassigned'}</td>
                    <td>{record.diagnosis}</td>
                    <td>{classification.ageGroup || 'Outside OPD'}</td>
                    <td>{record.sex}</td>
                    <td>{formatEntryDate(record.date)}</td>
                    <td>{record.age} years · {classification.includedInAdultReport ? 'OPD' : 'Not in OPD total'}{Object.values(validation).length ? ` · ${Object.values(validation).join(' ')}` : ''}{uncertain ? ' · Save status unconfirmed' : ''}</td>
                    <td className="aopd-row-actions">
                      <button type="button" onClick={() => editPendingRecord(record)} disabled={saving || uncertain}>Edit</button>
                      <button type="button" className="danger-text" onClick={() => removePendingRecord(record.id)} disabled={saving || uncertain}>Remove</button>
                    </td>
                  </tr>;
                })}
                {pendingAggregates.map((item, index) => {
                  const group = MONTHLY_DIAGNOSIS_AGE_GROUPS.find(({ key }) => key === item.ageGroupKey);
                  const uncertain = uncertainAggregateIds.includes(monthlyDiagnosisCountIdentity(item));
                  return <tr key={item.id}>
                    <td>{pendingRecords.length + index + 1}</td>
                    <td><span className="queue-type aggregate">Registration book</span></td>
                    <td>{departmentLabel(item.department) || 'Unassigned'}</td>
                    <td>{item.diagnosisName}{item.diagnosisCode ? <small className="queue-diagnosis-code">{item.diagnosisCode}</small> : null}</td>
                    <td>{group?.label || '—'}</td>
                    <td>{item.sex}</td>
                    <td>{ETHIOPIAN_REPORTING_MONTH_NAMES[Number(item.reportingMonth) - 1]} {item.reportingYear}</td>
                    <td>{Number(item.count).toLocaleString()} cases{uncertain ? ' · Save status unconfirmed' : ''}</td>
                    <td className="aopd-row-actions">
                      <button type="button" onClick={() => editAggregateQueueItem(item)} disabled={saving || uncertain}>Edit</button>
                      <button type="button" className="danger-text" onClick={() => removeAggregateQueueItem(item.id)} disabled={saving || uncertain}>Remove</button>
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="entry-empty-queue">
            <span aria-hidden="true"><QueueIcon /></span>
            <strong>Your pending queue is empty</strong>
            <p>New individual encounters and registration-book counts will appear here for review.</p>
          </div>
        )}
        {(uncertainIds.length > 0 || uncertainAggregateIds.length > 0) && <p className="aopd-warn" role="status">Some save results could not be confirmed. Retry Save All to verify those entries before removing them.</p>}
        <div className="entry-save-bar">
          <span>{pendingCount ? `${pendingCount} pending entries · sent in batches` : 'Add records before saving to the cloud.'}</span>
          <button type="button" className="entry-save-all" onClick={handleSaveAll} disabled={saving || pendingCount === 0 || (!canWriteEncounters && !canWriteMonthlyDiagnosisCounts)}>
            <CloudEntryIcon /> {saving ? 'Saving batches…' : `Save All to the Cloud${pendingCount ? ` (${pendingCount})` : ''}`}
          </button>
        </div>
      </section>}
    </main>
  );
}

function EntryMedicalIcon() {
  return <svg viewBox="0 0 40 40"><path d="M16 4h8v12h12v8H24v12h-8V24H4v-8h12z" /></svg>;
}

function CalendarEntryIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></svg>;
}

function RefreshEntryIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></svg>;
}

function PatientGroupIcon() {
  return <svg viewBox="0 0 48 48"><circle cx="18" cy="14" r="6" /><circle cx="32" cy="16" r="5" /><path d="M6 38v-4a12 12 0 0 1 24 0v4zm25-12a9 9 0 0 1 11 9v3h-8" /></svg>;
}

function PatientIcon() {
  return <svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4" /><path d="M4 21a8 8 0 0 1 16 0M12 11v6m-3-3h6" /></svg>;
}

function BookIcon() {
  return <svg viewBox="0 0 24 24"><path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H21v18H7.5A2.5 2.5 0 0 1 5 17.5zM5 5h13m-9 4h8m-8 4h8" /><path d="M3 5v14a3 3 0 0 0 3 3h15" /></svg>;
}

function QueueIcon() {
  return <svg viewBox="0 0 24 24"><path d="M4 5h16M4 12h16M4 19h10" /><circle cx="18" cy="19" r="3" /></svg>;
}

function PulseEntryIcon() {
  return <svg viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4" /></svg>;
}

function CloudEntryIcon() {
  return <svg viewBox="0 0 24 24"><path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z" /><path d="m9 14 3 3 3-3m-3-5v8" /></svg>;
}

function DepartmentEntryIcon({ department }) {
  if (department === 'EMERGENCY') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3.5 19h17L12 3Z" /><path d="M12 9v4m0 3h.01" /></svg>;
  }
  if (department === 'YOUTH') {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3.5 20a5.5 5.5 0 0 1 11 0m.5-4a4 4 0 0 1 6 3.5" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4" /><path d="M4 21a8 8 0 0 1 16 0M12 11v6m-3-3h6" /></svg>;
}
