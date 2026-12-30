import React, { useMemo, useState } from 'react';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  currentEthiopianReportingPeriod,
  ETHIOPIAN_REPORTING_MONTH_NAMES,
  MIN_ETHIOPIAN_REPORTING_YEAR,
} from '../utils/ethiopianCalendar';
import TallyMarks from '../components/common/TallyMarks';
import HelpHint from '../components/common/HelpHint';
import {
  buildMonthlyIctTallyRows,
  exportMonthlyReportExcel,
  exportMonthlyReportDocx,
  exportMonthlyReportPdf,
  ICT_TALLY_AGE_GROUPS,
  MONTHLY_PDF_COLOR_OPTIONS,
  printMonthlyReport,
} from '../services/export';
import {
  ALL_DEPARTMENTS,
  DEPARTMENTS,
  PDF_DEPARTMENTS,
  departmentLabel,
} from '../services/departments.mjs';
import './Reporting.css';

export default function MonthlyReport() {
  const {
    settings,
    generateMonthlyReport,
    monthlyDiagnosisCountsStatus,
    monthlyDiagnosisCountsError,
    syncStatus,
    syncError,
    isOnline,
  } = useAdultOpd();
  const initialPeriod = currentEthiopianReportingPeriod();
  const [year, setYear] = useState(initialPeriod.year);
  const [yearError, setYearError] = useState('');
  const [month, setMonth] = useState(initialPeriod.month);
  const [exportError, setExportError] = useState('');
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [exportFormat, setExportFormat] = useState('pdf');
  const [department, setDepartment] = useState('');
  const [pdfColorOption, setPdfColorOption] = useState(() => (
    MONTHLY_PDF_COLOR_OPTIONS.find(({ color }) => color === settings.monthlyPdfColor)?.value || 'custom'
  ));
  const [customPdfColor, setCustomPdfColor] = useState(settings.monthlyPdfColor || '#000000');
  const [exportLoading, setExportLoading] = useState(false);
  const report = useMemo(
    () => generateMonthlyReport(year, month, department || undefined),
    [department, generateMonthlyReport, year, month]
  );
  const tallyRows = useMemo(() => buildMonthlyIctTallyRows(report), [report]);
  const pdfColor = pdfColorOption === 'custom'
    ? customPdfColor
    : MONTHLY_PDF_COLOR_OPTIONS.find(({ value }) => value === pdfColorOption)?.color || '#000000';

  async function handleExcel() {
    try {
      setExportError('');
      await exportMonthlyReportExcel(report, settings);
    } catch (error) {
      setExportError(error.message || 'Excel export is unavailable until the export library is installed.');
    }
  }

  function openExportDialog() {
    setExportError('');
    setExportFormat('pdf');
    const savedColor = settings.monthlyPdfColor || '#000000';
    const savedOption = MONTHLY_PDF_COLOR_OPTIONS.find(({ color }) => color === savedColor);
    setPdfColorOption(savedOption?.value || 'custom');
    setCustomPdfColor(savedColor);
    setShowExportDialog(true);
  }

  async function handleExport() {
    try {
      setExportError('');
      setExportLoading(true);
      if (exportFormat === 'pdf') {
        await exportMonthlyReportPdf(report, settings, pdfColor);
      } else {
        await exportMonthlyReportDocx(report, settings);
      }
      setShowExportDialog(false);
    } catch (error) {
      setExportError(error.message || 'The report could not be exported.');
    } finally {
      setExportLoading(false);
    }
  }

  return (
    <div className="aopd-page">
      <div className="aopd-toolbar no-print">
        <div>
          <h2>Monthly report</h2>
          <p>ICT tally sheet by sex and age group for an Ethiopian month.</p>
          <HelpHint label="Reporting period">Choose the Ethiopian year and month. The sheet combines eligible individual encounters and Ethiopian registration-book counts for that period.</HelpHint>
        </div>
        <div className="aopd-filters">
          <label>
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
            />
          </label>
          <label>
            Ethiopian month
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {ETHIOPIAN_REPORTING_MONTH_NAMES.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Department
            <select
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              disabled={exportLoading}
              aria-label="Monthly report department"
            >
              <option value="">All departments</option>
              <option value={ALL_DEPARTMENTS}>All classified departments</option>
              {DEPARTMENTS.map(({ id, label }) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <button type="button" className="aopd-btn secondary" onClick={handleExcel}>
            Excel
          </button>
          <button type="button" className="aopd-btn secondary" onClick={openExportDialog}>
            Export report
          </button>
          <button type="button" className="aopd-btn" onClick={printMonthlyReport}>
            Print
          </button>
        </div>
      </div>
      {yearError && <p className="aopd-error no-print" role="alert">{yearError}</p>}

      {(syncStatus === 'loading' || monthlyDiagnosisCountsStatus === 'loading') && (
        <p className="aopd-alert no-print" role="status">Loading facility records. This report is not final yet.</p>
      )}
      {isOnline && syncStatus === 'error' && (
        <p className="aopd-alert no-print" role="alert">{syncError || 'Facility records could not be loaded.'}</p>
      )}
      {exportError && <p className="aopd-error no-print">{exportError}</p>}
      {isOnline && monthlyDiagnosisCountsStatus === 'error' && (
        <p className="aopd-error no-print" role="alert">
          The patient report is available, but registration-book counts could not load: {monthlyDiagnosisCountsError}
          {' '}Review and apply <code>supabase/migrations/20261024_monthly_diagnosis_counts.sql</code> in Supabase SQL Editor, then reload.
        </p>
      )}
      {!report.validation.valid && (
        <div className="aopd-alert no-print">
          Calculation warning: {report.validation.warnings.join(' ')}
        </div>
      )}

      {showExportDialog && (
        <div className="aopd-modal" onClick={() => !exportLoading && setShowExportDialog(false)}>
          <section
            className="aopd-modal-card aopd-export-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="aopd-monthly-export-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="aopd-export-dialog-heading">
              <h3 id="aopd-monthly-export-title">Export monthly report</h3>
              <button
                type="button"
                className="aopd-btn secondary"
                aria-label="Close export options"
                onClick={() => setShowExportDialog(false)}
                disabled={exportLoading}
              >
                Close
              </button>
            </div>
            {exportError && <p className="aopd-error" role="alert">{exportError}</p>}

            {exportFormat === 'pdf' && (
              <fieldset className="aopd-export-fieldset">
                <legend>Department</legend>
                <label className="aopd-export-department-option">
                  Select department
                  <select
                    value={department}
                    onChange={(event) => setDepartment(event.target.value)}
                    aria-label="Monthly report department"
                  >
                    <option value="">All departments</option>
                    {PDF_DEPARTMENTS.map(({ id, label }) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                </label>
                {department && (
                  <p className="aopd-export-department-note">
                    This report will include {department === ALL_DEPARTMENTS
                      ? 'encounters and registration-book counts from all classified departments'
                      : `${departmentLabel(department)} encounters and registration-book counts`}.
                  </p>
                )}
                {!department && (
                  <p className="aopd-export-department-note">
                    This report includes all encounters and registration-book counts, including records without a department.
                  </p>
                )}
              </fieldset>
            )}

            <fieldset className="aopd-export-fieldset">
              <legend>Report format</legend>
              <label className="aopd-export-format-option">
                <input
                  type="radio"
                  name="monthly-export-format"
                  value="pdf"
                  checked={exportFormat === 'pdf'}
                  onChange={() => setExportFormat('pdf')}
                />
                PDF (.pdf)
              </label>
              <label className="aopd-export-format-option">
                <input
                  type="radio"
                  name="monthly-export-format"
                  value="docx"
                  checked={exportFormat === 'docx'}
                  onChange={() => setExportFormat('docx')}
                />
                Word Document (.docx)
              </label>
            </fieldset>

            {exportFormat === 'pdf' && (
              <fieldset className="aopd-export-fieldset">
                <legend>PDF color</legend>
                <div className="aopd-export-color-options">
                  {MONTHLY_PDF_COLOR_OPTIONS.filter(({ value }) => value !== 'custom').map((option) => (
                    <label className="aopd-export-color-option" key={option.value}>
                      <input
                        type="radio"
                        name="monthly-pdf-color"
                        value={option.value}
                        checked={pdfColorOption === option.value}
                        onChange={() => setPdfColorOption(option.value)}
                      />
                      <span className="aopd-export-color-swatch" style={{ '--export-swatch': option.color }}>
                        {option.label}{option.value === 'black' ? ' (default)' : ''}
                      </span>
                    </label>
                  ))}
                  <label className="aopd-export-color-option aopd-export-custom-option">
                    <input
                      type="radio"
                      name="monthly-pdf-color"
                      value="custom"
                      checked={pdfColorOption === 'custom'}
                      onChange={() => setPdfColorOption('custom')}
                    />
                    <span className="aopd-export-color-swatch" style={{ '--export-swatch': customPdfColor }}>
                      Custom Color
                    </span>
                    <input
                      type="color"
                      aria-label="Choose custom PDF color"
                      value={customPdfColor}
                      onChange={(event) => {
                        setCustomPdfColor(event.target.value);
                        setPdfColorOption('custom');
                      }}
                    />
                  </label>
                </div>
                <div className="aopd-export-preview" aria-live="polite">
                  <span>Selected color preview</span>
                  <div className="aopd-export-preview-sample" style={{ '--export-preview': pdfColor }}>
                    <strong>{department
                      ? `${departmentLabel(department)} – ICT TALLY SHEET`
                      : 'OPD – ICT TALLY SHEET'}</strong>
                    <span>MALE　 FEMALE　 TOTAL COUNT</span>
                    <span>||||/　 12　 ─────────</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="aopd-btn secondary"
                  onClick={() => setPdfColorOption('black')}
                >
                  Restore Original Black
                </button>
              </fieldset>
            )}

            <div className="aopd-export-dialog-actions">
              <button
                type="button"
                className="aopd-btn secondary"
                onClick={() => setShowExportDialog(false)}
                disabled={exportLoading}
              >
                Cancel
              </button>
              <button
                type="button"
                className="aopd-btn"
                onClick={handleExport}
                disabled={exportLoading}
              >
                {exportLoading
                  ? 'Generating…'
                  : `Generate / Download ${exportFormat === 'pdf' ? 'PDF' : 'Word Document'}`}
              </button>
            </div>
          </section>
        </div>
      )}

      <article className="aopd-report">
        <header className="aopd-report-header aopd-ict-header">
          <h2>{report.department
            ? `${departmentLabel(report.department)} – ICT TALLY SHEET`
            : 'OPD – ICT TALLY SHEET'}</h2>
          <h3>{settings.healthCenterName || 'Health Center Name not set'}</h3>
          <p>
            {[settings.region && `Region: ${settings.region}`, settings.zone && `Zone: ${settings.zone}`, settings.woreda && `Woreda: ${settings.woreda}`]
              .filter(Boolean)
              .join('  ·  ')}
          </p>
          <div className="aopd-ict-period">
            <span>Year: {report.year}</span>
            <span>Month: {report.month.toUpperCase()}</span>
            <span>Reporting dates: {report.periodRange?.label || '—'}</span>
          </div>
        </header>

        <section className="aopd-ict-table-wrap" aria-label="Monthly ICT tally">
          <table className="aopd-ict-table">
            <colgroup>
              <col className="aopd-ict-diagnosis-column" />
              {Array.from({ length: ICT_TALLY_AGE_GROUPS.length * 2 }, (_, index) => (
                <React.Fragment key={index}>
                  <col className="aopd-ict-tally-column" />
                  <col className="aopd-ict-count-column" />
                </React.Fragment>
              ))}
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={3} className="aopd-ict-diagnosis">
                  DIAGNOSIS
                  <br />
                  Code / Name
                </th>
                <th colSpan={ICT_TALLY_AGE_GROUPS.length * 2}>MALE</th>
                <th colSpan={ICT_TALLY_AGE_GROUPS.length * 2}>FEMALE</th>
              </tr>
              <tr>
                {[...ICT_TALLY_AGE_GROUPS, ...ICT_TALLY_AGE_GROUPS].map(({ label }, index) => (
                  <th key={`${index}-${label}`} colSpan={2}>
                    {label}
                  </th>
                ))}
              </tr>
              <tr>
                {Array.from({ length: ICT_TALLY_AGE_GROUPS.length * 2 }, (_, groupIndex) => (
                  <React.Fragment key={groupIndex}>
                    <th>Tally</th>
                    <th>Count</th>
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {tallyRows.map(({ code, name, counts, hasAggregate }) => (
                <tr key={`${code}-${name}`}>
                  <td
                    className="aopd-ict-diagnosis"
                    title={hasAggregate
                      ? 'This row includes monthly registration-book aggregate counts.'
                      : undefined}
                  >
                    {code ? (
                      <>
                        <strong>{code}</strong>
                        <br />
                        {name}{hasAggregate && <sup aria-label="Includes aggregate counts">*</sup>}
                      </>
                    ) : <>{name}{hasAggregate && <sup aria-label="Includes aggregate counts">*</sup>}</>}
                  </td>
                  {counts.map(({ male }, index) => (
                    <React.Fragment key={index}>
                      <td className="aopd-ict-tally"><TallyMarks count={male} /></td>
                      <td className="aopd-ict-count">{male || ''}</td>
                    </React.Fragment>
                  ))}
                  {counts.map(({ female }, index) => (
                    <React.Fragment key={`female-${index}`}>
                      <td className="aopd-ict-tally"><TallyMarks count={female} /></td>
                      <td className="aopd-ict-count">{female || ''}</td>
                    </React.Fragment>
                  ))}
                </tr>
              ))}
              {tallyRows.length === 0 && (
                <tr>
                  <td colSpan={1 + ICT_TALLY_AGE_GROUPS.length * 4}>
                    No OPD diagnoses were recorded for this month.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {tallyRows.some((row) => row.hasAggregate) && (
            <p className="aopd-aggregate-source-note">
              * Includes registration-book aggregate counts combined with individual encounters.
            </p>
          )}
        </section>

        {(settings.responsiblePersonName || settings.position) && (
          <footer className="aopd-signoff">
            {settings.responsiblePersonName && <p>Prepared by: {settings.responsiblePersonName}</p>}
            {settings.position && <p>Position: {settings.position}</p>}
          </footer>
        )}
      </article>

    </div>
  );
}
