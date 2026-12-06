import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  currentEthiopianReportingPeriod,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  MIN_ETHIOPIAN_REPORTING_YEAR,
} from '../utils/ethiopianCalendar';
import { DEPARTMENTS, departmentLabel } from '../services/departments.mjs';
import { exportYearlyReportPdf } from '../services/yearlyReportPdf';
import './Dashboard.css';

const AGE_GROUPS = [
  { key: 'below1', label: 'Below 1' },
  { key: 'months12To59', label: '12–59 months' },
  { key: 'years5To14', label: '5–14 years' },
  { key: 'years15To29', label: '15–29 years' },
  { key: 'years30To64', label: '30–64 years' },
  { key: 'years65Plus', label: '65+ years' },
];
const numberFormat = new Intl.NumberFormat();

export default function Dashboard() {
  const {
    settings,
    records,
    monthlyDiagnosisCounts,
    generateMonthlyReport,
    generateYearlyReport,
    refreshDashboardData,
    hasDemoRecords,
    loadDemoData,
    clearDemoData,
    canWriteEncounters,
    isCloud,
    monthlyDiagnosisCountsStatus,
    monthlyDiagnosisCountsError,
    syncStatus,
    syncError,
    isOnline,
  } = useAdultOpd();
  const initialPeriod = currentEthiopianReportingPeriod();
  const [year, setYear] = useState(initialPeriod.year);
  const [month, setMonth] = useState(initialPeriod.month);
  const [department, setDepartment] = useState('ADULT_OPD');
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [yearError, setYearError] = useState('');

  const selectedDepartment = department || undefined;
  const monthly = useMemo(
    () => generateMonthlyReport(year, month, selectedDepartment),
    [department, generateMonthlyReport, month, year]
  );
  const yearly = useMemo(
    () => generateYearlyReport(year, selectedDepartment),
    [department, generateYearlyReport, year]
  );
  const yearBreakdown = useMemo(() => ETHIOPIAN_REPORTING_MONTH_NAMES.map((monthName, index) => {
    const report = generateMonthlyReport(year, index + 1, selectedDepartment);
    const totals = yearly.months[index];
    return {
      ...totals,
      month: monthName,
      entered: report.recordCount > 0 || report.aggregate.summaryCount > 0,
    };
  }), [department, generateMonthlyReport, year, yearly.months]);

  const dataReady = syncStatus === 'ready' && monthlyDiagnosisCountsStatus === 'ready';
  const periodEntered = monthly.recordCount > 0 || monthly.aggregate.summaryCount > 0;
  const yearEntered = yearBreakdown.some(({ entered }) => entered);
  const total = monthly.combined.overall.total;
  const female = monthly.combined.overall.female;
  const male = monthly.combined.overall.male;
  const diagnosisRows = monthly.combined.diagnoses.slice(0, 10);
  const encounterTotal = monthly.overall.total;
  const aggregateTotal = monthly.aggregate.overall.total;
  const sourceTotal = encounterTotal + aggregateTotal;
  const encounterShare = sourceTotal ? (encounterTotal / sourceTotal) * 100 : 0;
  const aggregateShare = sourceTotal ? (aggregateTotal / sourceTotal) * 100 : 0;
  const ageMaximum = Math.max(
    1,
    ...AGE_GROUPS.flatMap(({ key }) => [
      monthly.combined.ageGroups[key].female,
      monthly.combined.ageGroups[key].male,
    ])
  );
  const trendMaximum = Math.max(1, ...yearBreakdown.filter(({ entered }) => entered).map(({ total: value }) => value));
  const facilityName = settings.healthCenterName?.trim() || 'Health Center name not set';
  const latestUpdatedAt = useMemo(() => {
    const timestamps = [
      ...records.map((record) => record.updatedAt || record.createdAt),
      ...monthlyDiagnosisCounts.map((entry) => entry.updatedAt),
    ].filter(Boolean);
    return timestamps
      .map((value) => new Date(value))
      .filter((date) => Number.isFinite(date.getTime()))
      .sort((left, right) => right.getTime() - left.getTime())[0] || null;
  }, [monthlyDiagnosisCounts, records]);
  const updatedLabel = latestUpdatedAt
    ? latestUpdatedAt.toLocaleString('en-ET', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    : 'Not entered';
  const periodLabel = monthly.periodRange?.label || 'Reporting period unavailable';
  const formatPeriodValue = (value) => {
    if (!dataReady) return 'Not entered';
    if (!periodEntered) return 'Not entered';
    return numberFormat.format(value);
  };

  async function handleRefresh() {
    setActionError('');
    setRefreshing(true);
    try {
      await refreshDashboardData();
    } catch (error) {
      setActionError(error.message || 'The dashboard could not be refreshed.');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleDownloadPdf() {
    setActionError('');
    setExporting(true);
    try {
      if (!dataReady || !yearEntered) {
        throw new Error('Annual report data is not entered or is still loading.');
      }
      await exportYearlyReportPdf(yearly, settings, { department });
    } catch (error) {
      setActionError(error.message || 'The annual PDF could not be created.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className="aopd-page aopd-dashboard">
      <header className="dashboard-header">
        <div className="dashboard-heading">
          <div className="dashboard-mark" aria-hidden="true"><MedicalCross /></div>
          <div>
            <p className="dashboard-eyebrow">FACILITY OVERVIEW</p>
            <h1>Dashboard</h1>
            <p className="dashboard-welcome">Welcome to {facilityName}</p>
          </div>
        </div>

        <div className="dashboard-controls">
          <label className="dashboard-field">
            Ethiopian year
            <input
              type="number"
              min={MIN_ETHIOPIAN_REPORTING_YEAR}
              max="9999"
              value={year}
              onChange={(event) => {
                const nextYear = Number(event.target.value);
                if (!Number.isInteger(nextYear)
                    || nextYear < MIN_ETHIOPIAN_REPORTING_YEAR
                    || nextYear > 9999) {
                  setYearError(`Ethiopian reporting year must be ${MIN_ETHIOPIAN_REPORTING_YEAR} or later.`);
                  return;
                }
                setYear(nextYear);
                setYearError('');
              }}
              aria-label="Ethiopian reporting year"
            />
            {yearError && <small className="aopd-error" role="alert">{yearError}</small>}
          </label>
          <label className="dashboard-field">
            Ethiopian month
            <select value={month} onChange={(event) => setMonth(Number(event.target.value))}>
              {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>{name}</option>
              ))}
            </select>
          </label>
          <label className="dashboard-field dashboard-department">
            Department
            <select value={department} onChange={(event) => setDepartment(event.target.value)}>
              <option value="">All departments</option>
              {DEPARTMENTS.map(({ id }) => (
                <option key={id} value={id}>{departmentLabel(id)}</option>
              ))}
            </select>
          </label>
          <button
            className="dashboard-refresh"
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || syncStatus === 'loading'}
          >
            <RefreshIcon /> {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <section className="dashboard-period-strip" aria-label="Selected reporting period">
        <span className="period-detail"><CalendarIcon /> Reporting period: <strong>{periodLabel}</strong></span>
        <span className="period-divider" aria-hidden="true" />
        <span className="period-detail"><ClockIcon /> Last updated: <strong>{updatedLabel}</strong></span>
        <span className={`connection-state${isOnline ? '' : ' is-offline'}`}>
          <span /> {isOnline ? 'Connected' : 'Offline'}
        </span>
      </section>

      {syncStatus === 'loading' && (
        <p className="dashboard-alert is-loading" role="status">Loading facility records. Dashboard totals are not final yet.</p>
      )}
      {syncStatus === 'error' && (
        <p className="dashboard-alert is-error" role="alert">
          {syncError || 'Facility records could not be loaded. Values are shown as Not entered.'}
        </p>
      )}
      {monthlyDiagnosisCountsStatus === 'error' && (
        <p className="dashboard-alert is-error" role="alert">
          Registration-book counts could not be loaded, so combined totals are shown as Not entered.
          {' '}{monthlyDiagnosisCountsError}
        </p>
      )}
      {actionError && <p className="dashboard-alert is-error" role="alert">{actionError}</p>}

      <section className="dashboard-metrics" aria-label="Selected month summary">
        <MetricCard
          label="Total OPD encounters"
          value={formatPeriodValue(total)}
          detail="Individual records + registration book"
          tone="blue"
          icon={<PeopleIcon />}
        />
        <MetricCard
          label="Female patients"
          value={formatPeriodValue(female)}
          detail="Female encounters"
          tone="pink"
          icon={<FemaleIcon />}
        />
        <MetricCard
          label="Male patients"
          value={formatPeriodValue(male)}
          detail="Male encounters"
          tone="sky"
          icon={<MaleIcon />}
        />
        <MetricCard
          label="Total diagnoses"
          value={dataReady && periodEntered ? numberFormat.format(monthly.combined.diagnoses.length) : 'Not entered'}
          detail="Unique diagnoses this month"
          tone="green"
          icon={<DiagnosisIcon />}
        />
      </section>

      {dataReady && !periodEntered && (
        <p className="dashboard-empty-banner">Not entered for this Ethiopian reporting month.</p>
      )}

      <section className="dashboard-analytics-grid" aria-label="OPD reports and trends">
        <article className="dashboard-panel trend-panel">
          <PanelHeading icon={<TrendIcon />} title="Monthly OPD trend" subtitle={`${year} E.C. · Ethiopian reporting months`} />
          <MonthlyTrend
            data={yearBreakdown}
            maximum={trendMaximum}
            selectedMonth={Number(month)}
            year={year}
            ready={dataReady && yearEntered}
          />
        </article>

        <article className="dashboard-panel source-panel">
          <PanelHeading icon={<SourceIcon />} title="OPD data source breakdown" subtitle="Sources are shown separately" />
          <SourceBreakdown
            individual={encounterTotal}
            aggregate={aggregateTotal}
            total={sourceTotal}
            individualShare={encounterShare}
            aggregateShare={aggregateShare}
            ready={dataReady && periodEntered}
          />
        </article>

        <article className="dashboard-panel diagnoses-panel">
          <PanelHeading icon={<DiagnosisIcon />} title="Top 10 diagnoses" subtitle="Ranked by patient count" />
          {!dataReady || !periodEntered ? (
            <ChartMessage>{!dataReady ? 'Not entered' : 'Not entered for this month'}</ChartMessage>
          ) : diagnosisRows.length === 0 ? (
            <ChartMessage>No diagnoses were recorded for this reporting month.</ChartMessage>
          ) : (
            <div className="diagnosis-table-wrap">
              <table className="diagnosis-table">
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Code</th>
                    <th scope="col">Diagnosis name</th>
                    <th scope="col">Patients</th>
                    <th scope="col">%</th>
                  </tr>
                </thead>
                <tbody>
                  {diagnosisRows.map((diagnosis, index) => (
                    <tr key={`${diagnosis.diagnosisCode}-${diagnosis.diagnosisId}-${diagnosis.diagnosisName}`}>
                      <td>{index + 1}</td>
                      <td className="diagnosis-code">{diagnosis.diagnosisCode || '—'}</td>
                      <td>{diagnosis.diagnosisName}</td>
                      <td>{numberFormat.format(diagnosis.total)}</td>
                      <td>{total ? `${((diagnosis.total / total) * 100).toFixed(1)}%` : '0%'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="dashboard-panel age-panel">
          <PanelHeading icon={<PeopleIcon />} title="Age & sex distribution" subtitle="Female and male by age group" />
          <AgeSexChart
            groups={AGE_GROUPS.map(({ key, label }) => ({
              label,
              female: monthly.combined.ageGroups[key].female,
              male: monthly.combined.ageGroups[key].male,
            }))}
            maximum={ageMaximum}
            ready={dataReady && periodEntered}
          />
        </article>

        <article className="dashboard-panel monthly-panel">
          <PanelHeading icon={<CalendarIcon />} title="Annual monthly breakdown" subtitle={`${year} E.C. · 21st-to-20th reporting periods`} />
          <MonthlyBreakdown months={yearBreakdown} yearEntered={yearEntered} ready={dataReady} />
        </article>
      </section>

      <footer className="dashboard-actions">
        <p className="dashboard-last-updated">
          <span className={`dashboard-status-dot${isOnline ? '' : ' is-offline'}`} />
          <span><strong>Data last updated</strong><small>{updatedLabel}</small></span>
        </p>
        <nav className="dashboard-shortcuts" aria-label="Quick actions">
          {canWriteEncounters && <Link className="shortcut-button" to="/adult-opd/entry"><AddIcon /> Patient Entry</Link>}
          <Link className="shortcut-button" to="/adult-opd/records"><RecordsIcon /> Patient Records</Link>
          <Link className="shortcut-button" to="/adult-opd/monthly"><TrendIcon /> Monthly Report</Link>
          <Link className="shortcut-button" to="/adult-opd/yearly"><CalendarIcon /> Yearly Report</Link>
          <Link className="shortcut-button is-muted" to="/adult-opd/diagnoses"><DiagnosisIcon /> Diagnoses</Link>
        </nav>
        <div className="dashboard-export-actions">
          <button className="action-button secondary" type="button" onClick={() => window.print()}>
            <PrintIcon /> Print report
          </button>
          <button
            className="action-button primary"
            type="button"
            onClick={handleDownloadPdf}
            disabled={exporting || !dataReady || !yearEntered}
          >
            <DownloadIcon /> {exporting ? 'Preparing PDF…' : 'Download PDF'}
          </button>
        </div>
      </footer>

      {!isCloud && (
        <section className="dashboard-demo-tools" aria-label="Local demo data">
          <span>{hasDemoRecords ? 'Local demo data is currently loaded.' : 'Local demo mode: sample records are optional.'}</span>
          {hasDemoRecords ? (
            <button type="button" onClick={clearDemoData}>Clear demo data</button>
          ) : (
            <button type="button" onClick={loadDemoData}>Load labelled demo data</button>
          )}
        </section>
      )}
    </main>
  );
}

function MetricCard({ label, value, detail, tone, icon }) {
  return (
    <article className={`metric-card tone-${tone}`}>
      <span className="metric-icon" aria-hidden="true">{icon}</span>
      <span className="metric-copy">
        <span className="metric-label">{label}</span>
        <strong className="metric-value">{typeof value === 'number' ? numberFormat.format(value) : value}</strong>
        <span className="metric-detail">{detail}</span>
      </span>
    </article>
  );
}

function PanelHeading({ icon, title, subtitle }) {
  return (
    <div className="panel-heading">
      <span className="panel-icon" aria-hidden="true">{icon}</span>
      <span><h2>{title}</h2><p>{subtitle}</p></span>
    </div>
  );
}

function MonthlyTrend({ data, maximum, selectedMonth, year, ready }) {
  const chartWidth = 820;
  const chartHeight = 210;
  const padding = { top: 18, right: 12, bottom: 38, left: 48 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;
  const points = data.map((item, index) => ({
    ...item,
    x: padding.left + (index * innerWidth) / Math.max(data.length - 1, 1),
    y: padding.top + innerHeight - ((item.total || 0) / maximum) * innerHeight,
  }));
  const segments = [];
  let segment = [];
  points.forEach((point) => {
    if (point.entered) {
      segment.push(point);
    } else if (segment.length) {
      segments.push(segment);
      segment = [];
    }
  });
  if (segment.length) segments.push(segment);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => Math.round(maximum * fraction));

  return (
    <div className="trend-chart">
      {!ready ? (
        <ChartMessage>Not entered for this Ethiopian reporting year.</ChartMessage>
      ) : (
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-label={`Monthly OPD cases for Ethiopian year ${year}`}>
          {ticks.map((value, index) => {
            const y = padding.top + innerHeight - (index / 4) * innerHeight;
            return (
              <g key={`${value}-${index}`}>
                <line x1={padding.left} x2={chartWidth - padding.right} y1={y} y2={y} className="trend-gridline" />
                <text x={padding.left - 8} y={y + 4} textAnchor="end" className="trend-axis-label">{numberFormat.format(value)}</text>
              </g>
            );
          })}
          {segments.filter((items) => items.length > 1).map((items) => (
            <path
              key={items[0].monthNumber}
              d={items.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')}
              className="trend-line"
            />
          ))}
          {points.map((point) => (
            <g key={point.monthNumber}>
              {point.entered ? (
                <>
                  <circle
                    cx={point.x}
                    cy={point.y}
                    r={point.monthNumber === selectedMonth ? 5.5 : 3.5}
                    className={point.monthNumber === selectedMonth ? 'trend-point is-selected' : 'trend-point'}
                  >
                    <title>{point.month}: {numberFormat.format(point.total)} cases</title>
                  </circle>
                  <text
                    x={point.x}
                    y={point.y - 9}
                    textAnchor="middle"
                    className="trend-value"
                  >
                    {numberFormat.format(point.total)}
                  </text>
                </>
              ) : (
                <title>{point.month}: Not entered</title>
              )}
              <text
                x={point.x}
                y={chartHeight - 11}
                textAnchor="middle"
                className={point.monthNumber === selectedMonth ? 'trend-month is-selected' : 'trend-month'}
              >
                {point.month.slice(0, 3)}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

function SourceBreakdown({ individual, aggregate, total, individualShare, aggregateShare, ready }) {
  return (
    <div className="source-layout">
      <div
        className={`dashboard-donut${total === 0 ? ' is-empty' : ''}`}
        style={{ '--individual-share': `${individualShare}%` }}
        role="img"
        aria-label={ready
          ? `Individual patient records ${numberFormat.format(individual)}, registration-book entries ${numberFormat.format(aggregate)}`
          : 'OPD data source breakdown: Not entered'}
      >
        <div className="donut-center">
          <strong>{ready ? numberFormat.format(total) : 'Not entered'}</strong>
          <span>{ready ? 'Total' : 'Data status'}</span>
        </div>
      </div>
      <div className="donut-legend">
        <LegendItem
          tone="blue"
          label="Individual patient records"
          value={individual}
          percent={individualShare}
          ready={ready}
        />
        <LegendItem
          tone="green"
          label="Registration-book entries"
          value={aggregate}
          percent={aggregateShare}
          ready={ready}
        />
      </div>
    </div>
  );
}

function LegendItem({ tone, label, value, percent, ready }) {
  return (
    <div className="legend-item">
      <span className={`legend-dot ${tone}`} />
      <span className="legend-copy">
        <span>{label}</span>
        <strong>{ready ? numberFormat.format(value) : 'Not entered'}{ready && <small> ({percent.toFixed(1)}%)</small>}</strong>
      </span>
    </div>
  );
}

function AgeSexChart({ groups, maximum, ready }) {
  const width = 900;
  const height = 235;
  const padding = { top: 18, right: 16, bottom: 42, left: 48 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const groupWidth = plotWidth / groups.length;
  const barWidth = Math.min(24, groupWidth * 0.23);
  const ticks = [0, 0.5, 1].map((fraction) => Math.round(maximum * fraction));

  if (!ready) return <ChartMessage>Not entered for this reporting month.</ChartMessage>;

  return (
    <div className="age-sex-chart">
      <div className="chart-legend">
        <span><i className="legend-dot pink" /> Female</span>
        <span><i className="legend-dot blue" /> Male</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Female and male cases by age group">
        {ticks.map((value, index) => {
          const y = padding.top + plotHeight - (index / 2) * plotHeight;
          return (
            <g key={`${value}-${index}`}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="trend-gridline" />
              <text x={padding.left - 8} y={y + 4} textAnchor="end" className="trend-axis-label">{numberFormat.format(value)}</text>
            </g>
          );
        })}
        {groups.map((group, index) => {
          const center = padding.left + groupWidth * (index + 0.5);
          const femaleHeight = (group.female / maximum) * plotHeight;
          const maleHeight = (group.male / maximum) * plotHeight;
          const femaleX = center - barWidth - 2;
          const maleX = center + 2;
          const baseline = padding.top + plotHeight;
          return (
            <g key={group.label}>
              <rect x={femaleX} y={baseline - femaleHeight} width={barWidth} height={femaleHeight} rx="3" className="age-bar female-bar">
                <title>{group.label}, female: {numberFormat.format(group.female)}</title>
              </rect>
              <rect x={maleX} y={baseline - maleHeight} width={barWidth} height={maleHeight} rx="3" className="age-bar male-bar">
                <title>{group.label}, male: {numberFormat.format(group.male)}</title>
              </rect>
              <text x={center} y={height - 13} textAnchor="middle" className="age-axis-label">{group.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function MonthlyBreakdown({ months, yearEntered, ready }) {
  const monthRow = (label, key) => (
    <tr key={label} className={key === 'total' ? 'total-row' : ''}>
      <th scope="row">{label}</th>
      {months.map((month) => (
        <td key={`${label}-${month.monthNumber}`}>
          {!ready || !month.entered ? 'Not entered' : numberFormat.format(month[key])}
        </td>
      ))}
      <td className="annual-total-cell">
        {!ready || !yearEntered ? 'Not entered' : numberFormat.format(months.reduce(
          (sum, month) => sum + (month.entered ? month[key] : 0),
          0
        ))}
      </td>
    </tr>
  );

  return (
    <div className="monthly-table-scroll">
      <table className="monthly-table">
        <thead>
          <tr>
            <th scope="col">Month</th>
            {months.map(({ month, monthNumber }) => <th scope="col" key={monthNumber}>{month}</th>)}
            <th scope="col">Annual total*</th>
          </tr>
        </thead>
        <tbody>
          {monthRow('Female', 'female')}
          {monthRow('Male', 'male')}
          {monthRow('Monthly total', 'total')}
        </tbody>
      </table>
      <p className="monthly-table-note">* Annual totals include entered months only. Missing months remain marked “Not entered.”</p>
    </div>
  );
}

function ChartMessage({ children }) {
  return <p className="chart-message">{children}</p>;
}

function MedicalCross() {
  return <svg viewBox="0 0 40 40" focusable="false"><path d="M16 5h8v11h11v8H24v11h-8V24H5v-8h11z" /></svg>;
}

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-13 4h3m3 0h3m-9 3h3" /></svg>;
}

function ClockIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
}

function RefreshIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></svg>;
}

function PeopleIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20v-2a6 6 0 0 1 12 0v2zm13-6a5 5 0 0 1 5 5v1h-4" /></svg>;
}

function FemaleIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8" r="5" /><path d="M12 13v8m-4-4h8" /></svg>;
}

function MaleIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><circle cx="10" cy="14" r="6" /><path d="m14 10 7-7m-6 0h6v6" /></svg>;
}

function DiagnosisIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><rect x="5" y="4" width="14" height="18" rx="2" /><path d="M9 4V2h6v2m-6 7h6m-6 4h6m-6 4h4" /></svg>;
}

function TrendIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M3 18 9 12l4 4 8-9m-6 0h6v6" /></svg>;
}

function SourceIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="12" r="9" /><path d="M12 3v9h9" /></svg>;
}

function AddIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M12 5v14m-7-7h14" /><circle cx="12" cy="12" r="9" /></svg>;
}

function RecordsIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7" /></svg>;
}

function PrintIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M7 8V3h10v5m-10 9H4V9h16v8h-3m-10-3h10v7H7z" /><path d="M17 11h1" /></svg>;
}

function DownloadIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4" /></svg>;
}
