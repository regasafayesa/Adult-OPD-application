import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DiagnosisAutocomplete from '../components/common/DiagnosisAutocomplete';
import { ADULT_AGE_GROUPS, OPD_CATEGORY, SEX } from '../constants';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  daysInEthiopianMonth,
  currentEthiopianPeriod,
  currentEthiopianReportingPeriod,
  currentEthiopianDate,
  ETHIOPIAN_MONTH_NAMES,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  ethiopianMonthName,
  formatEthiopianDate,
  getEthiopianDateParts,
  getEthiopianEncounterDateBounds,
  ethiopianDateToGregorianISO,
  MIN_ETHIOPIAN_REPORTING_YEAR,
  matchesEthiopianEncounterDate,
} from '../utils/ethiopianCalendar';
import {
  loadFacilityEncounterDateCorrectionHistory,
  searchFacilityEncounters,
} from '../services/supabaseData';
import { MONTHLY_DIAGNOSIS_AGE_GROUPS } from '../services/monthlyDiagnosisCounts.mjs';
import {
  buildDailyDiagnosisReport,
  buildEthiopianDailyDiagnosisReport,
} from '../services/dailyDiagnosisReport.mjs';
import { createDailyDiagnosisReportPdf } from '../services/dailyDiagnosisReportPdf.mjs';
import { PDF_DEPARTMENTS, departmentLabel } from '../services/departments.mjs';
import PatientEntry from './PatientEntry';
import './PatientRecords.css';

function SearchableDiagnosisSelect({ diagnoses, value, onChange, label }) {
  const [query, setQuery] = useState(value);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  function clearSelection() {
    setQuery('');
    onChange('');
  }

  return (
    <div className="aopd-records-diagnosis-select">
      <DiagnosisAutocomplete
        diagnoses={diagnoses}
        value={query}
        onChange={setQuery}
        onSelect={(item) => onChange(item.name)}
        includeInactive
        placeholder="Search diagnosis name or official code"
      />
      <button type="button" className="aopd-records-diagnosis-all" onClick={clearSelection}>
        {label || 'All Diagnoses'}
      </button>
    </div>
  );
}

function emptyRecordFilters() {
  return {
    query: '',
    date: { year: '', month: '', day: '' },
    sex: '',
    ageGroup: '',
    diagnosis: '',
    opdCategory: '',
    status: '',
  };
}

function getRecordDiagnosis(record, diagnoses) {
  return diagnoses.find((item) => item.id === record.diagnosisId)
    || diagnoses.find((item) =>
      item.name.toLocaleLowerCase() === String(record.diagnosis || '').toLocaleLowerCase()
    );
}

function matchesRecordQuery(record, query, diagnoses) {
  const search = String(query || '').trim().toLocaleLowerCase();
  if (!search) return true;
  const diagnosis = getRecordDiagnosis(record, diagnoses);
  const hay = `${record.diagnosis} ${record.diagnosisCode || diagnosis?.code || ''} ${record.age} ${record.sex} ${record.ageGroup} ${record.opdCategory}`.toLocaleLowerCase();
  return hay.includes(search);
}

function EthiopianDateFilter({ label, value, onChange, disabled = false }) {
  const year = Number(value.year);
  const daysInMonth = daysInEthiopianMonth(year, value.month);

  function updatePart(part, nextValue) {
    const updated = { ...value, [part]: nextValue };
    if (part !== 'day' && updated.day
        && Number(updated.day) > daysInEthiopianMonth(Number(updated.year), updated.month)) {
      updated.day = '';
    }
    onChange(updated);
  }

  return (
    <div className="aopd-records-ethiopian-date">
      <span>{label}</span>
      <div className="aopd-records-ethiopian-date-fields">
        <input
          type="number"
          min="1"
          max="9999"
          step="1"
          placeholder="Year"
          aria-label={`${label} year (Ethiopian)`}
          value={value.year}
          disabled={disabled}
          onChange={(event) => updatePart('year', event.target.value)}
        />
        <select
          aria-label={`${label} month (Ethiopian)`}
          value={value.month}
          disabled={disabled}
          onChange={(event) => updatePart('month', event.target.value)}
        >
          <option value="">Month</option>
          {ETHIOPIAN_MONTH_NAMES.map((name, index) => (
            <option key={name} value={index + 1}>{name}</option>
          ))}
        </select>
        <select
          aria-label={`${label} day (Ethiopian)`}
          value={value.day}
          disabled={disabled}
          onChange={(event) => updatePart('day', event.target.value)}
        >
          <option value="">Day</option>
          {Array.from({ length: daysInMonth }, (_, index) => (
            <option key={index + 1} value={index + 1}>{index + 1}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default function PatientRecords() {
  const navigate = useNavigate();
  const {
    records,
    diagnoses,
    syncStatus,
    monthlyDiagnosisCounts,
    monthlyDiagnosisCountsStatus,
    monthlyDiagnosisCountsError,
    isOnline,
    deleteRecord,
    clearMonthlyDiagnosisCounts,
    facilityId,
    isCloud,
    canManageFacility,
    canWriteEncounters,
    canWriteMonthlyDiagnosisCounts,
    deleteRecords,
    correctRecordDates,
    settings,
  } = useAdultOpd();
  const initialPeriod = currentEthiopianPeriod();
  const initialReportingPeriod = currentEthiopianReportingPeriod();
  const [activeRecordsTab, setActiveRecordsTab] = useState('encounters');
  const [aggregateMonth, setAggregateMonth] = useState(initialPeriod.month);
  const [aggregateYear, setAggregateYear] = useState(initialPeriod.year);
  const [aggregateYearError, setAggregateYearError] = useState('');
  const [clearingAggregates, setClearingAggregates] = useState(false);
  const [aggregateMessage, setAggregateMessage] = useState('');
  const [aggregateMessageIsError, setAggregateMessageIsError] = useState(false);
  const [filters, setFilters] = useState(emptyRecordFilters);
  const [dateFilterDraft, setDateFilterDraft] = useState({ year: '', month: '', day: '' });
  const [exportPanelOpen, setExportPanelOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [cloudFiltered, setCloudFiltered] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [actionMessageIsError, setActionMessageIsError] = useState(false);
  const [selectedRecordIds, setSelectedRecordIds] = useState([]);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionDate, setCorrectionDate] = useState(() => currentEthiopianDate() || { year: '', month: '', day: '' });
  const [correctingSelected, setCorrectingSelected] = useState(false);
  const [correctionHistoryOpen, setCorrectionHistoryOpen] = useState(false);
  const [correctionHistoryLoading, setCorrectionHistoryLoading] = useState(false);
  const [correctionHistoryError, setCorrectionHistoryError] = useState('');
  const [correctionHistory, setCorrectionHistory] = useState([]);
  const [recordsPage, setRecordsPage] = useState(1);
  const [reportYear, setReportYear] = useState(initialReportingPeriod.year || '');
  const [reportYearError, setReportYearError] = useState('');
  const [reportMonth, setReportMonth] = useState(initialReportingPeriod.month || 1);
  const [reportDepartment, setReportDepartment] = useState('');
  const [dailyReportDate, setDailyReportDate] = useState(() => {
    const date = currentEthiopianDate();
    return {
      year: date?.year || '',
      month: date?.month || '',
      day: date?.day || '',
    };
  });
  const [dailyReportDepartment, setDailyReportDepartment] = useState('');
  const [dailyReportMessage, setDailyReportMessage] = useState('');
  const [dailyReportMessageIsError, setDailyReportMessageIsError] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportMessage, setReportMessage] = useState('');
  const [reportMessageIsError, setReportMessageIsError] = useState(false);

  useEffect(() => {
    setSelectedRecordIds([]);
    setRecordsPage(1);
  }, [filters]);

  const localFiltered = useMemo(() => {
    return records.filter((record) => {
      if (!matchesRecordQuery(record, filters.query, diagnoses)) return false;
      if (!matchesEthiopianEncounterDate(record.date, filters)) return false;
      if (filters.sex && record.sex !== filters.sex) return false;
      if (filters.ageGroup && record.ageGroup !== filters.ageGroup) return false;
      if (filters.diagnosis && record.diagnosis !== filters.diagnosis) return false;
      if (filters.opdCategory && record.opdCategory !== filters.opdCategory) return false;
      if (filters.status === 'adult' && !record.includedInAdultReport) return false;
      if (filters.status === 'outside' && record.includedInAdultReport) return false;
      return true;
    });
  }, [records, diagnoses, filters]);

  useEffect(() => {
    if (!facilityId) return undefined;
    let active = true;
    setSearchLoading(true);
    setSearchError('');
    const dateBounds = getEthiopianEncounterDateBounds(filters);
    const searchQuery = String(filters.query || '').trim().toLocaleLowerCase();
    const isDiagnosisCodeSearch = searchQuery.length > 0
      && !searchQuery.includes(' ')
      && diagnoses.some((item) => String(item.code || '').toLocaleLowerCase().includes(searchQuery));
    searchFacilityEncounters(facilityId, {
      ...filters,
      query: isDiagnosisCodeSearch ? '' : filters.query,
      date: '',
      month: '',
      year: '',
      encounterDateFrom: dateBounds.from,
      encounterDateBefore: dateBounds.before,
    })
      .then((results) => {
        if (active) {
          setCloudFiltered(results.filter((record) => {
            if (!matchesEthiopianEncounterDate(record.date, filters)) return false;
            return matchesRecordQuery(record, searchQuery, diagnoses);
          }));
        }
      })
      .catch((error) => {
        if (!active) return;
        setCloudFiltered([]);
        setSearchError(error.message || 'Could not search facility records in the cloud.');
      })
      .finally(() => {
        if (active) setSearchLoading(false);
      });
    return () => {
      active = false;
    };
  }, [facilityId, filters, diagnoses, records]);

  const filtered = useMemo(() => {
    const source = facilityId ? cloudFiltered : localFiltered;
    return [...source].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [cloudFiltered, facilityId, localFiltered]);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleRecords = filtered.slice((recordsPage - 1) * pageSize, recordsPage * pageSize);
  useEffect(() => {
    setRecordsPage((page) => Math.min(page, totalPages));
  }, [totalPages]);
  const recordsSummary = useMemo(() => ({
    female: filtered.filter((record) => record.sex === SEX.FEMALE).length,
    male: filtered.filter((record) => record.sex === SEX.MALE).length,
    diagnoses: new Set(filtered.map((record) => record.diagnosisId || record.diagnosis).filter(Boolean)).size,
  }), [filtered]);
  const yearOptions = useMemo(() => {
    const years = records
      .map((record) => getEthiopianDateParts(record.date)?.year)
      .filter((year) => Number.isInteger(year));
    years.push(Number(initialPeriod.year));
    if (filters.date.year) years.push(Number(filters.date.year));
    if (dateFilterDraft.year) years.push(Number(dateFilterDraft.year));
    return [...new Set(years)].sort((left, right) => right - left);
  }, [dateFilterDraft.year, filters.date.year, initialPeriod.year, records]);
  const headingYear = filters.date.year || initialReportingPeriod.year || initialPeriod.year;
  const headingMonth = filters.date.month || initialReportingPeriod.month || initialPeriod.month;
  const daysInFilterMonth = dateFilterDraft.month
    ? daysInEthiopianMonth(Number(dateFilterDraft.year) || Number(initialPeriod.year), dateFilterDraft.month)
    : 30;
  const dateFilterChanged = ['year', 'month', 'day'].some((part) =>
    String(dateFilterDraft[part] || '') !== String(filters.date[part] || '')
  );
  const facilityName = settings?.health_center_name || 'Health Center';
  const selectedCount = filtered.filter((record) => selectedRecordIds.includes(record.id)).length;
  const selectedRecordsForCorrection = filtered.filter((record) => selectedRecordIds.includes(record.id));
  const selectedOriginalDates = [...new Set(selectedRecordsForCorrection.map((record) => record.date))];
  const allFilteredSelected = filtered.length > 0 && selectedCount === filtered.length;
  const activeFilterCount = [
    filters.query,
    filters.sex,
    filters.ageGroup,
    filters.diagnosis,
    filters.opdCategory,
    filters.status,
    filters.date.year || filters.date.month || filters.date.day,
  ].filter(Boolean).length;
  const savedAggregateRows = useMemo(() => monthlyDiagnosisCounts
    .filter((item) =>
      item.reportingCalendar !== 'gregorian'
      && Number(item.reportingYear) === Number(aggregateYear)
      && Number(item.reportingMonth) === Number(aggregateMonth)
    )
    .flatMap((item) => MONTHLY_DIAGNOSIS_AGE_GROUPS.flatMap((group) => [
      { ...item, ...group, sex: SEX.FEMALE, field: group.femaleField },
      { ...item, ...group, sex: SEX.MALE, field: group.maleField },
    ]).filter(({ field }) => Number(item[field]) > 0)), [
    aggregateMonth,
    aggregateYear,
    monthlyDiagnosisCounts,
  ]);
  const savedAggregateSummaryCount = monthlyDiagnosisCounts.filter((item) =>
    item.reportingCalendar !== 'gregorian'
    && Number(item.reportingYear) === Number(aggregateYear)
    && Number(item.reportingMonth) === Number(aggregateMonth)
  ).length;
  function updateFilter(field, value) {
    setFilters((prev) => ({ ...prev, [field]: value }));
  }

  function clearFilters() {
    setFilters(emptyRecordFilters());
    setDateFilterDraft({ year: '', month: '', day: '' });
  }

  function updateDateFilterPart(part, value) {
    setDateFilterDraft((previous) => {
      const next = { ...previous, [part]: value };
      if (part !== 'day' && next.day
          && Number(next.day) > daysInEthiopianMonth(Number(next.year), next.month)) {
        next.day = '';
      }
      return next;
    });
  }

  function applyDateFilter() {
    setFilters((previous) => ({ ...previous, date: dateFilterDraft }));
  }

  function clearDateFilter() {
    const emptyDate = { year: '', month: '', day: '' };
    setDateFilterDraft(emptyDate);
    setFilters((previous) => ({ ...previous, date: emptyDate }));
  }

  async function handleGenerateDiagnosisReport() {
    if (!reportDepartment) {
      setReportMessage('Select a department before generating the monthly PDF.');
      setReportMessageIsError(true);
      return;
    }
    if (!isCloud || syncStatus !== 'ready') {
      setReportMessage('Connect to an authorized facility and wait for its records to finish loading before generating an official report.');
      setReportMessageIsError(true);
      return;
    }

    setReportLoading(true);
    setReportMessage('');
    try {
      const report = buildDailyDiagnosisReport(
        records,
        diagnoses,
        reportYear,
        reportMonth,
        reportDepartment
      );
      const pdf = await createDailyDiagnosisReportPdf(report);
      pdf.save(`Monthly-Diagnosis-${report.department}-${report.monthName}-${report.year}.pdf`);
      setReportMessage(`Monthly diagnosis PDF downloaded for ${departmentLabel(report.department)}, ${report.monthName} ${report.year} E.C.`);
      setReportMessageIsError(false);
    } catch (error) {
      setReportMessage(error.message || 'Could not generate the monthly diagnosis PDF report.');
      setReportMessageIsError(true);
    } finally {
      setReportLoading(false);
    }
  }

  async function handleGenerateDailyRecordsReport() {
    if (!dailyReportDepartment) {
      setDailyReportMessage('Select a department before generating the daily PDF.');
      setDailyReportMessageIsError(true);
      return;
    }
    if (!dailyReportDate.year || !dailyReportDate.month || !dailyReportDate.day) {
      setDailyReportMessage('Select a complete Ethiopian date before generating the daily PDF.');
      setDailyReportMessageIsError(true);
      return;
    }
    if (!isCloud || syncStatus !== 'ready') {
      setDailyReportMessage('Connect to an authorized facility and wait for its records to finish loading before generating an official report.');
      setDailyReportMessageIsError(true);
      return;
    }

    setReportLoading(true);
    setDailyReportMessage('');
    try {
      const report = buildEthiopianDailyDiagnosisReport(
        records,
        diagnoses,
        dailyReportDate,
        dailyReportDepartment
      );
      const pdf = await createDailyDiagnosisReportPdf(report);
      pdf.save(`Daily-Patient-Records-${report.department}-${dailyReportDate.year}-${dailyReportDate.month}-${dailyReportDate.day}.pdf`);
      setDailyReportMessage(`Daily patient records PDF downloaded for ${departmentLabel(report.department)} on ${report.dailyDateLabel} E.C.`);
      setDailyReportMessageIsError(false);
    } catch (error) {
      setDailyReportMessage(error.message || 'Could not generate the daily patient records PDF.');
      setDailyReportMessageIsError(true);
    } finally {
      setReportLoading(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this encounter? Reports will update immediately.')) return;
    const password = isCloud
      ? window.prompt('Enter the facility encounter delete password.')
      : undefined;
    if (password === null) return;
    if (isCloud && !password) {
      setActionMessage('Enter the facility encounter delete password to continue.');
      setActionMessageIsError(true);
      return;
    }
    setActionMessage('');
    const result = await deleteRecord(id, password);
    setActionMessageIsError(!result.ok);
    setActionMessage(result.ok
      ? result.refreshError
        ? 'Encounter deleted from the cloud, but the latest facility records could not be reloaded.'
        : 'Encounter deleted from the facility database.'
      : result.error);
    if (result.ok) {
      setSelectedRecordIds((previous) => previous.filter((selectedId) => selectedId !== id));
    }
  }

  async function handleDeleteSelected() {
    const selectedRecords = filtered.filter((record) => selectedRecordIds.includes(record.id));
    if (selectedRecords.length === 0) return;
    if (!window.confirm(
      `Permanently delete ${selectedRecords.length} selected patient encounter${selectedRecords.length === 1 ? '' : 's'}? This cannot be undone.`
    )) return;
    const password = isCloud
      ? window.prompt('Enter the facility encounter delete password.')
      : undefined;
    if (password === null) return;
    if (isCloud && !password) {
      setActionMessage('Enter the facility encounter delete password to continue.');
      setActionMessageIsError(true);
      return;
    }

    setDeletingSelected(true);
    setActionMessage('');
    try {
      const result = await deleteRecords(selectedRecords.map((record) => record.id), password);
      const deletedIds = result.deletedIds || [];
      if (deletedIds.length) {
        setSelectedRecordIds((previous) => previous.filter((id) => !deletedIds.includes(id)));
      }
      setActionMessageIsError(!result.ok);
      setActionMessage(result.ok
        ? result.refreshError
          ? `${deletedIds.length} encounters were deleted, but the latest facility records could not be reloaded.`
          : `${deletedIds.length} selected encounters were deleted.`
        : result.error);
      if (result.ok) setSelectedRecordIds([]);
    } catch (error) {
      setActionMessageIsError(true);
      setActionMessage(error.message || 'Could not delete the selected encounters.');
    } finally {
      setDeletingSelected(false);
    }
  }

  async function handleCorrectSelectedDates() {
    const selected = filtered.filter((record) => selectedRecordIds.includes(record.id));
    const correctedDate = ethiopianDateToGregorianISO(correctionDate);
    if (!selected.length || !correctedDate) {
      setActionMessage('Select at least one encounter and a complete Ethiopian date.');
      setActionMessageIsError(true);
      return;
    }

    setCorrectingSelected(true);
    setActionMessage('');
    try {
      const result = await correctRecordDates(selected.map((record) => record.id), correctedDate);
      if (!result.ok) {
        setActionMessage(result.error);
        setActionMessageIsError(true);
        return;
      }
      setSelectedRecordIds([]);
      setCorrectionModalOpen(false);
      setActionMessage(result.refreshError
        ? `${result.updatedCount} encounter dates were corrected, but facility records could not be refreshed.`
        : `${result.updatedCount} encounter date${result.updatedCount === 1 ? '' : 's'} corrected to ${formatEthiopianDate(correctedDate)}.`);
      setActionMessageIsError(Boolean(result.refreshError));
    } catch (error) {
      setActionMessage(error.message || 'Could not correct the selected encounter dates.');
      setActionMessageIsError(true);
    } finally {
      setCorrectingSelected(false);
    }
  }

  async function handleOpenCorrectionHistory() {
    setCorrectionHistoryOpen(true);
    setCorrectionHistoryLoading(true);
    setCorrectionHistoryError('');
    try {
      const history = await loadFacilityEncounterDateCorrectionHistory(facilityId);
      setCorrectionHistory(history);
    } catch (error) {
      setCorrectionHistoryError(error.message || 'Could not load encounter date correction history.');
    } finally {
      setCorrectionHistoryLoading(false);
    }
  }

  async function handleClearAggregateSummaries() {
    const periodLabel = `${ethiopianMonthName(aggregateMonth)} ${aggregateYear} E.C.`;
    if (!window.confirm(
      `Permanently delete all saved registration-book summaries for ${periodLabel}? Individual patient encounters will not be changed.`
    )) return;
    setClearingAggregates(true);
    setAggregateMessage('');
    const result = await clearMonthlyDiagnosisCounts(aggregateYear, aggregateMonth);
    setClearingAggregates(false);
    setAggregateMessageIsError(!result.ok);
    setAggregateMessage(result.ok
      ? `Saved aggregate summaries for ${periodLabel} were cleared. Individual encounters were not changed.`
      : result.error);
  }

  function editAggregateCount(item, ageGroupKey, sex) {
    navigate('/adult-opd/entry', {
      state: { entryMode: 'aggregate', aggregateEdit: { item, ageGroupKey, sex } },
    });
  }

  if (editing) {
    return <PatientEntry editingRecord={editing} onDone={() => setEditing(null)} />;
  }

  return (
    <div className="aopd-page aopd-records-page">
      <header className="aopd-records-intro">
        <div className="aopd-records-intro-copy">
          <span className="aopd-records-title-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <circle cx="12" cy="10" r="5" />
              <path d="M2.5 26v-2.2a8 8 0 0 1 8-8h3a8 8 0 0 1 8 8V26z" />
              <path d="M21 5.2a5 5 0 0 1 0 9.6M24 16a8 8 0 0 1 5.5 7.6V26h-4" />
            </svg>
          </span>
          <div>
            <h2>Patient Records</h2>
            <p className="aopd-lede">View, search, and manage recorded OPD encounters.</p>
          </div>
        </div>
        <div className="aopd-records-period-meta">
          <div>
            <span className="aopd-records-meta-icon" aria-hidden="true">▦</span>
            <span>Ethiopian Year<strong>{headingYear}</strong></span>
          </div>
          <div>
            <span className="aopd-records-meta-icon" aria-hidden="true">▦</span>
            <span>Reporting Month<strong>{ethiopianMonthName(headingMonth) || 'Not entered'}</strong></span>
          </div>
          <div>
            <span className="aopd-records-meta-icon" aria-hidden="true">▤</span>
            <span>Total Records<strong>{filtered.length}</strong></span>
          </div>
        </div>
      </header>

      <nav className="aopd-records-tabs" role="tablist" aria-label="Record type">
        <button
          type="button"
          role="tab"
          className={activeRecordsTab === 'encounters' ? 'is-active' : ''}
          id="aopd-records-encounters-tab"
          aria-controls="aopd-records-encounters-panel"
          aria-selected={activeRecordsTab === 'encounters'}
          onClick={() => setActiveRecordsTab('encounters')}
        >
          Patient encounters
        </button>
        <button
          type="button"
          role="tab"
          className={activeRecordsTab === 'aggregates' ? 'is-active' : ''}
          id="aopd-records-aggregates-tab"
          aria-controls="aopd-records-aggregates-panel"
          aria-selected={activeRecordsTab === 'aggregates'}
          onClick={() => setActiveRecordsTab('aggregates')}
        >
          Saved aggregate summaries
        </button>
      </nav>

      <section
        className="aopd-records-summary"
        aria-label="Filtered patient record totals"
        hidden={activeRecordsTab !== 'encounters'}
      >
        <article className="aopd-records-summary-card is-total">
          <span className="aopd-records-summary-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none"><circle cx="12" cy="10" r="5" /><path d="M2 27v-3a8 8 0 0 1 8-8h4a8 8 0 0 1 8 8v3z" /><path d="M22 11a4.5 4.5 0 1 0-1.6-8.7M24 16a7 7 0 0 1 5 6.7V27h-4" /></svg>
          </span>
          <span>Total Patient Records<strong>{filtered.length}</strong></span>
        </article>
        <article className="aopd-records-summary-card is-female">
          <span className="aopd-records-summary-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none"><circle cx="16" cy="11" r="7" /><path d="M16 18v12m-5-5h10" /></svg>
          </span>
          <span>Female<strong>{recordsSummary.female}</strong></span>
        </article>
        <article className="aopd-records-summary-card is-male">
          <span className="aopd-records-summary-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none"><circle cx="13" cy="19" r="8" /><path d="m19 13 9-9m-7 0h7v7" /></svg>
          </span>
          <span>Male<strong>{recordsSummary.male}</strong></span>
        </article>
        <article className="aopd-records-summary-card is-diagnosis">
          <span className="aopd-records-summary-icon" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none"><path d="M9 5v8a7 7 0 0 0 14 0V5M7 5h4m10 0h4m-9 15v2a6 6 0 0 0 12 0v-2" /><circle cx="28" cy="19" r="2" /></svg>
          </span>
          <span>Total Diagnoses<strong>{recordsSummary.diagnoses}</strong></span>
        </article>
      </section>

      <section
        className="aopd-records-encounters"
        id="aopd-records-encounters-panel"
        role="tabpanel"
        aria-labelledby="aopd-records-encounters-tab"
        hidden={activeRecordsTab !== 'encounters'}
      >
        <section className="aopd-records-filter-panel" aria-labelledby="aopd-records-filter-heading">
          <h3 id="aopd-records-filter-heading">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m15.5 15.5 5 5M8 10.5h5m-2.5-2.5v5" />
            </svg>
            Search &amp; Filters
            {activeFilterCount > 0 && <span className="aopd-records-filter-count">{activeFilterCount}</span>}
          </h3>
          <div className="aopd-records-date-filter">
            <div className="aopd-records-date-filter-copy">
              <strong>Ethiopian encounter date</strong>
              <span>Filter by year, month, or a specific day.</span>
            </div>
            <div className="aopd-records-date-filter-fields">
              <label className="aopd-records-filter-field">
                Ethiopian Year
                <select
                  aria-label="Filter by Ethiopian year"
                  value={dateFilterDraft.year}
                  onChange={(event) => updateDateFilterPart('year', event.target.value)}
                >
                  <option value="">All Years</option>
                  {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </label>
              <label className="aopd-records-filter-field">
                Ethiopian Month
                <select
                  aria-label="Filter by Ethiopian month"
                  value={dateFilterDraft.month}
                  onChange={(event) => updateDateFilterPart('month', event.target.value)}
                >
                  <option value="">All Months</option>
                  {ETHIOPIAN_MONTH_NAMES.map((name, index) => (
                    <option key={name} value={index + 1}>{name}</option>
                  ))}
                </select>
              </label>
              <label className="aopd-records-filter-field">
                Ethiopian Day
                <select
                  aria-label="Filter by Ethiopian encounter day"
                  value={dateFilterDraft.day}
                  disabled={!dateFilterDraft.year || !dateFilterDraft.month}
                  onChange={(event) => updateDateFilterPart('day', event.target.value)}
                >
                  <option value="">All Days</option>
                  {Array.from({ length: daysInFilterMonth }, (_, index) => (
                    <option key={index + 1} value={index + 1}>{index + 1}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="aopd-records-date-search"
                onClick={applyDateFilter}
                disabled={!dateFilterChanged}
              >
                Search
              </button>
              <button
                type="button"
                className="aopd-records-date-clear"
                onClick={clearDateFilter}
                disabled={!filters.date.year && !filters.date.month && !filters.date.day
                  && !dateFilterDraft.year && !dateFilterDraft.month && !dateFilterDraft.day}
              >
                Clear Date
              </button>
            </div>
          </div>
          <div className="aopd-filter-grid aopd-records-filters" id="aopd-records-filter-panel">
            <label className="aopd-records-filter-field aopd-records-search-field">
              Search
              <input
                type="search"
                className="aopd-records-search"
                aria-label="Search diagnosis name or code"
                placeholder="Search by diagnosis name or code..."
                value={filters.query}
                onChange={(event) => updateFilter('query', event.target.value)}
              />
            </label>
            <label className="aopd-records-filter-field">
              Sex
              <select aria-label="Filter by sex" value={filters.sex} onChange={(event) => updateFilter('sex', event.target.value)}>
                <option value="">All</option>
                <option value={SEX.FEMALE}>Female</option>
                <option value={SEX.MALE}>Male</option>
              </select>
            </label>
            <label className="aopd-records-filter-field">
              Age Group
              <select aria-label="Filter by age group" value={filters.ageGroup} onChange={(event) => updateFilter('ageGroup', event.target.value)}>
                <option value="">All</option>
                {ADULT_AGE_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
              </select>
            </label>
            <div className="aopd-records-advanced-filters">
              <details>
                <summary>Additional filters</summary>
                <div>
                  <SearchableDiagnosisSelect
                    diagnoses={diagnoses}
                    value={filters.diagnosis}
                    onChange={(value) => updateFilter('diagnosis', value)}
                  />
                  <label className="aopd-records-filter-field">
                    OPD Category
                    <select aria-label="Filter by OPD category" value={filters.opdCategory} onChange={(event) => updateFilter('opdCategory', event.target.value)}>
                      <option value="">All OPD categories</option>
                      <option value={OPD_CATEGORY.ADULT}>OPD</option>
                      <option value={OPD_CATEGORY.OUTSIDE}>Outside OPD Categories</option>
                    </select>
                  </label>
                  <label className="aopd-records-filter-field">
                    Reporting Status
                    <select aria-label="Filter by reporting status" value={filters.status} onChange={(event) => updateFilter('status', event.target.value)}>
                      <option value="">All reporting status</option>
                      <option value="adult">Included in OPD report</option>
                      <option value="outside">Outside reporting age groups</option>
                    </select>
                  </label>
                </div>
              </details>
            </div>
            <button
              type="button"
              className="aopd-records-clear-filters"
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
            >
              Clear Filters
            </button>
          </div>
          <div className="aopd-records-filter-actions">
            <button
              type="button"
              className="aopd-records-export-toggle"
              aria-expanded={exportPanelOpen}
              aria-controls="aopd-records-export-panel"
              onClick={() => setExportPanelOpen((open) => !open)}
            >
              <span aria-hidden="true">⇩</span>
              Export PDF
            </button>
            {canManageFacility && facilityId && (
              <button
                type="button"
                className="aopd-records-history-button"
                onClick={handleOpenCorrectionHistory}
              >
                Correction history
              </button>
            )}
          </div>
          <div className="aopd-records-export-options" id="aopd-records-export-panel" hidden={!exportPanelOpen}>
            <section className="aopd-records-report" aria-labelledby="aopd-records-report-heading">
              <div className="aopd-records-report-copy">
                <h3 id="aopd-records-report-heading">Monthly diagnosis report</h3>
                <p>
                  One row per diagnosed patient, from the 21st of the previous Ethiopian month through the 20th.
                  Demo records are excluded; All Departments includes only department-classified encounters.
                </p>
              </div>
              <div className="aopd-records-report-controls aopd-records-monthly-controls">
                <label>
                  Ethiopian year
                  <input
                    type="number"
                    min={MIN_ETHIOPIAN_REPORTING_YEAR}
                    max="9999"
                    step="1"
                    value={reportYear}
                    disabled={reportLoading}
                    onChange={(event) => {
                      const value = event.target.value;
                      const nextYear = Number(value);
                      if (!value
                          || !Number.isInteger(nextYear)
                          || nextYear < MIN_ETHIOPIAN_REPORTING_YEAR
                          || nextYear > 9999) {
                        setReportYearError(`Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`);
                        return;
                      }
                      setReportYear(value);
                      setReportYearError('');
                    }}
                  />
                  {reportYearError && <small className="aopd-error" role="alert">{reportYearError}</small>}
                </label>
                <label>
                  Reporting month
                  <select
                    value={reportMonth}
                    onChange={(event) => setReportMonth(Number(event.target.value))}
                    disabled={reportLoading}
                  >
                    {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => (
                      <option key={name} value={index + 1}>{name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Department
                  <select
                    value={reportDepartment}
                    onChange={(event) => setReportDepartment(event.target.value)}
                    disabled={reportLoading}
                    aria-label="Monthly diagnosis PDF department"
                    required
                  >
                    <option value="">Select department</option>
                    {PDF_DEPARTMENTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
                <button
                  type="button"
                  className="aopd-records-report-button"
                  onClick={handleGenerateDiagnosisReport}
                  disabled={reportLoading || !reportDepartment || !isCloud || syncStatus !== 'ready'}
                >
                  {reportLoading ? 'Generating PDF…' : 'Download Monthly PDF'}
                </button>
              </div>
              {reportLoading && <p className="aopd-records-feedback" role="status">Preparing your monthly diagnosis PDF…</p>}
              {reportMessage && (
                <p className={`aopd-records-feedback ${reportMessageIsError ? 'aopd-error' : 'aopd-success'}`} role={reportMessageIsError ? 'alert' : 'status'}>
                  {reportMessage}
                </p>
              )}
              {!isCloud && <p className="aopd-records-report-note" role="note">An authorized cloud facility is required for official patient-record reports.</p>}
            </section>
            <section className="aopd-records-report aopd-records-daily-report" aria-labelledby="aopd-records-daily-report-heading">
              <div className="aopd-records-report-copy">
                <h3 id="aopd-records-daily-report-heading">Daily patient records PDF</h3>
                <p>Choose an Ethiopian encounter date and department. All Departments combines classified encounter records without duplicates.</p>
              </div>
              <div className="aopd-records-report-controls aopd-records-daily-controls">
                <EthiopianDateFilter
                  label="Encounter date (Ethiopian)"
                  value={dailyReportDate}
                  onChange={setDailyReportDate}
                  disabled={reportLoading}
                />
                <label>
                  Department
                  <select
                    value={dailyReportDepartment}
                    onChange={(event) => setDailyReportDepartment(event.target.value)}
                    disabled={reportLoading}
                    aria-label="Daily patient records PDF department"
                    required
                  >
                    <option value="">Select department</option>
                    {PDF_DEPARTMENTS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
                <button
                  type="button"
                  className="aopd-records-report-button"
                  onClick={handleGenerateDailyRecordsReport}
                  disabled={reportLoading || !dailyReportDepartment || !isCloud || syncStatus !== 'ready'}
                >
                  {reportLoading ? 'Generating PDF…' : 'Download Daily PDF'}
                </button>
              </div>
              {dailyReportMessage && (
                <p className={`aopd-records-feedback ${dailyReportMessageIsError ? 'aopd-error' : 'aopd-success'}`} role={dailyReportMessageIsError ? 'alert' : 'status'}>
                  {dailyReportMessage}
                </p>
              )}
            </section>
          </div>
        </section>

      {searchLoading && <p className="aopd-records-feedback" role="status">Searching facility records in the cloud…</p>}
      {searchError && <p className="aopd-records-feedback aopd-error" role="alert">{searchError}</p>}
      {actionMessage && <p className={`aopd-records-feedback ${actionMessageIsError ? 'aopd-error' : 'aopd-success'}`} role={actionMessageIsError ? 'alert' : 'status'}>{actionMessage}</p>}

      {canWriteEncounters && filtered.length > 0 && (
        <div className="aopd-records-bulk-toolbar">
          <span className="aopd-records-selected-summary">
            {selectedCount > 0
              ? `${selectedCount} encounter${selectedCount === 1 ? '' : 's'} selected`
              : 'Select filtered encounters for a date correction.'}
          </span>
          <div className="aopd-records-bulk-actions">
            <button
              type="button"
              className="aopd-records-select-action"
              onClick={() => setSelectedRecordIds(filtered.map((record) => record.id))}
              disabled={allFilteredSelected || searchLoading || correctingSelected}
            >
              Select All
            </button>
            <button
              type="button"
              className="aopd-records-select-action"
              onClick={() => setSelectedRecordIds([])}
              disabled={selectedCount === 0 || correctingSelected}
            >
              Deselect All
            </button>
            <button
              type="button"
              className="aopd-records-bulk-correct"
              onClick={() => {
                setCorrectionDate(currentEthiopianDate() || { year: '', month: '', day: '' });
                setCorrectionModalOpen(true);
              }}
              disabled={selectedCount === 0 || correctingSelected || searchLoading}
            >
              CHANGE SELECTED DATES
            </button>
            {canManageFacility && (
              <button
                type="button"
                className="aopd-records-bulk-delete"
                onClick={handleDeleteSelected}
                disabled={selectedCount === 0 || deletingSelected || searchLoading}
              >
                {deletingSelected ? 'Deleting…' : 'Delete selected'}
              </button>
            )}
          </div>
        </div>
      )}

      <section className="aopd-records-table-card" aria-labelledby="aopd-records-table-heading">
        <header className="aopd-records-table-heading">
          <h3 id="aopd-records-table-heading">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <path d="M4 5h16M4 12h16M4 19h16" />
              <circle cx="7" cy="5" r="1" /><circle cx="7" cy="12" r="1" /><circle cx="7" cy="19" r="1" />
            </svg>
            Patient Records <span>({filtered.length} {filtered.length === 1 ? 'Record' : 'Records'})</span>
          </h3>
          <nav className="aopd-records-pagination" aria-label="Patient records pages">
            <button type="button" aria-label="Previous page" disabled={recordsPage <= 1} onClick={() => setRecordsPage((page) => Math.max(1, page - 1))}>‹</button>
            <span>{recordsPage}</span>
            <button type="button" aria-label="Next page" disabled={recordsPage >= totalPages} onClick={() => setRecordsPage((page) => Math.min(totalPages, page + 1))}>›</button>
          </nav>
        </header>
        <div className="aopd-table-wrap aopd-records-table-wrap">
          <table className="aopd-records-table">
            <thead>
              <tr>
                <th>No.</th>
                <th>Ethiopian Date</th>
                <th>Diagnosis Code</th>
                <th>Diagnosis Name</th>
                <th>Sex</th>
                <th>Age</th>
                <th>Age Group</th>
                <th className="aopd-records-actions-heading">
                  Actions
                  {canWriteEncounters && (
                    <input
                      type="checkbox"
                      aria-label="Select all filtered encounters"
                      checked={allFilteredSelected}
                      disabled={searchLoading || deletingSelected}
                      onChange={() => setSelectedRecordIds(allFilteredSelected
                        ? []
                        : filtered.map((item) => item.id))}
                    />
                  )}
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="aopd-empty">
                    {searchLoading ? 'Loading patient records…' : 'No records match the current filters.'}
                  </td>
                </tr>
              )}
              {visibleRecords.map((record, index) => {
                const diagnosis = getRecordDiagnosis(record, diagnoses);
                return (
                  <tr key={record.id}>
                    <td>{(recordsPage - 1) * pageSize + index + 1}</td>
                    <td>{formatEthiopianDate(record.date)}</td>
                    <td>{record.diagnosisCode || diagnosis?.code || 'Not entered'}</td>
                    <td>
                      {record.diagnosis}
                      {record.isDemo && <span className="aopd-demo-tag">DEMO</span>}
                    </td>
                    <td><span className={`aopd-records-sex-badge ${record.sex === SEX.FEMALE ? 'is-female' : 'is-male'}`}>{record.sex}</span></td>
                    <td>{record.age}</td>
                    <td>{record.ageGroup || '—'}</td>
                    <td className="aopd-row-actions">
                      {canWriteEncounters && (
                        <input
                          type="checkbox"
                          aria-label={`Select encounter dated ${formatEthiopianDate(record.date)} for ${record.diagnosis}`}
                          checked={selectedRecordIds.includes(record.id)}
                          disabled={searchLoading || deletingSelected}
                          onChange={() => setSelectedRecordIds((previous) => previous.includes(record.id)
                            ? previous.filter((id) => id !== record.id)
                            : [...previous, record.id])}
                        />
                      )}
                      <button type="button" onClick={() => setViewing(record)}>View</button>
                      {canWriteEncounters && <button type="button" onClick={() => setEditing(record)}>Edit</button>}
                      {canManageFacility && (
                        <button type="button" className="danger-text" onClick={() => handleDelete(record.id)}>Delete</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <footer className="aopd-records-period-footer">
        <span>
          <strong>i</strong>
          Showing {filtered.length} {filtered.length === 1 ? 'record' : 'records'} for {ethiopianMonthName(headingMonth)} {headingYear} E.C.
          <small>Reporting periods run from the 21st to the 20th.</small>
        </span>
        <span className="aopd-records-facility-name">▤ {facilityName}</span>
      </footer>
      </section>

      <section
        className="aopd-records-aggregate"
        id="aopd-records-aggregates-panel"
        role="tabpanel"
        aria-labelledby="aopd-records-aggregates-tab aopd-records-aggregate-heading"
        hidden={activeRecordsTab !== 'aggregates'}
      >
        <header className="aopd-records-aggregate-header">
          <div>
            <h3 id="aopd-records-aggregate-heading">Saved aggregate summaries</h3>
            <p>Registration-book counts saved separately from individual patient encounters. The month and year are Ethiopian.</p>
          </div>
          <div className="aopd-records-aggregate-period">
            <label>
              Month
              <select value={aggregateMonth} onChange={(event) => setAggregateMonth(Number(event.target.value))}>
                {ETHIOPIAN_MONTH_NAMES.map((name, index) => (
                  <option key={name} value={index + 1}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              Year
              <input
                type="number"
                min={MIN_ETHIOPIAN_REPORTING_YEAR}
                max="9999"
                step="1"
                value={aggregateYear}
                onChange={(event) => {
                  const value = event.target.value;
                  const nextYear = Number(value);
                  if (!value
                      || !Number.isInteger(nextYear)
                      || nextYear < MIN_ETHIOPIAN_REPORTING_YEAR
                      || nextYear > 9999) {
                    setAggregateYearError(`Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`);
                    return;
                  }
                  setAggregateYear(value);
                  setAggregateYearError('');
                }}
              />
            </label>
          </div>
        </header>

        {aggregateYearError && <p className="aopd-error" role="alert">{aggregateYearError}</p>}
        {monthlyDiagnosisCountsStatus === 'loading' && (
          <p role="status">Loading saved aggregate summaries…</p>
        )}
        {isOnline && monthlyDiagnosisCountsStatus === 'error' && (
          <p className="aopd-error" role="alert">
            {monthlyDiagnosisCountsError} Review and apply
            {' '}<code>supabase/migrations/20261024_monthly_diagnosis_counts.sql</code>
            {' '}in Supabase SQL Editor to enable saved aggregate summaries.
          </p>
        )}
        {aggregateMessage && (
          <p className={aggregateMessageIsError ? 'aopd-error' : 'aopd-success'} role={aggregateMessageIsError ? 'alert' : 'status'}>
            {aggregateMessage}
          </p>
        )}

        <div className="aopd-records-aggregate-toolbar">
          <p>
            {savedAggregateSummaryCount} {savedAggregateSummaryCount === 1 ? 'diagnosis summary' : 'diagnosis summaries'} · {savedAggregateRows.length} age/sex counts
          </p>
          {canManageFacility && (
            <button
              type="button"
              className="aopd-records-aggregate-clear"
              onClick={handleClearAggregateSummaries}
              disabled={clearingAggregates || savedAggregateSummaryCount === 0 || monthlyDiagnosisCountsStatus === 'loading'}
            >
              {clearingAggregates ? 'Clearing…' : `Clear summaries for ${ethiopianMonthName(aggregateMonth)} ${aggregateYear} E.C.`}
            </button>
          )}
        </div>

        <div className="aopd-table-wrap aopd-records-aggregate-table-wrap">
          <table className="aopd-records-aggregate-table">
            <thead>
              <tr>
                <th>Diagnosis</th>
                <th>Age group</th>
                <th>Sex</th>
                <th className="num">Cases</th>
                {canWriteMonthlyDiagnosisCounts && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {savedAggregateRows.map((item) => (
                <tr key={`${item.id}:${item.key}:${item.sex}`}>
                  <td>{item.diagnosisCode ? `${item.diagnosisCode} — ` : ''}{item.diagnosisName}</td>
                  <td>{item.label}</td>
                  <td>{item.sex}</td>
                  <td className="num">{item[item.field]}</td>
                  {canWriteMonthlyDiagnosisCounts && (
                    <td className="aopd-row-actions">
                      <button
                        type="button"
                        onClick={() => editAggregateCount(item, item.key, item.sex)}
                      >
                        Edit count
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {!savedAggregateRows.length && monthlyDiagnosisCountsStatus !== 'loading' && (
                <tr>
                  <td colSpan={canWriteMonthlyDiagnosisCounts ? 5 : 4} className="aopd-empty">
                    No saved aggregate summaries for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {correctionModalOpen && (
        <div className="aopd-modal" onClick={() => !correctingSelected && setCorrectionModalOpen(false)}>
          <section
            className="aopd-modal-card aopd-records-correction-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="aopd-records-correction-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="aopd-records-correction-title">Correct selected encounter dates</h3>
            <p className="aopd-records-correction-intro">
              Review the affected records and their dates before saving this change.
            </p>
            <dl className="aopd-records-correction-summary">
              <div>
                <dt>Affected records</dt>
                <dd>{selectedCount}</dd>
              </div>
              <div>
                <dt>Original Ethiopian date{selectedOriginalDates.length === 1 ? '' : 's'}</dt>
                <dd>
                  {selectedOriginalDates.length <= 3
                    ? selectedOriginalDates.map(formatEthiopianDate).join(', ')
                    : `${selectedOriginalDates.slice(0, 3).map(formatEthiopianDate).join(', ')} and ${selectedOriginalDates.length - 3} more`}
                </dd>
              </div>
              <div>
                <dt>New Ethiopian date</dt>
                <dd>{formatEthiopianDate(ethiopianDateToGregorianISO(correctionDate))}</dd>
              </div>
              <div>
                <dt>Selected Ethiopian year and month</dt>
                <dd>{correctionDate.year || '—'} · {ethiopianMonthName(correctionDate.month) || '—'}</dd>
              </div>
            </dl>
            <EthiopianDateFilter
              label="New Ethiopian date"
              value={correctionDate}
              onChange={setCorrectionDate}
            />
            <div className="aopd-records-correction-actions">
              <button
                type="button"
                className="aopd-records-cancel-correction"
                onClick={() => setCorrectionModalOpen(false)}
                disabled={correctingSelected}
              >
                Cancel
              </button>
              <button
                type="button"
                className="aopd-records-confirm-correction"
                onClick={handleCorrectSelectedDates}
                disabled={!selectedCount
                  || !ethiopianDateToGregorianISO(correctionDate)
                  || correctingSelected}
              >
                {correctingSelected ? 'Saving changes…' : 'Confirm and Save Changes'}
              </button>
            </div>
          </section>
        </div>
      )}

      {correctionHistoryOpen && (
        <div className="aopd-modal" onClick={() => setCorrectionHistoryOpen(false)}>
          <section
            className="aopd-modal-card aopd-records-history-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="aopd-records-history-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="aopd-records-history-title">Date correction history</h3>
            <p className="aopd-records-correction-intro">
              Facility date changes are recorded for administrator review.
            </p>
            {correctionHistoryLoading && <p role="status">Loading correction history…</p>}
            {correctionHistoryError && <p className="aopd-error" role="alert">{correctionHistoryError}</p>}
            {!correctionHistoryLoading && !correctionHistoryError && correctionHistory.length === 0 && (
              <p>No date corrections have been recorded.</p>
            )}
            {correctionHistory.length > 0 && (
              <div className="aopd-records-history-list">
                {correctionHistory.map((entry) => (
                  <article key={entry.id}>
                    <strong>{entry.record_count} record{entry.record_count === 1 ? '' : 's'}</strong>
                    <span>
                      {(Array.isArray(entry.original_dates) ? entry.original_dates : [])
                        .map(({ date, count }) => `${count} × ${formatEthiopianDate(date)}`)
                        .join(', ') || 'Original date unavailable'}
                      {' → '}{formatEthiopianDate(entry.corrected_date)}
                    </span>
                    <small>
                      {new Date(entry.occurred_at).toLocaleString()} · User ID {entry.changed_by}
                    </small>
                  </article>
                ))}
              </div>
            )}
            <button type="button" className="aopd-btn" onClick={() => setCorrectionHistoryOpen(false)}>
              Close
            </button>
          </section>
        </div>
      )}

      {viewing && (
        <div className="aopd-modal" onClick={() => setViewing(null)}>
          <div className="aopd-modal-card" onClick={(event) => event.stopPropagation()}>
            <h3>Encounter detail</h3>
            <dl className="aopd-view">
              <div>
                <dt>Date</dt>
                <dd>{formatEthiopianDate(viewing.date)}</dd>
              </div>
              <div>
                <dt>Age</dt>
                <dd>{viewing.age}</dd>
              </div>
              <div>
                <dt>Age group</dt>
                <dd>{viewing.ageGroup || '—'}</dd>
              </div>
              <div>
                <dt>OPD category</dt>
                <dd>{viewing.opdCategory}</dd>
              </div>
              <div>
                <dt>Sex</dt>
                <dd>{viewing.sex}</dd>
              </div>
              <div>
                <dt>Diagnosis</dt>
                <dd>{viewing.diagnosis}</dd>
              </div>
              <div>
                <dt>Adult report</dt>
                <dd>{viewing.includedInAdultReport ? 'Included' : 'Excluded'}</dd>
              </div>
              <div>
                <dt>Reporting period</dt>
                <dd>
                  {ethiopianMonthName(viewing.reportingMonth)} {viewing.reportingYear} E.C.
                </dd>
              </div>
            </dl>
            <button type="button" className="aopd-btn" onClick={() => setViewing(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
