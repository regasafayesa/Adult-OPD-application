import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  currentEthiopianReportingPeriod,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
} from '../utils/ethiopianCalendar';
import './Dashboard.css';

const AGE_METRICS = [
  { key: 'below1', label: 'Below 1 year', icon: 'infant', tone: 'amber' },
  { key: 'months12To59', label: '12–59 months', icon: 'child', tone: 'teal' },
  { key: 'years5To14', label: '5–14 years', icon: 'youth', tone: 'blue' },
  { key: 'years15To29', label: '15–29 years', icon: 'adult', tone: 'violet' },
  { key: 'years30To64', label: '30–64 years', icon: 'adult', tone: 'cyan' },
  { key: 'years65Plus', label: '65 years and above', icon: 'senior', tone: 'green' },
];

const numberFormat = new Intl.NumberFormat();

export default function Dashboard() {
  const {
    settings,
    generateDashboardStats,
    refreshDashboardData,
    hasDemoRecords,
    loadDemoData,
    clearDemoData,
    canManageFacility,
    canWriteEncounters,
    monthlyDiagnosisCountsStatus,
    monthlyDiagnosisCountsError,
    syncStatus,
    syncError,
    isOnline,
  } = useAdultOpd();
  const initialPeriod = currentEthiopianReportingPeriod();
  const [year, setYear] = useState(initialPeriod.year);
  const [month, setMonth] = useState(initialPeriod.month);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());
  const totalsReady = syncStatus === 'ready' && monthlyDiagnosisCountsStatus !== 'loading';
  const stats = useMemo(() => generateDashboardStats(year, month), [generateDashboardStats, year, month]);
  const { monthly, yearly } = stats;
  const combined = monthly.combined;
  const total = combined.overall.total;
  const male = combined.overall.male;
  const female = combined.overall.female;
  const facilityName = settings.healthCenterName?.trim() || 'Buta Bedaso Health Center';
  const updatedLabel = lastUpdated.toLocaleString('en-ET', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  useEffect(() => {
    if (totalsReady) setLastUpdated(new Date());
  }, [totalsReady]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await refreshDashboardData();
      if (syncStatus === 'ready') setLastUpdated(new Date());
    } finally {
      setRefreshing(false);
    }
  }

  async function onRefreshClick() {
    try {
      await handleRefresh();
    } catch {
      // The context publishes the sync error for the dashboard alert.
    }
  }

  const ageMaximum = Math.max(...AGE_METRICS.map(({ key }) => combined.ageGroups[key].total), 1);
  const trendMaximum = Math.max(...yearly.months.map((item) => item.total), 1);
  const activityMaximum = Math.max(...stats.dailyActivity.map((item) => item.total), 1);
  const diagnosisRows = combined.diagnoses.slice(0, 10);
  const sourceTotal = monthly.overall.total + monthly.aggregate.overall.total;
  const encounterShare = sourceTotal ? (monthly.overall.total / sourceTotal) * 100 : 0;
  const aggregateShare = sourceTotal ? (monthly.aggregate.overall.total / sourceTotal) * 100 : 0;
  const femaleShare = total ? (female / total) * 100 : 0;
  const maleShare = total ? (male / total) * 100 : 0;
  const monthDate = monthly.periodRange?.label || 'Reporting period unavailable';

  return (
    <main className="aopd-page aopd-dashboard">
      <header className="dashboard-header">
        <div className="dashboard-brand">
          <div className="dashboard-mark" aria-hidden="true"><MedicalCross /></div>
          <div>
            <p className="dashboard-eyebrow">OPD MONTHLY REPORTING SYSTEM</p>
            <h1>OPD Analytics Dashboard</h1>
            <p className="dashboard-facility">{facilityName}</p>
          </div>
        </div>

        <div className="dashboard-header-controls">
          <label className="dashboard-field">
            Ethiopian year
            <input
              type="number"
              min="2"
              max="9999"
              value={year}
              onChange={(event) => setYear(Number(event.target.value))}
            />
          </label>
          <label className="dashboard-field dashboard-month-field">
            Ethiopian month
            <select value={month} onChange={(event) => setMonth(Number(event.target.value))}>
              {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>{name}</option>
              ))}
            </select>
          </label>
          <div className="dashboard-period" aria-live="polite">
            <span className="dashboard-period-icon"><CalendarIcon /></span>
            <span>
              <span className="dashboard-period-label">Reporting period</span>
              <strong>{monthDate}, {year}</strong>
            </span>
          </div>
          <div className="dashboard-updated">
            <span className={`dashboard-status-dot ${isOnline ? '' : 'is-offline'}`} />
            <span><strong>Last updated</strong><small>{updatedLabel}</small></span>
          </div>
          <button
            className="dashboard-refresh"
            type="button"
            onClick={onRefreshClick}
            disabled={refreshing}
            aria-label="Refresh dashboard data"
          >
            <RefreshIcon /> {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
          {canWriteEncounters && (
            <Link className="dashboard-new-encounter" to="/adult-opd/entry">
              <span aria-hidden="true">+</span> New encounter
            </Link>
          )}
        </div>
      </header>

      {(syncStatus === 'loading' || monthlyDiagnosisCountsStatus === 'loading') && (
        <p className="dashboard-alert is-loading" role="status">Loading facility records. Totals are not final yet.</p>
      )}
      {isOnline && syncStatus === 'error' && (
        <p className="dashboard-alert is-error" role="alert">
          {syncError || 'Facility records could not be loaded. Totals are not shown as zero.'}
        </p>
      )}
      {isOnline && monthlyDiagnosisCountsStatus === 'error' && (
        <p className="dashboard-alert is-error" role="alert">
          Registration-book counts could not be loaded. Combined totals currently include individual encounters only.
          {' '}{monthlyDiagnosisCountsError} Review and apply
          {' '}<code>supabase/migrations/20261024_monthly_diagnosis_counts.sql</code> in Supabase SQL Editor if the problem persists.
        </p>
      )}
      {!isOnline && (
        <p className="dashboard-alert is-warning" role="status">
          You are offline. Showing the most recently available facility data.
        </p>
      )}

      <section className="dashboard-metrics" aria-label="OPD statistics">
        <MetricCard
          label="Total OPD cases"
          value={totalsReady ? total : '…'}
          detail={totalsReady ? 'Combined reporting total' : 'Waiting for records'}
          icon="total"
          tone="navy"
          featured
        />
        <MetricCard
          label="Male cases"
          value={totalsReady ? male : '…'}
          detail={totalsReady ? `${maleShare.toFixed(1)}% of total` : ' '}
          icon="male"
          tone="teal"
          featured
        />
        <MetricCard
          label="Female cases"
          value={totalsReady ? female : '…'}
          detail={totalsReady ? `${femaleShare.toFixed(1)}% of total` : ' '}
          icon="female"
          tone="violet"
          featured
        />
        {AGE_METRICS.map((metric) => (
          <MetricCard
            key={metric.key}
            label={metric.label}
            value={totalsReady ? combined.ageGroups[metric.key].total : '…'}
            detail={totalsReady && total ? `${((combined.ageGroups[metric.key].total / total) * 100).toFixed(1)}% of total` : ' '}
            icon={metric.icon}
            tone={metric.tone}
          />
        ))}
      </section>

      {totalsReady && monthlyDiagnosisCountsStatus === 'ready' && total === 0 && (
        <p className="dashboard-empty-banner">No individual encounters or registration-book counts were recorded for this reporting period.</p>
      )}

      <section className="dashboard-analytics-grid" aria-label="OPD analytics">
        {canManageFacility && <article className="dashboard-panel age-panel">
          <PanelHeading icon={<BarsIcon />} title="Patient age-group distribution" subtitle="Cases by age group" />
          <div className="age-chart">
            {AGE_METRICS.map(({ key, label }) => {
              const value = combined.ageGroups[key].total;
              const percent = total ? (value / total) * 100 : 0;
              return (
                <div className="age-row" key={key}>
                  <span className="age-label">{label}</span>
                  <div
                    className="age-track"
                    role="img"
                    aria-label={`${label}: ${numberFormat.format(value)} cases`}
                  >
                    <span style={{ width: `${(value / ageMaximum) * 100}%` }} />
                  </div>
                  <strong>{totalsReady ? numberFormat.format(value) : '…'}</strong>
                  <small>{totalsReady ? `${percent.toFixed(1)}%` : ' '}</small>
                </div>
              );
            })}
          </div>
        </article>}

        <article className="dashboard-panel sex-panel">
          <PanelHeading icon={<UsersIcon />} title="Male vs female distribution" subtitle="Combined cases by sex" />
          <div className="donut-layout">
            <div
              className={`dashboard-donut sex-donut${total === 0 ? ' is-empty' : ''}`}
              style={{ '--male-share': `${maleShare}%` }}
              role="img"
              aria-label={`Male ${numberFormat.format(male)} cases, female ${numberFormat.format(female)} cases`}
            >
              <div className="donut-center">
                <strong>{totalsReady ? numberFormat.format(total) : '…'}</strong>
                <span>Total cases</span>
              </div>
            </div>
            <div className="donut-legend">
              <LegendItem tone="blue" label="Male" value={male} percent={maleShare} ready={totalsReady} />
              <LegendItem tone="violet" label="Female" value={female} percent={femaleShare} ready={totalsReady} />
            </div>
          </div>
        </article>

        <article className="dashboard-panel diagnoses-panel">
          <PanelHeading icon={<ClipboardIcon />} title="Top 10 OPD diagnoses" subtitle="Ranked by combined case count" />
          {!totalsReady ? (
            <ChartMessage>Loading diagnosis totals…</ChartMessage>
          ) : diagnosisRows.length === 0 ? (
            <ChartMessage>No diagnoses were recorded for this reporting period.</ChartMessage>
          ) : (
            <div className="diagnosis-table-wrap">
              <table className="diagnosis-table">
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Code</th><th scope="col">Diagnosis</th><th scope="col">Cases</th><th scope="col">Share</th></tr>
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

        <article className="dashboard-panel trend-panel">
          <PanelHeading icon={<TrendIcon />} title={`Monthly OPD trend (${year})`} subtitle="Combined cases across the Ethiopian reporting year" />
          <MonthlyTrend data={yearly.months} maximum={trendMaximum} selectedMonth={Number(month)} year={year} ready={totalsReady} />
        </article>

        <article className="dashboard-panel activity-panel">
          <PanelHeading icon={<CalendarIcon />} title="Daily patient activity" subtitle="Individual encounters in this reporting period" />
          <DailyActivity data={stats.dailyActivity} maximum={activityMaximum} ready={totalsReady} />
          <p className="chart-footnote">Registration-book summaries are monthly totals and are not apportioned across days.</p>
        </article>

        <article className="dashboard-panel source-panel">
          <PanelHeading icon={<DatabaseIcon />} title="Data source summary" subtitle="No records are counted twice" />
          <div className="donut-layout source-layout">
            <div
              className={`dashboard-donut source-donut${sourceTotal === 0 ? ' is-empty' : ''}`}
              style={{ '--encounter-share': `${encounterShare}%` }}
              role="img"
              aria-label={`Individual encounters ${numberFormat.format(monthly.overall.total)}, registration-book counts ${numberFormat.format(monthly.aggregate.overall.total)}`}
            >
              <div className="donut-center">
                <strong>{totalsReady ? numberFormat.format(total) : '…'}</strong>
                <span>Combined</span>
              </div>
            </div>
            <div className="donut-legend">
              <LegendItem tone="green" label="Individual encounters" value={monthly.overall.total} percent={encounterShare} ready={totalsReady} />
              <LegendItem tone="blue" label="Registration-book counts" value={monthly.aggregate.overall.total} percent={aggregateShare} ready={totalsReady} />
            </div>
          </div>
        </article>
      </section>

      <section className="dashboard-demo-tools" aria-label="Demo data">
        <span>{hasDemoRecords ? 'Demo data is currently loaded.' : 'Need sample records to explore the dashboard?'}</span>
        {hasDemoRecords ? (
          <button type="button" onClick={clearDemoData}>Clear demo data</button>
        ) : (
          <button type="button" onClick={loadDemoData}>Load labelled demo data</button>
        )}
      </section>
    </main>
  );
}

function MetricCard({ label, value, detail, icon, tone, featured = false }) {
  return (
    <article className={`metric-card tone-${tone}${featured ? ' is-featured' : ''}`}>
      <span className="metric-icon" aria-hidden="true"><MetricIcon name={icon} /></span>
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

function LegendItem({ tone, label, value, percent, ready }) {
  return (
    <div className="legend-item">
      <span className={`legend-dot ${tone}`} />
      <span className="legend-copy"><span>{label}</span><strong>{ready ? numberFormat.format(value) : '…'} <small>{ready ? `${percent.toFixed(1)}%` : ''}</small></strong></span>
    </div>
  );
}

function MonthlyTrend({ data, maximum, selectedMonth, year, ready }) {
  const chartWidth = 720;
  const chartHeight = 210;
  const padding = { top: 16, right: 12, bottom: 36, left: 36 };
  const innerWidth = chartWidth - padding.left - padding.right;
  const innerHeight = chartHeight - padding.top - padding.bottom;
  const points = data.map((item, index) => ({
    ...item,
    x: padding.left + (index * innerWidth) / Math.max(data.length - 1, 1),
    y: padding.top + innerHeight - (item.total / maximum) * innerHeight,
  }));
  const linePath = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1]?.x || 0} ${padding.top + innerHeight} L ${points[0]?.x || 0} ${padding.top + innerHeight} Z`;
  const gridValues = [0, 0.5, 1].map((fraction) => Math.round(maximum * fraction));

  return (
    <div className="trend-chart">
      {!ready && <ChartMessage>Loading trend data…</ChartMessage>}
      {ready && (
        <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} role="img" aria-label={`Monthly OPD case trend for Ethiopian year ${year}`}>
          <defs>
            <linearGradient id="dashboard-trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#2d83dd" stopOpacity=".24" />
              <stop offset="100%" stopColor="#2d83dd" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {gridValues.map((value, index) => {
            const y = padding.top + innerHeight - (index / 2) * innerHeight;
            return <g key={value}><line x1={padding.left} x2={chartWidth - padding.right} y1={y} y2={y} className="trend-gridline" /><text x={padding.left - 8} y={y + 4} textAnchor="end" className="trend-axis-label">{numberFormat.format(value)}</text></g>;
          })}
          <path d={areaPath} fill="url(#dashboard-trend-fill)" />
          <path d={linePath} className="trend-line" />
          {points.map((point, index) => (
            <g key={point.monthNumber}>
              <circle cx={point.x} cy={point.y} r={point.monthNumber === selectedMonth ? 6 : 4} className={point.monthNumber === selectedMonth ? 'trend-point is-selected' : 'trend-point'}>
                <title>{ETHIOPIAN_REPORTING_MONTH_NAMES[index]}: {numberFormat.format(point.total)} cases</title>
              </circle>
              <text x={point.x} y={chartHeight - 10} textAnchor="middle" className={point.monthNumber === selectedMonth ? 'trend-month is-selected' : 'trend-month'}>
                {ETHIOPIAN_REPORTING_MONTH_NAMES[index].slice(0, 3)}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

function DailyActivity({ data, maximum, ready }) {
  return (
    <div className="daily-chart" aria-label="Daily encounter counts">
      {!ready && <ChartMessage>Loading daily activity…</ChartMessage>}
      {ready && data.map((day) => (
        <div className="daily-column" key={day.date} title={`${day.label}: ${numberFormat.format(day.total)} encounters`}>
          <strong>{day.total || ''}</strong>
          <span className="daily-bar" style={{ height: `${day.total ? Math.max((day.total / maximum) * 100, 3) : 0}%` }} />
          {(day.day === 1 || day.day === 21 || day.day % 5 === 0) && <small>{day.day}</small>}
        </div>
      ))}
    </div>
  );
}

function ChartMessage({ children }) {
  return <p className="chart-message">{children}</p>;
}

function MedicalCross() {
  return <svg viewBox="0 0 40 40" focusable="false"><path d="M16 5h8v11h11v8H24v11h-8V24H5v-8h11z" /></svg>;
}

function MetricIcon({ name }) {
  if (name === 'male') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="13" cy="19" r="8" /><path d="M19 13 27 5m-7 0h7v7" /></svg>;
  if (name === 'female') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="16" cy="12" r="8" /><path d="M16 20v9m-5-4h10" /></svg>;
  if (name === 'infant') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="16" cy="9" r="5" /><path d="M9 29c0-7 2-12 7-12s7 5 7 12M9 22l-5 4m19-4 5 4" /></svg>;
  if (name === 'senior') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="13" cy="6" r="3" /><path d="m12 11-2 8 5 3-1 8m-3-11-5 7m7-7 5 4m-1-12 5 3 3 6" /></svg>;
  if (name === 'youth') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="16" cy="6" r="3" /><path d="m13 11-3 9 4 2-1 8m6-19 3 9-4 2 1 8M9 15l-4 7m18-7 4 7" /></svg>;
  if (name === 'child') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="16" cy="7" r="4" /><path d="M16 12v10m-6-5h12m-9 5-2 7m8-7 2 7" /></svg>;
  if (name === 'adult') return <svg viewBox="0 0 32 32" focusable="false"><circle cx="16" cy="6" r="3" /><path d="M16 10v12m-6-7h12m-9 7-2 9m8-9 2 9" /></svg>;
  return <svg viewBox="0 0 32 32" focusable="false"><circle cx="10" cy="11" r="4" /><circle cx="22" cy="11" r="4" /><path d="M2 27c0-6 2-9 8-9s8 3 8 9m-2 0c0-6 2-9 8-9s8 3 8 9" /></svg>;
}

function CalendarIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-13 4h3m3 0h3m-9 3h3" /></svg>;
}

function RefreshIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></svg>;
}

function BarsIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M4 20V11h4v9m4 0V5h4v15m4 0v-7h4v7M2 21h22" /></svg>;
}

function UsersIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20v-2a6 6 0 0 1 12 0v2zm13-6a5 5 0 0 1 5 5v1h-4" /></svg>;
}

function ClipboardIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><rect x="5" y="4" width="14" height="18" rx="2" /><path d="M9 4V2h6v2m-6 6h6m-6 4h6m-6 4h4" /></svg>;
}

function TrendIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><path d="M3 18 9 12l4 4 8-9m-6 0h6v6" /></svg>;
}

function DatabaseIcon() {
  return <svg viewBox="0 0 24 24" focusable="false"><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>;
}
