import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit3,
  FileText,
  HeartPulse,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  currentEthiopianDate,
  currentEthiopianReportingPeriod,
  daysInEthiopianMonth,
  ETHIOPIAN_MONTH_NAMES,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  ethiopianDateToGregorianISO,
  formatEthiopianDate,
  getEthiopianDateParts,
  previousEthiopianReportingMonth,
} from '../utils/ethiopianCalendar';
import {
  buildPictMonthComparison,
  getPictPeriodAvailability,
  getPictReportingPeriodLabel,
  preparePictServiceRecord,
} from '../services/pictReporting.mjs';
import {
  confirmPictZeroPeriod,
  countPictServicesForDate,
  createPictServiceRecord,
  deletePictServiceRecord,
  listPictReportingHistory,
  listPictServicesForPeriod,
  updatePictServiceRecord,
} from '../services/pictReportingData';
import { exportPictReportingPdf } from '../services/pictReportingPdf';
import './PictReporting.css';

const WRITABLE_ROLES = new Set(['owner', 'admin', 'data_entry']);
const DELETE_ROLES = new Set(['owner', 'admin']);
const numberFormat = new Intl.NumberFormat();

function getTodayISO() {
  return ethiopianDateToGregorianISO(currentEthiopianDate());
}

function initialEthiopianDate(serviceDate = '') {
  return (serviceDate && getEthiopianDateParts(serviceDate))
    || currentEthiopianDate()
    || { year: '', month: '', day: '' };
}

function createRequestKey() {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('This browser cannot create a secure save request. Use an up-to-date browser and try again.');
  }
  return globalThis.crypto.randomUUID();
}

function scrollToElement(id) {
  const target = document.getElementById(id);
  const reduceMotion = window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

function Alert({ type = 'error', children, onDismiss }) {
  const Icon = type === 'success' ? CheckCircle2 : ShieldCheck;
  return (
    <div className={`aopd-pict-alert is-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <span>{children}</span>
      {onDismiss && (
        <button type="button" aria-label="Dismiss message" onClick={onDismiss}>
          <X size={16} />
        </button>
      )}
    </div>
  );
}

function EthiopianDateFields({ value, onChange, disabled }) {
  const days = value.year && value.month
    ? daysInEthiopianMonth(value.year, value.month)
    : 0;
  return (
    <div className="aopd-pict-date-fields">
      <label>
        <span>Month</span>
        <select
          value={value.month}
          onChange={(event) => onChange('month', event.target.value)}
          required
          disabled={disabled}
          aria-label="Service month in Ethiopian calendar"
        >
          <option value="">Select month</option>
          {ETHIOPIAN_MONTH_NAMES.map((month, index) => (
            <option key={month} value={index + 1}>{month}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Day</span>
        <select
          value={value.day}
          onChange={(event) => onChange('day', event.target.value)}
          required
          disabled={disabled || !days}
          aria-label="Service day in Ethiopian calendar"
        >
          <option value="">Select day</option>
          {Array.from({ length: days }, (_, index) => (
            <option key={index + 1} value={index + 1}>{index + 1}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Year <b>E.C.</b></span>
        <input
          type="number"
          min="2"
          max="9999"
          step="1"
          value={value.year}
          onChange={(event) => onChange('year', event.target.value)}
          required
          disabled={disabled}
          aria-label="Service year in Ethiopian calendar"
        />
      </label>
    </div>
  );
}

export default function PictReporting() {
  const { facilityId, role, settings } = useAdultOpd();
  const initialPeriod = useMemo(() => currentEthiopianReportingPeriod(), []);
  const [reportingYear, setReportingYear] = useState(initialPeriod.year);
  const [reportingMonth, setReportingMonth] = useState(initialPeriod.month);
  const [records, setRecords] = useState([]);
  const [history, setHistory] = useState([]);
  const [todayTotal, setTodayTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmingZero, setConfirmingZero] = useState(false);
  const [pdfBusyKey, setPdfBusyKey] = useState('');
  const [serviceDate, setServiceDate] = useState(() => initialEthiopianDate());
  const [notes, setNotes] = useState('');
  const [editingRecord, setEditingRecord] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const requestKeyRef = useRef(null);
  const savingRef = useRef(false);
  const loadGenerationRef = useRef(0);
  const activeFacilityRef = useRef(facilityId);

  const canWrite = Boolean(facilityId) && WRITABLE_ROLES.has(role);
  const canDelete = Boolean(facilityId) && DELETE_ROLES.has(role);
  const todayISO = getTodayISO();
  const previousPeriod = useMemo(
    () => previousEthiopianReportingMonth(reportingYear, reportingMonth),
    [reportingYear, reportingMonth]
  );
  const periodLabel = getPictReportingPeriodLabel(reportingYear, reportingMonth);
  const currentPeriod = history.find((period) =>
    period.reportingYear === Number(reportingYear)
    && period.reportingMonth === Number(reportingMonth)
  );
  const previousPeriodHistory = previousPeriod.year >= 2
    ? history.find((period) =>
      period.reportingYear === Number(previousPeriod.year)
      && period.reportingMonth === Number(previousPeriod.month)
    )
    : null;
  const currentAvailability = getPictPeriodAvailability(records, currentPeriod);
  const currentTotal = currentAvailability.total;
  const previousAvailable = dataLoaded && Boolean(previousPeriodHistory);
  const previousTotal = previousAvailable ? previousPeriodHistory.totalServices : 0;
  const comparison = buildPictMonthComparison({
    currentTotal,
    currentAvailable: dataLoaded && currentAvailability.available,
    previousTotal,
    previousAvailable,
  });
  const yearOptions = useMemo(() => {
    const years = new Set(
      Array.from({ length: 11 }, (_, index) => Number(initialPeriod.year) - 5 + index)
        .filter((year) => year >= 2)
    );
    history.forEach(({ reportingYear: year }) => years.add(year));
    years.add(Number(reportingYear));
    return [...years].filter((year) => year >= 2).sort((left, right) => right - left);
  }, [history, initialPeriod.year, reportingYear]);
  const monthName = ETHIOPIAN_REPORTING_MONTH_NAMES[Number(reportingMonth) - 1] || '';
  const facilityName = settings.healthCenterName?.trim() || 'Facility name not set';
  const facilityAddress = [settings.region, settings.zone, settings.woreda]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' · ');

  const refreshData = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    if (!facilityId) {
      setLoadError('Select an authorized cloud facility to load PICT reports.');
      setDataLoaded(false);
      setRecords([]);
      setHistory([]);
      setTodayTotal(0);
      setIsLoading(false);
      return false;
    }

    setIsLoading(true);
    setDataLoaded(false);
    setLoadError('');
    setRecords([]);
    setHistory([]);
    setTodayTotal(0);
    try {
      const [periodRecords, periods, todayCount] = await Promise.all([
        listPictServicesForPeriod(facilityId, reportingYear, reportingMonth),
        listPictReportingHistory(facilityId),
        countPictServicesForDate(facilityId, todayISO),
      ]);
      if (generation !== loadGenerationRef.current) return false;
      setRecords(periodRecords);
      setHistory(periods);
      setTodayTotal(todayCount);
      setDataLoaded(true);
      return true;
    } catch (error) {
      if (generation !== loadGenerationRef.current) return false;
      setLoadError(error instanceof Error ? error.message : 'PICT records could not be loaded.');
      setDataLoaded(false);
      return false;
    } finally {
      if (generation === loadGenerationRef.current) setIsLoading(false);
    }
  }, [facilityId, reportingYear, reportingMonth, todayISO]);

  useEffect(() => {
    refreshData();
    return () => {
      loadGenerationRef.current += 1;
    };
  }, [refreshData]);

  useEffect(() => {
    if (activeFacilityRef.current === facilityId) return;
    activeFacilityRef.current = facilityId;
    setEditingRecord(null);
    setDeleteTarget(null);
    setServiceDate(initialEthiopianDate());
    setNotes('');
    requestKeyRef.current = null;
    clearMessages();
  }, [facilityId]);

  function clearMessages() {
    setFormError('');
    setSuccess('');
  }

  function handleDateChange(part, value) {
    const next = { ...serviceDate, [part]: value };
    if (part !== 'day' && next.day) {
      const monthLength = daysInEthiopianMonth(next.year, next.month);
      if (Number(next.day) > monthLength) next.day = '';
    }
    setServiceDate(next);
    if (!editingRecord) requestKeyRef.current = null;
    clearMessages();
  }

  function resetEntryForm() {
    setEditingRecord(null);
    setServiceDate(initialEthiopianDate());
    setNotes('');
    requestKeyRef.current = null;
    clearMessages();
  }

  function beginEdit(record) {
    setEditingRecord(record);
    setServiceDate(initialEthiopianDate(record.serviceDate));
    setNotes(record.notes || '');
    requestKeyRef.current = null;
    clearMessages();
    scrollToElement('aopd-pict-entry');
  }

  async function handleSave(event) {
    event.preventDefault();
    if (savingRef.current) return;
    if (!canWrite) {
      setFormError('Your facility role does not allow PICT data entry.');
      return;
    }
    const gregorianServiceDate = ethiopianDateToGregorianISO(serviceDate);
    if (!gregorianServiceDate) {
      setFormError('Select a valid Ethiopian service date.');
      return;
    }

    let preparedRecord;
    try {
      preparedRecord = preparePictServiceRecord(gregorianServiceDate, notes);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Check the Ethiopian service date.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    clearMessages();
    try {
      let savedRecord;
      if (editingRecord) {
        savedRecord = await updatePictServiceRecord(facilityId, editingRecord, preparedRecord);
      } else {
        requestKeyRef.current ||= createRequestKey();
        savedRecord = await createPictServiceRecord(facilityId, preparedRecord, requestKeyRef.current);
      }

      requestKeyRef.current = null;
      setSuccess(`Record #${numberFormat.format(savedRecord.recordNumber)} saved successfully.`);
      setEditingRecord(null);
      setNotes('');
      setServiceDate(initialEthiopianDate());

      if (
        savedRecord.reportingYear !== Number(reportingYear)
        || savedRecord.reportingMonth !== Number(reportingMonth)
      ) {
        setReportingYear(savedRecord.reportingYear);
        setReportingMonth(savedRecord.reportingMonth);
      } else {
        await refreshData();
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The PICT record could not be saved.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleConfirmZero() {
    if (!canWrite || confirmingZero || records.length > 0) return;
    setConfirmingZero(true);
    clearMessages();
    try {
      await confirmPictZeroPeriod(facilityId, Number(reportingYear), Number(reportingMonth));
      setSuccess(`Zero services confirmed for ${monthName} ${reportingYear} E.C.`);
      await refreshData();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The zero-service report could not be saved.');
    } finally {
      setConfirmingZero(false);
    }
  }

  async function handleDelete() {
    if (!canDelete || !deleteTarget || deleting) return;
    setDeleting(true);
    setFormError('');
    setSuccess('');
    try {
      await deletePictServiceRecord(facilityId, deleteTarget);
      setDeleteTarget(null);
      setSuccess(`Record #${numberFormat.format(deleteTarget.recordNumber)} deleted.`);
      await refreshData();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The PICT record could not be deleted.');
    } finally {
      setDeleting(false);
    }
  }

  async function handlePdfExport(year, month) {
    const key = `${year}-${month}`;
    if (pdfBusyKey) return;
    setPdfBusyKey(key);
    setFormError('');
    try {
      const priorPeriod = previousEthiopianReportingMonth(year, month);
      const [reportRecords, previousRecords, periods] = await Promise.all([
        listPictServicesForPeriod(facilityId, year, month),
        priorPeriod.year >= 2
          ? listPictServicesForPeriod(facilityId, priorPeriod.year, priorPeriod.month)
          : Promise.resolve([]),
        listPictReportingHistory(facilityId),
      ]);
      const reportPeriod = periods.find((period) =>
        period.reportingYear === Number(year) && period.reportingMonth === Number(month)
      );
      const previousReportPeriod = periods.find((period) =>
        period.reportingYear === Number(priorPeriod.year)
        && period.reportingMonth === Number(priorPeriod.month)
      );
      await exportPictReportingPdf({
        facilityName,
        facilityRegion: facilityAddress,
        year,
        month,
        records: reportRecords,
        period: reportPeriod,
        previousPeriod: { reportingYear: priorPeriod.year, reportingMonth: priorPeriod.month },
        previousRecords,
        previousAvailable: Boolean(previousReportPeriod),
      });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The PICT PDF could not be generated.');
    } finally {
      setPdfBusyKey('');
    }
  }

  return (
    <main className="aopd-page aopd-pict-page">
      <header className="aopd-pict-hero" id="aopd-pict-overview">
        <div className="aopd-pict-brand">
          <span className="aopd-pict-brand-icon"><HeartPulse size={43} strokeWidth={2.2} /></span>
          <div>
            <span className="aopd-pict-eyebrow">FACILITY REPORTING</span>
            <h1>PICT Reporting</h1>
            <p>Patient Information and Counselling Tool</p>
          </div>
        </div>
        <div className="aopd-pict-facility">
          <Building2 size={22} aria-hidden="true" />
          <div>
            <strong>{facilityName}</strong>
            <small>{facilityAddress || 'Health facility'}</small>
          </div>
          <span className={`aopd-pict-status${facilityId ? '' : ' is-demo'}`}>
            <i aria-hidden="true" />{facilityId ? 'Active' : 'Demo'}
          </span>
        </div>
        <div className="aopd-pict-period">
          <div className="aopd-pict-period-selectors">
            <label>
              <span>Reporting month</span>
              <select
                value={reportingMonth}
                onChange={(event) => setReportingMonth(Number(event.target.value))}
                aria-label="Select Ethiopian reporting month"
              >
                {ETHIOPIAN_REPORTING_MONTH_NAMES.map((month, index) => (
                  <option value={index + 1} key={month}>{month}</option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </label>
            <label>
              <span>Year</span>
              <select
                value={reportingYear}
                onChange={(event) => setReportingYear(Number(event.target.value))}
                aria-label="Select Ethiopian reporting year"
              >
                {yearOptions.map((year) => <option value={year} key={year}>{year} E.C.</option>)}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </label>
          </div>
          <div className="aopd-pict-period-range">
            <CalendarRange size={17} aria-hidden="true" />
            <span><strong>{periodLabel}</strong><small>21st – 20th · Ethiopian calendar</small></span>
          </div>
        </div>
      </header>

      {loadError && <Alert type="error">{loadError}</Alert>}
      {success && <Alert type="success" onDismiss={() => setSuccess('')}>{success}</Alert>}
      {formError && <Alert type="error" onDismiss={() => setFormError('')}>{formError}</Alert>}

      <section className="aopd-pict-summary-grid" aria-label="PICT reporting summary">
        <article className="aopd-pict-summary-card tone-blue">
          <span className="aopd-pict-summary-icon"><CalendarDays size={23} /></span>
          <div>
            <span>Today&apos;s Services</span>
            <strong>{dataLoaded ? numberFormat.format(todayTotal) : '—'}</strong>
            <small>{formatEthiopianDate(todayISO)}</small>
          </div>
        </article>
        <article className="aopd-pict-summary-card tone-green">
          <span className="aopd-pict-summary-icon"><CalendarDays size={23} /></span>
          <div>
            <span>Monthly Total</span>
            <strong>{dataLoaded ? numberFormat.format(currentTotal) : '—'}</strong>
            <small>{monthName} {reportingYear} E.C.</small>
            <small className="aopd-pict-comparison-note">
              {previousAvailable
                ? `Previous: ${numberFormat.format(previousTotal)} · Change: ${comparison.differenceLabel}`
                : 'No previous report available'}
            </small>
            {dataLoaded && records.length === 0 && !currentAvailability.zeroConfirmed && canWrite && (
              <button
                className="aopd-pict-zero-confirm"
                type="button"
                onClick={handleConfirmZero}
                disabled={confirmingZero || isLoading}
              >
                {confirmingZero ? 'Confirming…' : 'Confirm zero services'}
              </button>
            )}
            {currentAvailability.zeroConfirmed && records.length === 0 && (
              <small className="aopd-pict-zero-status">Zero services confirmed</small>
            )}
          </div>
        </article>
        <article className="aopd-pict-summary-card tone-purple">
          <span className="aopd-pict-summary-icon"><FileText size={23} /></span>
          <div className="aopd-pict-report-card">
            <span>Monthly Report</span>
            <strong>PDF</strong>
            <small>{monthName} {reportingYear} E.C.</small>
            <button
              className="aopd-pict-download-button"
              type="button"
              onClick={() => handlePdfExport(Number(reportingYear), Number(reportingMonth))}
              disabled={!dataLoaded || Boolean(pdfBusyKey)}
            >
              {pdfBusyKey === `${reportingYear}-${reportingMonth}`
                ? <RefreshCw className="is-spinning" size={16} />
                : <Download size={16} />}
              {pdfBusyKey === `${reportingYear}-${reportingMonth}` ? 'Preparing…' : 'Download PDF'}
            </button>
          </div>
        </article>
      </section>

      <section className="aopd-pict-panel aopd-pict-entry-panel" id="aopd-pict-entry" aria-labelledby="aopd-pict-entry-title">
        <div className="aopd-pict-section-heading">
          <Plus size={23} aria-hidden="true" />
          <h2 id="aopd-pict-entry-title">
            {editingRecord ? `Edit record #${numberFormat.format(editingRecord.recordNumber)}` : 'Register PICT Service'}
          </h2>
        </div>
        <div className="aopd-pict-entry-content">
          {canWrite ? (
            <form className="aopd-pict-entry-form" onSubmit={handleSave}>
              <fieldset disabled={saving}>
                <legend>Service Date (E.C.)</legend>
                <EthiopianDateFields value={serviceDate} onChange={handleDateChange} disabled={saving} />
              </fieldset>
              <div className="aopd-pict-form-footer">
                {editingRecord && (
                  <button className="aopd-pict-button is-secondary" type="button" onClick={resetEntryForm} disabled={saving}>
                    Cancel edit
                  </button>
                )}
                <button className="aopd-pict-button is-primary" type="submit" disabled={saving || !facilityId}>
                  {saving
                    ? <RefreshCw className="is-spinning" size={17} />
                    : editingRecord ? <Edit3 size={17} /> : <CheckCircle2 size={18} />}
                  {saving ? 'Saving…' : editingRecord ? 'Save Changes' : 'Save Record'}
                </button>
              </div>
            </form>
          ) : (
            <div className="aopd-pict-readonly-note">
              <ShieldCheck size={20} />
              <p>Your role is read-only for PICT entry. Contact a facility owner or admin if you need access.</p>
            </div>
          )}
        </div>
      </section>

      <section className="aopd-pict-panel aopd-pict-records-panel" aria-labelledby="aopd-pict-records-title">
        <div className="aopd-pict-section-heading aopd-pict-records-heading">
          <CalendarDays size={22} aria-hidden="true" />
          <div>
            <h2 id="aopd-pict-records-title">Saved Records</h2>
            <p>{monthName} {reportingYear} E.C. · {periodLabel}</p>
          </div>
          <button
            type="button"
            className="aopd-pict-icon-button"
            onClick={refreshData}
            disabled={isLoading}
            aria-label="Refresh PICT records"
            title="Refresh"
          >
            <RefreshCw className={isLoading ? 'is-spinning' : ''} size={17} />
          </button>
        </div>
        <div className="aopd-pict-table-wrap">
          <table className="aopd-pict-record-table">
            <thead>
              <tr><th>Record Number</th><th>Ethiopian Service Date</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan="3" className="aopd-pict-empty">Loading saved facility records…</td></tr>
              ) : records.length > 0 ? records.map((record) => (
                <tr key={record.id}>
                  <td className="aopd-pict-record-number">{numberFormat.format(record.recordNumber)}</td>
                  <td>{formatEthiopianDate(record.serviceDate)}</td>
                  <td>
                    <div className="aopd-pict-row-actions">
                      {canWrite && (
                        <button
                          type="button"
                          className="is-edit"
                          onClick={() => beginEdit(record)}
                          aria-label={`Edit record ${record.recordNumber}`}
                          title="Edit record"
                        >
                          <Edit3 size={15} /><span>Edit</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="is-danger"
                          onClick={() => setDeleteTarget(record)}
                          aria-label={`Delete record ${record.recordNumber}`}
                          title="Delete record"
                        >
                          <Trash2 size={15} /><span>Delete</span>
                        </button>
                      )}
                      {!canWrite && <span className="aopd-pict-no-actions">Read only</span>}
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="3" className="aopd-pict-empty">
                    No PICT services are recorded for this reporting period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="aopd-pict-footer">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>One record represents one PICT service.</span>
      </footer>

      {deleteTarget && (
        <div className="aopd-pict-modal-backdrop" role="presentation">
          <section className="aopd-pict-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="aopd-pict-delete-title">
            <div className="aopd-pict-delete-icon"><Trash2 size={22} /></div>
            <h2 id="aopd-pict-delete-title">Delete PICT service record?</h2>
            <p>
              Record #{numberFormat.format(deleteTarget.recordNumber)} dated {formatEthiopianDate(deleteTarget.serviceDate)}
              {' '}will be removed from {facilityName}. This action cannot be undone.
            </p>
            <div>
              <button type="button" className="aopd-pict-button is-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Keep record
              </button>
              <button type="button" className="aopd-pict-button is-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? <RefreshCw className="is-spinning" size={16} /> : <Trash2 size={16} />}
                {deleting ? 'Deleting…' : 'Delete record'}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
