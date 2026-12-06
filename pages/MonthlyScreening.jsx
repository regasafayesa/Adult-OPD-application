import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  currentEthiopianReportingPeriod,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  formatEthiopianDate,
  getEthiopianReportingPeriodBounds,
} from '../utils/ethiopianCalendar';
import {
  createEmptyScreeningEntries,
  getScreeningIndicatorTotals,
  getScreeningSummary,
  mapScreeningEntries,
  SCREENING_AGE_GROUPS,
  SCREENING_SECTIONS,
  SCREENING_SEXES,
  validateScreeningEntries,
} from '../utils/monthlyScreening.mjs';
import {
  getMonthlyScreeningReport,
  listMonthlyScreeningReports,
  saveMonthlyScreeningReport,
} from '../services/monthlyScreeningData';
import './MonthlyScreening.css';

const WRITABLE_ROLES = new Set(['owner', 'admin', 'data_entry']);
const numberFormat = new Intl.NumberFormat();

function Alert({ type = 'error', children }) {
  const Icon = type === 'success' ? CheckCircle2 : ShieldCheck;
  return (
    <div className={`aopd-screening-alert is-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

function entryKey(indicatorCode, sex, ageGroup) {
  return `${indicatorCode}:${sex}:${ageGroup}`;
}

function formatUpdatedAt(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function countValue(value) {
  const count = Number(value);
  return Number.isFinite(count) ? count : 0;
}

export default function MonthlyScreening() {
  const { facilityId, role } = useAdultOpd();
  const initialPeriod = useMemo(() => currentEthiopianReportingPeriod(), []);
  const [period, setPeriod] = useState(initialPeriod);
  const [historyYear, setHistoryYear] = useState('');
  const [historyMonth, setHistoryMonth] = useState('');
  const [history, setHistory] = useState([]);
  const [entries, setEntries] = useState(createEmptyScreeningEntries);
  const [savedEntries, setSavedEntries] = useState(createEmptyScreeningEntries);
  const [reportExists, setReportExists] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [dirtyRows, setDirtyRows] = useState(() => new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const loadGenerationRef = useRef(0);
  const savingRef = useRef(false);
  const bounds = useMemo(
    () => getEthiopianReportingPeriodBounds({ year: period.year, month: period.month }),
    [period.year, period.month],
  );
  const canWrite = Boolean(facilityId) && WRITABLE_ROLES.has(role);
  const monthName = ETHIOPIAN_REPORTING_MONTH_NAMES[Number(period.month) - 1] || '';
  const savedSummary = useMemo(() => getScreeningSummary(savedEntries), [savedEntries]);
  const periodYears = useMemo(() => [...new Set([
    ...Array.from({ length: 11 }, (_, index) => Number(initialPeriod.year) - 5 + index),
    Number(period.year),
    ...history.map((item) => item.ethiopianYear),
  ].filter((year) => Number.isInteger(year) && year >= 2))].sort((a, b) => b - a), [
    history,
    initialPeriod.year,
    period.year,
  ]);
  const historyYears = periodYears;

  const refreshData = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    if (!facilityId) {
      setLoadError('Select an authorized cloud facility to load monthly screening reports.');
      setDataLoaded(false);
      setEntries(createEmptyScreeningEntries());
      setSavedEntries(createEmptyScreeningEntries());
      setReportExists(false);
      setHistory([]);
      setIsLoading(false);
      return false;
    }

    setIsLoading(true);
    setDataLoaded(false);
    setLoadError('');
    setFormError('');
    setEntries(createEmptyScreeningEntries());
    setSavedEntries(createEmptyScreeningEntries());
    setReportExists(false);
    setHistory([]);

    try {
      const [report, reports] = await Promise.all([
        getMonthlyScreeningReport(facilityId, period.year, period.month),
        listMonthlyScreeningReports(
          facilityId,
          historyYear ? Number(historyYear) : null,
          historyMonth ? Number(historyMonth) : null,
        ),
      ]);
      if (generation !== loadGenerationRef.current) return false;

      const reportEntries = report?.entries || [];
      const savedKeys = new Set(reportEntries.map((entry) => (
        entryKey(entry.indicator_code, entry.sex, entry.age_group)
      )));
      const loadedEntries = mapScreeningEntries(reportEntries);
      const loadedKeys = new Set(loadedEntries.map((entry) => entry.key));
      if (report && (
        reportEntries.length !== loadedEntries.length
        || savedKeys.size !== loadedEntries.length
        || [...savedKeys].some((key) => !loadedKeys.has(key))
        || validateScreeningEntries(loadedEntries)
      )) {
        throw new Error('The saved screening report is incomplete or invalid. No values were changed.');
      }
      setEntries(loadedEntries);
      setSavedEntries(loadedEntries);
      setReportExists(Boolean(report));
      setHistory(reports);
      setDirtyRows(new Set());
      setIsDirty(false);
      setDataLoaded(true);
      return true;
    } catch (error) {
      if (generation !== loadGenerationRef.current) return false;
      setLoadError(error instanceof Error
        ? error.message
        : 'Monthly screening reports could not be loaded.');
      setDataLoaded(false);
      return false;
    } finally {
      if (generation === loadGenerationRef.current) setIsLoading(false);
    }
  }, [facilityId, historyMonth, historyYear, period.month, period.year]);

  useEffect(() => {
    refreshData();
    return () => {
      loadGenerationRef.current += 1;
    };
  }, [refreshData]);

  function confirmDiscardChanges() {
    return !isDirty || window.confirm(
      'There are unsaved screening changes. Discard them and continue?',
    );
  }

  function handlePeriodChange(part, value) {
    if (!confirmDiscardChanges()) return;
    setSuccess('');
    setFormError('');
    setPeriod((current) => ({ ...current, [part]: Number(value) }));
  }

  function handleHistoryFilterChange(part, value) {
    if (!confirmDiscardChanges()) return;
    if (part === 'year') setHistoryYear(value);
    else setHistoryMonth(value);
  }

  function handleEntryChange(key, value) {
    setEntries((current) => current.map((entry) => {
      if (entry.key !== key) return entry;
      return {
        ...entry,
        count: value === '' || !Number.isFinite(Number(value)) ? '' : Number(value),
      };
    }));
    setDirtyRows((current) => {
      const next = new Set(current);
      const entry = entries.find((item) => item.key === key);
      if (entry) next.add(`${entry.indicatorCode}:${entry.sex}`);
      return next;
    });
    setIsDirty(true);
    setSuccess('');
    setFormError('');
  }

  async function handleSave() {
    if (savingRef.current) return;
    if (!canWrite) {
      setFormError('Your facility role does not allow monthly screening data entry.');
      return;
    }
    if (!bounds) {
      setFormError('Select a valid Ethiopian reporting year and month.');
      return;
    }
    if (!dataLoaded) {
      setFormError('Wait for the selected reporting period to finish loading before saving.');
      return;
    }
    const validationError = validateScreeningEntries(entries);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setFormError('');
    setSuccess('');
    try {
      await saveMonthlyScreeningReport(facilityId, {
        year: Number(period.year),
        month: Number(period.month),
        dateStart: bounds.from,
        dateEnd: bounds.through,
      }, entries.map((entry) => ({ ...entry, count: Number(entry.count) })));
      setSuccess(`${monthName} ${period.year} E.C. screening report saved successfully.`);
      await refreshData();
    } catch (error) {
      setFormError(error instanceof Error
        ? error.message
        : 'The monthly screening report could not be saved.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleClear() {
    if (!canWrite || !isDirty) return;
    if (!window.confirm('Clear all unsaved entries for this reporting month? Saved reports will not be deleted.')) {
      return;
    }
    setEntries(createEmptyScreeningEntries());
    setDirtyRows(new Set());
    setIsDirty(true);
    setFormError('');
    setSuccess('');
  }

  function handleViewReport(report) {
    if (!confirmDiscardChanges()) return;
    setSuccess('');
    setFormError('');
    setPeriod({ year: report.ethiopianYear, month: report.ethiopianMonth });
  }

  const summaryCards = [
    { label: 'Total People Screened for HTN', value: savedSummary.htnScreened, tone: 'blue' },
    { label: 'Total People Screened for Diabetes', value: savedSummary.diabetesScreened, tone: 'cyan' },
    { label: 'Total Raised BP Cases', value: savedSummary.raisedBp, tone: 'orange' },
    { label: 'Total Raised Blood Sugar Cases', value: savedSummary.raisedBloodSugar, tone: 'purple' },
    { label: 'Total Referrals', value: savedSummary.referrals, tone: 'green' },
  ];

  return (
    <main className="aopd-page aopd-screening-page">
      <header className="aopd-screening-hero">
        <div className="aopd-screening-title">
          <span className="aopd-screening-hero-icon"><Activity size={34} aria-hidden="true" /></span>
          <div>
            <span className="aopd-screening-eyebrow">FACILITY MONTHLY REPORTING</span>
            <h1>Hypertension &amp; Diabetes Screening</h1>
            <p>Record screening tallies by age group and sex for the selected Ethiopian reporting month.</p>
          </div>
        </div>
        <div className="aopd-screening-period-card">
          <div className="aopd-screening-period-selectors">
            <label>
              <span>Ethiopian month</span>
              <select
                value={period.month}
                onChange={(event) => handlePeriodChange('month', event.target.value)}
                aria-label="Select Ethiopian reporting month"
                disabled={saving}
              >
                {ETHIOPIAN_REPORTING_MONTH_NAMES.map((month, index) => (
                  <option value={index + 1} key={month}>{month}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Ethiopian year</span>
              <select
                value={period.year}
                onChange={(event) => handlePeriodChange('year', event.target.value)}
                aria-label="Select Ethiopian reporting year"
                disabled={saving}
              >
                {periodYears.map((year) => <option value={year} key={year}>{year} E.C.</option>)}
              </select>
            </label>
          </div>
          <div className="aopd-screening-date-range">
            <CalendarRange size={19} aria-hidden="true" />
            <div>
              <span>Date Start</span>
              <strong>{bounds ? formatEthiopianDate(bounds.from) : '—'}</strong>
            </div>
            <span className="aopd-screening-date-divider" aria-hidden="true" />
            <div>
              <span>Date End</span>
              <strong>{bounds ? formatEthiopianDate(bounds.through) : '—'}</strong>
            </div>
          </div>
          <small className="aopd-screening-period-note">Reporting period follows the application&apos;s 21st–20th convention.</small>
        </div>
      </header>

      {loadError && <Alert>{loadError}</Alert>}
      {formError && <Alert>{formError}</Alert>}
      {success && <Alert type="success">{success}</Alert>}

      <section className="aopd-screening-summary-grid" aria-label="Saved monthly screening summary">
        {summaryCards.map((card) => (
          <article className={`aopd-screening-summary-card tone-${card.tone}`} key={card.label}>
            <span className="aopd-screening-summary-icon">
              {card.tone === 'blue' || card.tone === 'cyan'
                ? <Activity size={20} aria-hidden="true" />
                : card.tone === 'green'
                  ? <CheckCircle2 size={20} aria-hidden="true" />
                  : <ClipboardList size={20} aria-hidden="true" />}
            </span>
            <div>
              <span>{card.label}</span>
              <strong>{dataLoaded ? numberFormat.format(card.value) : '—'}</strong>
              <small>{monthName} {period.year} E.C. · saved values</small>
            </div>
          </article>
        ))}
      </section>

      <section className="aopd-screening-panel" aria-labelledby="aopd-screening-entry-title">
        <div className="aopd-screening-panel-heading">
          <div className="aopd-screening-heading-icon"><CalendarDays size={21} aria-hidden="true" /></div>
          <div>
            <h2 id="aopd-screening-entry-title">Monthly Screening Entries</h2>
            <p>{monthName} {period.year} E.C. · {isDirty ? 'Unsaved changes' : reportExists ? 'Saved report' : 'New report'}</p>
          </div>
          <div className="aopd-screening-entry-actions">
            <button
              type="button"
              className="aopd-screening-button is-secondary"
              onClick={handleClear}
              disabled={!canWrite || !isDirty || saving || isLoading}
            >
              <Trash2 size={16} aria-hidden="true" />
              Clear Unsaved Entries
            </button>
            {canWrite && (
              <button
                type="button"
                className="aopd-screening-button is-primary"
                onClick={handleSave}
                disabled={saving || isLoading || !dataLoaded || !isDirty}
              >
                {saving
                  ? <RefreshCw className="is-spinning" size={17} aria-hidden="true" />
                  : <Save size={17} aria-hidden="true" />}
                {saving ? 'Saving…' : reportExists ? 'Update Monthly Report' : 'Save Monthly Report'}
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="aopd-screening-loading" role="status">
            <RefreshCw className="is-spinning" size={19} aria-hidden="true" />
            Loading saved screening report…
          </div>
        ) : !facilityId ? (
          <div className="aopd-screening-readonly-note" role="status">
            <ShieldCheck size={19} aria-hidden="true" />
            Connect to an authorized facility workspace to access monthly screening reports.
          </div>
        ) : (
          <>
            <div className="aopd-screening-table-scroll">
              <table className="aopd-screening-table">
                <thead>
                  <tr>
                    <th scope="col" className="aopd-screening-indicator-heading">Screening indicator</th>
                    <th scope="col" className="aopd-screening-sex-heading">Sex</th>
                    {SCREENING_AGE_GROUPS.map((ageGroup) => (
                      <th key={ageGroup.code} scope="col" className="aopd-screening-age-heading">
                        <span>{ageGroup.label}</span>
                        <small>Count</small>
                      </th>
                    ))}
                    <th scope="col" className="aopd-screening-total-heading">Total Count</th>
                  </tr>
                </thead>
                {SCREENING_SECTIONS.map((section) => (
                  <tbody key={section.code}>
                    <tr className="aopd-screening-section-row">
                      <th colSpan="7" scope="colgroup">{section.label}</th>
                    </tr>
                    {section.indicators.map((indicator) => {
                      const indicatorTotals = getScreeningIndicatorTotals(entries, indicator.code);
                      return SCREENING_SEXES.map((sex, sexIndex) => {
                        const rowEdited = dirtyRows.has(`${indicator.code}:${sex.code}`);
                        const rowEntries = SCREENING_AGE_GROUPS.map((ageGroup) => (
                          entries.find((entry) => entry.key === entryKey(
                            indicator.code,
                            sex.code,
                            ageGroup.code,
                          ))
                        ));
                        const rowTotal = rowEntries.reduce(
                          (total, entry) => total + countValue(entry?.count),
                          0,
                        );
                        return (
                          <tr
                            key={`${indicator.code}:${sex.code}`}
                            className={`${sex.code === 'female' ? 'is-alternate' : ''}${rowEdited ? ' is-edited' : ''}`}
                          >
                            {sexIndex === 0 && (
                              <th className="aopd-screening-indicator-cell" scope="rowgroup" rowSpan="2">
                                <span>{indicator.label}</span>
                                <small>
                                  Male {numberFormat.format(indicatorTotals.male)}
                                  <span aria-hidden="true"> · </span>
                                  Female {numberFormat.format(indicatorTotals.female)}
                                  <span aria-hidden="true"> · </span>
                                  Total {numberFormat.format(indicatorTotals.total)}
                                </small>
                              </th>
                            )}
                            <th className={`aopd-screening-sex-cell sex-${sex.code}`} scope="row">{sex.label}</th>
                            {rowEntries.map((entry, ageIndex) => {
                              const ageLabel = SCREENING_AGE_GROUPS[ageIndex].label;
                              const invalidCount = !Number.isSafeInteger(entry.count) || entry.count < 0;
                              return (
                                <td key={entry.key} className={invalidCount ? 'has-count-error' : ''}>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min="0"
                                    step="1"
                                    value={entry.count}
                                    onChange={(event) => handleEntryChange(entry.key, event.target.value)}
                                    aria-label={`${indicator.label}, ${sex.label}, age ${ageLabel}, count`}
                                    aria-invalid={invalidCount}
                                    disabled={!canWrite || saving || !dataLoaded}
                                  />
                                </td>
                              );
                            })}
                            <td className="aopd-screening-row-total">{numberFormat.format(rowTotal)}</td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                ))}
              </table>
            </div>
            <div className="aopd-screening-entry-footer">
              <div className="aopd-screening-notes">
                <p><strong>HTN target population:</strong> age 30 and above.</p>
                <p><strong>Diabetes target population:</strong> age 40 and above.</p>
                <p>Report the 18–29 age group through HMIS as indicated on the official sheet.</p>
              </div>
              <div className="aopd-screening-count-help">
                Enter a non-negative whole-number count for each age group and sex.
              </div>
              {!canWrite && (
                <div className="aopd-screening-readonly-note" role="status">
                  <ShieldCheck size={18} aria-hidden="true" />
                  Your role is read-only for monthly screening reports.
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <section className="aopd-screening-panel aopd-screening-history" aria-labelledby="aopd-screening-history-title">
        <div className="aopd-screening-panel-heading">
          <div className="aopd-screening-heading-icon"><ClipboardList size={21} aria-hidden="true" /></div>
          <div>
            <h2 id="aopd-screening-history-title">Previous Monthly Reports</h2>
            <p>Review saved screening reports for this facility.</p>
          </div>
          <div className="aopd-screening-history-filters">
            <label>
              <span>Filter by year</span>
              <select value={historyYear} onChange={(event) => handleHistoryFilterChange('year', event.target.value)}>
                <option value="">All years</option>
                {historyYears.map((year) => <option key={year} value={year}>{year} E.C.</option>)}
              </select>
            </label>
            <label>
              <span>Filter by month</span>
              <select value={historyMonth} onChange={(event) => handleHistoryFilterChange('month', event.target.value)}>
                <option value="">All months</option>
                {ETHIOPIAN_REPORTING_MONTH_NAMES.map((month, index) => (
                  <option key={month} value={index + 1}>{month}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
        <div className="aopd-screening-history-scroll">
          <table className="aopd-screening-history-table">
            <thead>
              <tr>
                <th scope="col">Ethiopian Year</th>
                <th scope="col">Ethiopian Month</th>
                <th scope="col">HTN Screened</th>
                <th scope="col">Diabetes Screened</th>
                <th scope="col">Raised BP</th>
                <th scope="col">Raised Blood Sugar</th>
                <th scope="col">Total Referrals</th>
                <th scope="col">Last Updated</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {history.length ? history.map((report) => (
                <tr key={report.reportId}>
                  <td>{report.ethiopianYear} E.C.</td>
                  <td>{ETHIOPIAN_REPORTING_MONTH_NAMES[report.ethiopianMonth - 1]}</td>
                  <td>{numberFormat.format(report.htnScreened)}</td>
                  <td>{numberFormat.format(report.diabetesScreened)}</td>
                  <td>{numberFormat.format(report.raisedBp)}</td>
                  <td>{numberFormat.format(report.raisedBloodSugar)}</td>
                  <td>{numberFormat.format(report.totalReferrals)}</td>
                  <td>{formatUpdatedAt(report.lastUpdated)}</td>
                  <td>
                    <button
                      type="button"
                      className="aopd-screening-history-action"
                      onClick={() => handleViewReport(report)}
                      disabled={saving}
                    >
                      <CalendarDays size={15} aria-hidden="true" />
                      {canWrite ? 'View / Edit' : 'View'}
                    </button>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="9" className="aopd-screening-empty">
                    {isLoading ? 'Loading saved reports…' : 'No saved monthly reports match these filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="aopd-screening-history-footnote">
          <CalendarDays size={15} aria-hidden="true" />
          <span>Dates for the selected period: {bounds ? `${formatEthiopianDate(bounds.from)} – ${formatEthiopianDate(bounds.through)}` : '—'}</span>
        </div>
      </section>

      <footer className="aopd-screening-footer">
        <ShieldCheck size={16} aria-hidden="true" />
        <span>Reports are saved to the active facility and are only available to its authorized members.</span>
      </footer>
    </main>
  );
}
