import React, { useMemo, useState } from 'react';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  currentEthiopianReportingPeriod,
  MIN_ETHIOPIAN_REPORTING_YEAR,
} from '../utils/ethiopianCalendar';
import { exportYearlyReportExcel } from '../services/export';
import { exportYearlyReportPdf } from '../services/yearlyReportPdf';
import { DEPARTMENTS } from '../services/departments.mjs';
import './YearlyReport.css';

const AGE_GROUPS = [
  { key: 'below1', label: 'Below 1' },
  { key: 'months12To59', label: '12–59 months' },
  { key: 'years5To14', label: '5–14' },
  { key: 'years15To29', label: '15–29' },
  { key: 'years30To64', label: '30–64' },
  { key: 'years65Plus', label: '65+' },
];
const numberFormat = new Intl.NumberFormat();

export default function YearlyReport() {
  const {
    settings,
    records,
    monthlyDiagnosisCounts,
    generateYearlyReport,
    monthlyDiagnosisCountsStatus,
    monthlyDiagnosisCountsError,
    syncStatus,
    syncError,
    isOnline,
  } = useAdultOpd();
  const [year, setYear] = useState(currentEthiopianReportingPeriod().year);
  const [yearError, setYearError] = useState('');
  const [department, setDepartment] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const report = useMemo(
    () => generateYearlyReport(year, department || undefined),
    [department, generateYearlyReport, year]
  );
  const dataReady = syncStatus === 'ready' && monthlyDiagnosisCountsStatus === 'ready';
  const diagnoses = useMemo(
    () => Object.entries(report.diagnoses)
      .sort((left, right) => right[1].total - left[1].total || left[0].localeCompare(right[0])),
    [report.diagnoses]
  );
  const total = report.yearTotal.total;
  const sourceTotal = report.encounterYearTotal.total + report.aggregate.overall.total;
  const patientShare = sourceTotal ? (report.encounterYearTotal.total / sourceTotal) * 100 : 0;
  const lastUpdated = useMemo(() => {
    const timestamps = [
      ...records.map((record) => record.updatedAt || record.createdAt),
      ...monthlyDiagnosisCounts.map((entry) => entry.updatedAt),
    ].filter(Boolean);
    const latest = timestamps
      .map((value) => new Date(value))
      .filter((date) => Number.isFinite(date.getTime()))
      .sort((left, right) => right.getTime() - left.getTime())[0];
    return latest
      ? latest.toLocaleString('en-ET', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
      : 'Not entered';
  }, [monthlyDiagnosisCounts, records]);

  async function handleExcel() {
    try {
      setExportError('');
      setExporting(true);
      if (!dataReady) throw new Error('Yearly totals are unavailable until facility records finish loading.');
      await exportYearlyReportExcel(report, settings);
    } catch (error) {
      setExportError(error.message || 'The Excel report could not be exported.');
    } finally {
      setExporting(false);
    }
  }

  async function handlePdf() {
    try {
      setExportError('');
      setExporting(true);
      if (!dataReady) throw new Error('Yearly totals are unavailable until facility records finish loading.');
      await exportYearlyReportPdf(report, settings, { department });
    } catch (error) {
      setExportError(error.message || 'The PDF report could not be exported.');
    } finally {
      setExporting(false);
    }
  }

  const display = (value) => dataReady ? numberFormat.format(value) : 'Not entered';
  const facilityName = settings.healthCenterName?.trim() || 'Health Center Name not set';

  return (
    <main className="yearly-report-page">
      <header className="yearly-header">
        <div className="yearly-title">
          <span className="yearly-title-icon" aria-hidden="true"><TrendIcon /></span>
          <div>
            <p className="yearly-eyebrow">FACILITY PERFORMANCE</p>
            <h1>Annual OPD Report</h1>
            <p className="yearly-facility">{facilityName} <span>·</span> {year} E.C.</p>
            <p className="yearly-period">{report.periodRange?.label || 'Reporting period unavailable'}</p>
          </div>
        </div>

        <div className="yearly-controls no-print">
          <label>
            <span>Reporting year</span>
            <input
              type="number"
              min={MIN_ETHIOPIAN_REPORTING_YEAR}
              max="9999"
              value={year}
              disabled={exporting}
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
          <label>
            <span>Department</span>
            <select value={department} onChange={(event) => setDepartment(event.target.value)} disabled={exporting}>
              <option value="">All departments</option>
              {DEPARTMENTS.map(({ id, label }) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <button type="button" className="yearly-button is-primary" onClick={handlePdf} disabled={exporting}>
            <DownloadIcon /> {exporting ? 'Preparing…' : 'Export PDF'}
          </button>
          <button type="button" className="yearly-button is-outline" onClick={handleExcel} disabled={exporting}>
            Excel
          </button>
        </div>
      </header>

      {(syncStatus === 'loading' || monthlyDiagnosisCountsStatus === 'loading') && (
        <p className="yearly-alert" role="status">Loading saved facility data. Report totals are not final yet.</p>
      )}
      {isOnline && syncStatus === 'error' && (
        <p className="yearly-alert is-error" role="alert">
          {syncError || 'Facility records could not be loaded. Missing totals are shown as Not entered.'}
        </p>
      )}
      {isOnline && monthlyDiagnosisCountsStatus === 'error' && (
        <p className="yearly-alert is-error" role="alert">
          Registration-book counts could not be loaded; combined totals are not shown as complete.
          {' '}{monthlyDiagnosisCountsError}
        </p>
      )}
      {exportError && <p className="yearly-alert is-error" role="alert">{exportError}</p>}
      {!report.validation.valid && (
        <p className="yearly-alert is-warning" role="status">{report.validation.warnings.join(' ')}</p>
      )}

      <section className="yearly-kpis" aria-label="Annual summary">
        <MetricCard label="Total encounters" value={display(total)} icon="people" tone="blue" />
        <MetricCard label="Female encounters" value={display(report.yearTotal.female)} icon="female" tone="rose" />
        <MetricCard label="Male encounters" value={display(report.yearTotal.male)} icon="male" tone="sky" />
        <MetricCard
          label="Unique diagnoses"
          value={dataReady ? numberFormat.format(diagnoses.filter(([, entry]) => entry.total > 0).length) : 'Not entered'}
          icon="diagnoses"
          tone="mint"
        />
        <MetricCard
          label="Monthly average"
          value={dataReady ? numberFormat.format(total / 12) : 'Not entered'}
          icon="calendar"
          tone="violet"
        />
      </section>

      <div className="yearly-dashboard-grid">
        <section className="yearly-panel yearly-trend-panel">
          <PanelHeading icon={<TrendIcon />} title="Monthly Performance Trend" />
          <MonthlyTrend data={report.months} ready={dataReady} year={year} />
        </section>

        <section className="yearly-panel yearly-source-panel">
          <PanelHeading icon={<DonutIcon />} title="Source Breakdown" />
          <div className="source-content">
            <div
              className={`source-donut${!dataReady || sourceTotal === 0 ? ' is-empty' : ''}`}
              style={{ '--patient-share': `${patientShare}%` }}
              role="img"
              aria-label={dataReady
                ? `Individual patient records ${numberFormat.format(report.encounterYearTotal.total)}; registration-book entries ${numberFormat.format(report.aggregate.overall.total)}`
                : 'Source totals not entered'}
            >
              <div>
                <strong>{display(sourceTotal)}</strong>
                <span>OPD total</span>
              </div>
            </div>
            <div className="source-legend">
              <SourceItem
                tone="blue"
                label="Individual patient records"
                value={display(report.encounterYearTotal.total)}
                percent={dataReady && sourceTotal ? patientShare : null}
              />
              <SourceItem
                tone="green"
                label="Registration-book entries"
                value={display(report.aggregate.overall.total)}
                percent={dataReady && sourceTotal ? 100 - patientShare : null}
              />
            </div>
          </div>
        </section>

        <section className="yearly-panel yearly-diagnoses-panel">
          <PanelHeading icon={<AwardIcon />} title="Top 10 Diagnoses" />
          <div className="yearly-table-scroll">
            <table className="yearly-table yearly-diagnosis-table">
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Diagnosis code</th>
                  <th scope="col">Diagnosis name</th>
                  <th className="num" scope="col">Annual count</th>
                  <th className="num" scope="col">Percentage</th>
                </tr>
              </thead>
              <tbody>
                {!dataReady ? (
                  <tr><td colSpan="5">Not entered</td></tr>
                ) : diagnoses.length === 0 ? (
                  <tr><td colSpan="5">No diagnoses recorded for this reporting year.</td></tr>
                ) : diagnoses.slice(0, 10).map(([name, diagnosis], index) => (
                  <tr key={`${diagnosis.diagnosisCode}-${name}`}>
                    <td>{index + 1}</td>
                    <td>{diagnosis.diagnosisCode || 'Not entered'}</td>
                    <td>{name}</td>
                    <td className="num">{numberFormat.format(diagnosis.total)}</td>
                    <td className="num">{total ? `${((diagnosis.total / total) * 100).toFixed(1)}%` : 'Not entered'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="yearly-panel yearly-age-panel">
          <PanelHeading icon={<PeopleIcon />} title="Age & Sex Distribution" />
          <AgeSexChart ageGroups={report.ageGroups} ready={dataReady} />
        </section>

        <section className="yearly-panel yearly-monthly-panel">
          <PanelHeading icon={<CalendarIcon />} title="Annual Monthly Breakdown" />
          <div className="yearly-table-scroll">
            <table className="yearly-table yearly-monthly-table">
              <thead>
                <tr>
                  <th scope="col">Sex / Month</th>
                  {report.months.map(({ month }) => <th key={month} className="num" scope="col">{month}</th>)}
                  <th className="num" scope="col">Annual total</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: 'Female', key: 'female' },
                  { label: 'Male', key: 'male' },
                  { label: 'Monthly total', key: 'total', totalRow: true },
                ].map(({ label, key, totalRow }) => (
                  <tr className={totalRow ? 'yearly-total-row' : ''} key={key}>
                    <th scope="row">{label}</th>
                    {report.months.map((month) => (
                      <td className="num" key={month.month}>
                        {dataReady ? numberFormat.format(month[key]) : 'Not entered'}
                      </td>
                    ))}
                    <td className="num yearly-annual-value">
                      {dataReady ? numberFormat.format(report.yearTotal[key]) : 'Not entered'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <footer className="yearly-footer">
        <p className="yearly-updated"><span aria-hidden="true">●</span> Last data updated: <strong>{lastUpdated}</strong></p>
        <div className="yearly-footer-actions no-print">
          <button type="button" className="yearly-button is-outline" onClick={() => window.print()}>
            <PrintIcon /> Print Report
          </button>
          <button type="button" className="yearly-button is-primary" onClick={handlePdf} disabled={exporting}>
            <DownloadIcon /> Download PDF
          </button>
        </div>
      </footer>
    </main>
  );
}

function MetricCard({ label, value, icon, tone }) {
  return (
    <article className={`yearly-metric tone-${tone}`}>
      <span className="yearly-metric-icon" aria-hidden="true"><MetricIcon name={icon} /></span>
      <div>
        <strong className="yearly-metric-value">{value}</strong>
        <span className="yearly-metric-label">{label}</span>
      </div>
    </article>
  );
}

function PanelHeading({ icon, title }) {
  return <h2 className="yearly-panel-heading"><span aria-hidden="true">{icon}</span>{title}</h2>;
}

function SourceItem({ tone, label, value, percent }) {
  return (
    <div className={`source-item source-${tone}`}>
      <span className="source-dot" aria-hidden="true" />
      <span className="source-item-label">{label}</span>
      <strong>{value}</strong>
      <small>{percent === null ? '' : `${percent.toFixed(1)}%`}</small>
    </div>
  );
}

function MonthlyTrend({ data, ready, year }) {
  const width = 820;
  const height = 254;
  const left = 54;
  const right = 18;
  const top = 20;
  const bottom = 40;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maximum = Math.max(1, ...data.map(({ total }) => total));
  const step = Math.pow(10, Math.floor(Math.log10(maximum)));
  const ceiling = Math.ceil(maximum / step) * step || 1;
  const points = data.map((item, index) => ({
    ...item,
    x: left + (plotWidth * index) / (data.length - 1),
    y: top + plotHeight - (item.total / ceiling) * plotHeight,
  }));
  const ticks = Array.from({ length: 5 }, (_, index) => (ceiling / 4) * index);

  return (
    <div className="yearly-chart-scroll">
      <svg className="yearly-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`Monthly OPD totals for Ethiopian year ${year}`}>
        <defs>
          <linearGradient id="yearly-trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#2785f5" stopOpacity=".22" />
            <stop offset="100%" stopColor="#2785f5" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => {
          const y = top + plotHeight - (tick / ceiling) * plotHeight;
          return (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="yearly-chart-gridline" />
              <text x={left - 9} y={y + 4} textAnchor="end" className="yearly-chart-axis-label">
                {numberFormat.format(tick)}
              </text>
            </g>
          );
        })}
        {ready && points.length > 1 && (
          <>
            <path
              d={`M ${points[0].x} ${top + plotHeight} ${points.map(({ x, y }) => `L ${x} ${y}`).join(' ')} L ${points[points.length - 1].x} ${top + plotHeight} Z`}
              fill="url(#yearly-trend-fill)"
            />
            <polyline points={points.map(({ x, y }) => `${x},${y}`).join(' ')} className="yearly-trend-line" />
            {points.map(({ month, total, x, y }) => (
              <g key={month}>
                <circle cx={x} cy={y} r="4" className="yearly-trend-point" />
                <text x={x} y={Math.max(top + 10, y - 10)} textAnchor="middle" className="yearly-trend-value">
                  {numberFormat.format(total)}
                </text>
              </g>
            ))}
          </>
        )}
        {points.map(({ month, x }) => (
          <text key={month} x={x} y={height - 13} textAnchor="middle" className="yearly-chart-month">
            {month}
          </text>
        ))}
        {!ready && <text x={width / 2} y={top + plotHeight / 2} textAnchor="middle" className="yearly-chart-empty">Not entered</text>}
      </svg>
    </div>
  );
}

function AgeSexChart({ ageGroups, ready }) {
  const width = 720;
  const height = 284;
  const left = 45;
  const top = 30;
  const plotHeight = 188;
  const maxValue = Math.max(1, ...AGE_GROUPS.flatMap(({ key }) => [
    ageGroups[key]?.female || 0,
    ageGroups[key]?.male || 0,
  ]));
  const step = Math.pow(10, Math.floor(Math.log10(maxValue)));
  const ceiling = Math.ceil(maxValue / step) * step || 1;
  const groupWidth = (width - left - 12) / AGE_GROUPS.length;
  const ticks = Array.from({ length: 5 }, (_, index) => (ceiling / 4) * index);

  return (
    <div className="yearly-chart-scroll age-chart-scroll">
      <svg className="yearly-age-chart" viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label="Female and male annual encounters by age group">
        {ticks.map((tick) => {
          const y = top + plotHeight - (tick / ceiling) * plotHeight;
          return (
            <g key={tick}>
              <line x1={left} x2={width - 10} y1={y} y2={y} className="yearly-chart-gridline" />
              <text x={left - 8} y={y + 4} textAnchor="end" className="yearly-chart-axis-label">
                {numberFormat.format(tick)}
              </text>
            </g>
          );
        })}
        {AGE_GROUPS.map(({ key, label }, index) => {
          const group = ageGroups[key] || { female: 0, male: 0 };
          const center = left + groupWidth * index + groupWidth / 2;
          const barWidth = 22;
          const femaleHeight = (group.female / ceiling) * plotHeight;
          const maleHeight = (group.male / ceiling) * plotHeight;
          return (
            <g key={key}>
              {ready && (
                <>
                  <rect x={center - barWidth - 3} y={top + plotHeight - femaleHeight} width={barWidth} height={femaleHeight} rx="3" className="yearly-bar-female" />
                  <rect x={center + 3} y={top + plotHeight - maleHeight} width={barWidth} height={maleHeight} rx="3" className="yearly-bar-male" />
                  <text x={center - 14} y={top + plotHeight - femaleHeight - 6} textAnchor="middle" className="yearly-bar-value">
                    {numberFormat.format(group.female)}
                  </text>
                  <text x={center + 14} y={top + plotHeight - maleHeight - 6} textAnchor="middle" className="yearly-bar-value">
                    {numberFormat.format(group.male)}
                  </text>
                </>
              )}
              <text x={center} y={top + plotHeight + 21} textAnchor="middle" className="yearly-age-label">{label}</text>
            </g>
          );
        })}
        {!ready && <text x={width / 2} y={top + plotHeight / 2} textAnchor="middle" className="yearly-chart-empty">Not entered</text>}
      </svg>
      <div className="yearly-chart-legend">
        <span><i className="legend-female" /> Female</span>
        <span><i className="legend-male" /> Male</span>
      </div>
    </div>
  );
}

function TrendIcon() {
  return <svg viewBox="0 0 24 24"><path d="M3 19V9h4v10m3 0V5h4v14m3 0v-7h4v7M2 21h20M3 7l5-3 4 2 7-4m-1 0h3v3" /></svg>;
}

function DonutIcon() {
  return <svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9h-9z" /><path d="M15 3.5A9 9 0 0 1 20.5 9H15z" /></svg>;
}

function AwardIcon() {
  return <svg viewBox="0 0 24 24"><path d="M12 3 14.5 8l5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9L9.5 8z" /><path d="m8 17-1 4 5-2 5 2-1-4" /></svg>;
}

function PeopleIcon() {
  return <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20v-1a6 6 0 0 1 12 0v1zm13-6a5 5 0 0 1 5 5v1h-3" /></svg>;
}

function CalendarIcon() {
  return <svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-13 4h3m3 0h3m-9 3h3" /></svg>;
}

function DownloadIcon() {
  return <svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 19h16" /></svg>;
}

function PrintIcon() {
  return <svg viewBox="0 0 24 24"><path d="M7 8V3h10v5M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><path d="M7 14h10v7H7zm11-3h.01" /></svg>;
}

function MetricIcon({ name }) {
  if (name === 'female') return <svg viewBox="0 0 32 32"><circle cx="16" cy="12" r="8" /><path d="M16 20v9m-5-4h10" /></svg>;
  if (name === 'male') return <svg viewBox="0 0 32 32"><circle cx="13" cy="19" r="8" /><path d="m19 13 8-8m-7 0h7v7" /></svg>;
  if (name === 'diagnoses') return <svg viewBox="0 0 32 32"><path d="M16 4v24m-12-12h24" /><circle cx="16" cy="16" r="12" /></svg>;
  if (name === 'calendar') return <CalendarIcon />;
  return <PeopleIcon />;
}
