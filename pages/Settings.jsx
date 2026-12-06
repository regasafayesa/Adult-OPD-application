import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  Database,
  FileCog,
  Info,
  Palette,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useAdultOpd } from '../context/AdultOpdContext';
import { readLegacyLocalData } from '../services/storage';
import { MONTHLY_PDF_COLOR_OPTIONS } from '../services/export';
import { setFacilityDeletePassword } from '../services/supabaseData';
import './Settings.css';

const SETTINGS_SECTIONS = [
  { id: 'facility-information', label: 'Facility information', icon: Building2 },
  { id: 'reporting-configuration', label: 'Reporting configuration', icon: SlidersHorizontal },
  { id: 'ethiopian-calendar', label: 'Ethiopian calendar', icon: CalendarDays },
  { id: 'report-customization', label: 'Report & PDF customization', icon: FileCog },
  { id: 'user-management', label: 'User & role management', icon: Users },
  { id: 'database-backup', label: 'Database & backup', icon: Database },
  { id: 'diagnosis-catalog', label: 'Diagnosis catalog', icon: ScanSearch },
  { id: 'appearance-preferences', label: 'Appearance & preferences', icon: Palette },
  { id: 'security-access', label: 'Security & access', icon: ShieldCheck },
  { id: 'about-application', label: 'About the application', icon: Info },
];

export default function Settings() {
  const {
    settings,
    diagnoses,
    facilityId,
    role,
    canManageFacility,
    updateSettings,
    saveSettings,
    loadDemoData,
    clearDemoData,
    clearAllRecords,
    hasDemoRecords,
    isCloud,
    settingsSyncStatus,
    migrateLegacyData,
  } = useAdultOpd();
  const [legacyData, setLegacyData] = useState(null);
  const [legacyError, setLegacyError] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importError, setImportError] = useState('');
  const [recordActionBusy, setRecordActionBusy] = useState(false);
  const [recordActionMessage, setRecordActionMessage] = useState('');
  const [recordActionIsError, setRecordActionIsError] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePasswordConfirmation, setDeletePasswordConfirmation] = useState('');
  const [deletePasswordSaving, setDeletePasswordSaving] = useState(false);
  const [deletePasswordMessage, setDeletePasswordMessage] = useState('');
  const [deletePasswordIsError, setDeletePasswordIsError] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  useEffect(() => {
    try {
      setLegacyData(readLegacyLocalData());
    } catch (error) {
      setLegacyError(error.message || 'Could not inspect existing browser data.');
    }
  }, []);

  function handleChange(event) {
    const { name, value } = event.target;
    updateSettings({ [name]: name === 'reportingYear' ? Number(value) : value });
  }

  async function handleSaveSettings(event) {
    event.preventDefault();
    setSettingsError('');
    const result = await saveSettings();
    if (!result.ok) setSettingsError(result.error || 'Settings could not be saved.');
  }

  async function handleImportLegacyData() {
    if (!window.confirm(
      'Copy this browser’s existing encounters, diagnoses, and blank cloud settings into the signed-in facility? Existing browser data will not be erased. Patient data will be sent to the cloud.'
    )) return;

    setImportBusy(true);
    setImportError('');
    setImportResult(null);
    const response = await migrateLegacyData();
    setImportBusy(false);
    if (!response.ok) {
      setImportError(response.error);
      return;
    }
    setImportResult(response.result);
  }

  async function handleRecordAction(action, successMessage, requiresDeletePassword = false) {
    let password;
    if (requiresDeletePassword && isCloud) {
      password = window.prompt('Enter the facility encounter delete password.');
      if (password === null) return;
      if (!password) {
        setRecordActionMessage('Enter the facility encounter delete password to continue.');
        setRecordActionIsError(true);
        return;
      }
    }
    setRecordActionBusy(true);
    setRecordActionMessage('');
    try {
      const result = await action(password);
      if (!result.ok) {
        setRecordActionMessage(result.error);
        setRecordActionIsError(true);
      } else {
        setRecordActionMessage(result.refreshError
          ? `${successMessage} The data was saved, but the latest facility records could not be reloaded.`
          : successMessage);
        setRecordActionIsError(Boolean(result.refreshError));
      }
    } catch (error) {
      setRecordActionMessage(error.message || 'The facility action failed.');
      setRecordActionIsError(true);
    } finally {
      setRecordActionBusy(false);
    }
  }

  async function handleSaveDeletePassword(event) {
    event.preventDefault();
    setDeletePasswordMessage('');
    if (deletePassword !== deletePasswordConfirmation) {
      setDeletePasswordMessage('The delete passwords do not match.');
      setDeletePasswordIsError(true);
      return;
    }
    setDeletePasswordSaving(true);
    try {
      await setFacilityDeletePassword(facilityId, deletePassword);
      setDeletePasswordMessage('The facility encounter delete password was saved.');
      setDeletePasswordIsError(false);
      setDeletePassword('');
      setDeletePasswordConfirmation('');
    } catch (error) {
      setDeletePasswordMessage(error.message || 'The facility encounter delete password could not be saved.');
      setDeletePasswordIsError(true);
    } finally {
      setDeletePasswordSaving(false);
    }
  }

  const legacyItemCount = legacyData
    ? legacyData.records.length + legacyData.diagnoses.length
      + Object.values(legacyData.settings).filter((value) => String(value || '').trim()).length
    : 0;
  const importDetails = importResult
    ? [...importResult.diagnoses.details, ...importResult.records.details]
    : [];
  const pdfColor = settings.monthlyPdfColor || '#000000';
  const selectedPreset = MONTHLY_PDF_COLOR_OPTIONS.find(({ color }) => color === pdfColor)?.value;
  const canSaveSettings = settingsSyncStatus === 'dirty' || settingsSyncStatus === 'error';

  return (
    <div className="aopd-page aopd-settings-page">
      <header className="aopd-settings-heading">
        <div>
          <p className="aopd-settings-eyebrow">Workspace administration</p>
          <h2>Settings</h2>
          <p className="aopd-lede">Manage facility details, report defaults and access to your OPD workspace.</p>
        </div>
        <span className={`aopd-settings-role${canManageFacility ? ' is-admin' : ''}`}>
          <ShieldCheck aria-hidden="true" />
          {role ? role.replace(/_/g, ' ') : 'Facility member'}
        </span>
      </header>

      <div className="aopd-settings-layout">
        <nav className="aopd-settings-nav" aria-label="Settings sections">
          <h3>Settings</h3>
          {SETTINGS_SECTIONS.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`#${id}`}>
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
        </nav>

        <div className="aopd-settings-content">
          <section className="aopd-settings-card" id="facility-information">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><Building2 aria-hidden="true" /></span>
              <div>
                <h3>Facility information</h3>
                <p>These details appear on exported monthly and yearly reports.</p>
              </div>
            </div>
            <form className="aopd-settings-form" onSubmit={handleSaveSettings}>
              <label>
                Health center name
                <input name="healthCenterName" value={settings.healthCenterName} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
              </label>
              <label>
                Region
                <input name="region" value={settings.region} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
              </label>
              <label>
                Zone
                <input name="zone" value={settings.zone} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
              </label>
              <label>
                Woreda
                <input name="woreda" value={settings.woreda} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
              </label>
              <label>
                Facility year on record (Gregorian)
                <input type="number" min="1" max="9999" step="1" required name="reportingYear" value={settings.reportingYear} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
                <span className="aopd-field-note">Informational only; this does not change how encounters are grouped into reports.</span>
              </label>
              <label>
                Responsible person
                <input name="responsiblePersonName" value={settings.responsiblePersonName} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
              </label>
              <label>
                Position
                <input name="position" value={settings.position} onChange={handleChange} disabled={!canManageFacility || settingsSyncStatus === 'saving'} />
              </label>
              {canManageFacility && (
                <div className="aopd-settings-form-actions">
                  <button type="submit" className="aopd-btn" disabled={settingsSyncStatus === 'saving' || !canSaveSettings}>
                    {settingsSyncStatus === 'saving' ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              )}
            </form>
            {!canManageFacility && <p className="aopd-settings-note">Facility settings are read-only for your role. Contact a facility owner or administrator to request changes.</p>}
            {settingsError && <p className="aopd-error" role="alert">{settingsError}</p>}
            {canManageFacility && (
              <p className={`aopd-settings-save-status${settingsSyncStatus === 'error' ? ' aopd-error' : ''}`} role={settingsSyncStatus === 'error' ? 'alert' : 'status'}>
                {settingsSyncStatus === 'saving' && (isCloud ? 'Saving changes securely to the facility cloud…' : 'Saving changes…')}
                {settingsSyncStatus === 'saved' && (isCloud ? 'Changes saved to the facility cloud.' : 'Changes saved for this demo session. Local demo changes are not persisted after refresh.')}
                {settingsSyncStatus === 'error' && 'Changes could not be saved. Your edits are still on this page; retry after resolving the issue.'}
                {settingsSyncStatus === 'dirty' && 'You have unsaved changes.'}
              </p>
            )}
          </section>

          <section className="aopd-settings-card" id="reporting-configuration">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><SlidersHorizontal aria-hidden="true" /></span>
              <div>
                <h3>Reporting configuration</h3>
                <p>Report periods and grouping rules used by this facility.</p>
              </div>
            </div>
            <div className="aopd-settings-facts">
              <div><span>Reporting period</span><strong>21st of the previous month – 20th of the selected month</strong></div>
              <div><span>Reporting calendar</span><strong>Ethiopian calendar</strong></div>
              <div><span>Report selection</span><strong>Choose the Ethiopian year and month on each report page</strong></div>
            </div>
            <p className="aopd-settings-note">These are established application rules. Settings do not alter report calculations or previously saved encounters.</p>
          </section>

          <section className="aopd-settings-card" id="ethiopian-calendar">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><CalendarDays aria-hidden="true" /></span>
              <div>
                <h3>Ethiopian calendar settings</h3>
                <p>Calendar behavior is standardized across entry and reporting.</p>
              </div>
            </div>
            <div className="aopd-settings-callout">
              <strong>21st → 20th monthly reporting window</strong>
              <span>Encounter dates are grouped using the existing Ethiopian reporting calendar. Calendar calculations are not configurable here, so facility settings cannot shift the reporting boundary.</span>
            </div>
          </section>

          <section className="aopd-settings-card" id="report-customization">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><FileCog aria-hidden="true" /></span>
              <div>
                <h3>Report and PDF customization</h3>
                <p>Choose the default ink color for monthly PDF reports.</p>
              </div>
            </div>
            <form className="aopd-pdf-settings" onSubmit={handleSaveSettings}>
              <fieldset disabled={!canManageFacility || settingsSyncStatus === 'saving'}>
                <legend>Default monthly PDF color</legend>
                <div className="aopd-pdf-presets">
                  {MONTHLY_PDF_COLOR_OPTIONS.filter(({ value }) => value !== 'custom').map(({ value, label, color }) => (
                    <button
                      type="button"
                      key={value}
                      className={`aopd-pdf-preset${selectedPreset === value ? ' is-selected' : ''}`}
                      onClick={() => updateSettings({ monthlyPdfColor: color })}
                      aria-pressed={selectedPreset === value}
                    >
                      <span style={{ '--pdf-color': color }} aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </div>
                <label className="aopd-custom-color">
                  Or choose a custom color
                  <input
                    type="color"
                    value={pdfColor}
                    onChange={(event) => updateSettings({ monthlyPdfColor: event.target.value.toUpperCase() })}
                    aria-label="Choose the default monthly PDF color"
                  />
                  <code>{pdfColor.toUpperCase()}</code>
                </label>
              </fieldset>
              <div className="aopd-pdf-preview" style={{ '--pdf-color': pdfColor }}>
                <strong>Monthly OPD Report</strong>
                <span>Diagnosis · Male · Female · Total</span>
                <i aria-hidden="true" />
              </div>
              {canManageFacility && (
                <button type="submit" className="aopd-btn" disabled={settingsSyncStatus === 'saving' || !canSaveSettings}>
                  {settingsSyncStatus === 'saving' ? 'Saving…' : 'Save report preferences'}
                </button>
              )}
              {!canManageFacility && <p className="aopd-settings-note">Only facility owners and administrators can change report defaults.</p>}
            </form>
          </section>

          <section className="aopd-settings-card" id="user-management">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><Users aria-hidden="true" /></span>
              <div>
                <h3>User and role management</h3>
                <p>Facility membership and role changes are protected by database authorization.</p>
              </div>
            </div>
            <p>Owners and administrators can invite facility members and manage eligible roles. Membership changes apply only to this facility.</p>
            {canManageFacility
              ? <Link className="aopd-btn secondary aopd-settings-link" to="/adult-opd/members">Manage facility members</Link>
              : <p className="aopd-settings-note">Your current role does not allow membership administration.</p>}
          </section>

          <section className="aopd-settings-card" id="database-backup">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><Database aria-hidden="true" /></span>
              <div>
                <h3>Database and backup</h3>
                <p>Facility data is stored in the connected Supabase project.</p>
              </div>
            </div>
            <div className="aopd-settings-facts">
              <div><span>Connection</span><strong>{isCloud ? 'Supabase cloud' : 'Local demo session'}</strong></div>
              <div><span>Facility reference</span><strong>{isCloud ? facilityId : 'Not connected'}</strong></div>
              <div><span>Backups</span><strong>Configure and verify backups in the Supabase project</strong></div>
            </div>
            <p className="aopd-settings-note">This application does not create database backups. Confirm backup schedules and restore procedures with your Supabase project administrator. Do not apply the initial schema to an existing database.</p>

            {isCloud && canManageFacility && (
              <div className="aopd-settings-subsection">
                <h4>Encounter delete password</h4>
                <p>Set a separate facility password for individual and bulk encounter deletion. This does not change anyone’s sign-in password.</p>
                <form className="aopd-settings-form" onSubmit={handleSaveDeletePassword}>
                  <label>
                    New delete password
                    <input type="password" autoComplete="new-password" minLength="8" maxLength="72" required value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} disabled={deletePasswordSaving} />
                  </label>
                  <label>
                    Confirm delete password
                    <input type="password" autoComplete="new-password" minLength="8" maxLength="72" required value={deletePasswordConfirmation} onChange={(event) => setDeletePasswordConfirmation(event.target.value)} disabled={deletePasswordSaving} />
                  </label>
                  <div className="aopd-settings-form-actions">
                    <button type="submit" className="aopd-btn" disabled={deletePasswordSaving}>
                      {deletePasswordSaving ? 'Saving…' : 'Save delete password'}
                    </button>
                  </div>
                </form>
                {deletePasswordMessage && (
                  <p className={deletePasswordIsError ? 'aopd-error' : 'aopd-success'} role={deletePasswordIsError ? 'alert' : 'status'}>{deletePasswordMessage}</p>
                )}
              </div>
            )}

            {isCloud && canManageFacility && (
              <div className="aopd-settings-subsection">
                <h4>Import this browser’s legacy data</h4>
                <p>Copies existing browser encounters and diagnoses to this facility. Exact existing IDs are counted as duplicates; conflicts and failures are reported. The original browser data is never deleted.</p>
                {legacyError && <p className="aopd-error" role="alert">{legacyError}</p>}
                {!legacyError && legacyData && (
                  <p>Found {legacyData.records.length} encounters, {legacyData.diagnoses.length} diagnoses, and {Object.values(legacyData.settings).filter((value) => String(value || '').trim()).length} non-empty settings in this browser.</p>
                )}
                <button type="button" className="aopd-btn secondary" onClick={handleImportLegacyData} disabled={importBusy || Boolean(legacyError) || !legacyData || legacyItemCount === 0}>
                  {importBusy ? 'Importing…' : 'Import browser data to the cloud'}
                </button>
                {importError && <p className="aopd-error" role="alert">{importError}</p>}
                {importResult && (
                  <div className="aopd-import-result" role="status">
                    <p>Diagnoses: {importResult.diagnoses.imported} imported, {importResult.diagnoses.duplicates} duplicates, {importResult.diagnoses.conflicts} conflicts, {importResult.diagnoses.failed} failed.</p>
                    <p>Encounters: {importResult.records.imported} imported, {importResult.records.duplicates} duplicates, {importResult.records.conflicts} conflicts, {importResult.records.failed} failed.</p>
                    <p>Settings filled: {importResult.settings.imported.length} fields.{importResult.settings.unchanged.length > 0 ? ` Existing cloud values were preserved for: ${importResult.settings.unchanged.join(', ')}.` : ''}</p>
                    {importResult.settings.failed && <p className="aopd-error">Settings import failed: {importResult.settings.failed}</p>}
                    {importResult.refreshError && <p className="aopd-error">Import completed, but refreshing the page data failed: {importResult.refreshError}</p>}
                    {importDetails.length > 0 && (
                      <details>
                        <summary>{importDetails.length} import conflicts or failures</summary>
                        <ul>{importDetails.slice(0, 20).map((detail) => <li key={detail}>{detail}</li>)}</ul>
                        {importDetails.length > 20 && <p>Showing the first 20 details.</p>}
                      </details>
                    )}
                  </div>
                )}
              </div>
            )}

            {canManageFacility && (
              <div className="aopd-settings-subsection">
                <h4>Demo data and record maintenance</h4>
                <p>Demo encounters are labelled <strong>DEMO DATA — NOT REAL PATIENT DATA</strong>. Clearing encounters does not clear registration-book summaries; those are managed from Patient Records.</p>
                <div className="aopd-actions">
                  <button type="button" className="aopd-btn secondary" onClick={() => handleRecordAction(loadDemoData, 'Demo encounters saved to the cloud.', hasDemoRecords)} disabled={recordActionBusy}>
                    {recordActionBusy ? 'Saving…' : hasDemoRecords ? 'Reload demo data' : 'Load demo data'}
                  </button>
                  {hasDemoRecords && (
                    <button type="button" className="aopd-btn danger" onClick={() => handleRecordAction(clearDemoData, 'Demo encounters deleted from the cloud.', true)} disabled={recordActionBusy}>
                      {recordActionBusy ? 'Saving…' : 'Clear demo data'}
                    </button>
                  )}
                  <button type="button" className="aopd-btn danger" onClick={() => {
                    if (window.confirm('Delete all OPD encounters for this facility? This affects every authorized device.')) {
                      handleRecordAction(clearAllRecords, 'All facility encounters deleted from the cloud.', true);
                    }
                  }} disabled={recordActionBusy}>
                    {recordActionBusy ? 'Saving…' : 'Clear all encounters'}
                  </button>
                </div>
                {recordActionMessage && <p className={recordActionIsError ? 'aopd-error' : 'aopd-success'} role={recordActionIsError ? 'alert' : 'status'}>{recordActionMessage}</p>}
              </div>
            )}
          </section>

          <section className="aopd-settings-card" id="diagnosis-catalog">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><ScanSearch aria-hidden="true" /></span>
              <div>
                <h3>Diagnosis catalog management</h3>
                <p>{diagnoses.length} diagnoses in the catalog available to this facility.</p>
              </div>
            </div>
            <p>Manage facility diagnoses using the existing catalog controls. Approved official codes are protected from client-side editing.</p>
            <Link className="aopd-btn secondary aopd-settings-link" to="/adult-opd/diagnoses">Open diagnosis catalog</Link>
          </section>

          <section className="aopd-settings-card" id="appearance-preferences">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><Palette aria-hidden="true" /></span>
              <div>
                <h3>Appearance and preferences</h3>
                <p>Application-wide typography, contrast and spacing are standardized for readable clinical reporting.</p>
              </div>
            </div>
            <div className="aopd-settings-facts">
              <div><span>Interface theme</span><strong>Standard high-contrast workspace</strong></div>
              <div><span>Navigation</span><strong>Sidebar width can be toggled from the application header</strong></div>
              <div><span>Report appearance</span><strong>Set the monthly PDF ink color under Report &amp; PDF customization</strong></div>
            </div>
          </section>

          <section className="aopd-settings-card" id="security-access">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><ShieldCheck aria-hidden="true" /></span>
              <div>
                <h3>Security and access</h3>
                <p>Authentication and facility membership are checked before access is granted.</p>
              </div>
            </div>
            <div className="aopd-settings-callout">
              <strong>Role-based facility access</strong>
              <span>Facility settings are editable by owners and administrators; membership and database policies also enforce authorization. This application does not currently provide an audit-log viewer. Ask your project administrator about database-level audit retention.</span>
            </div>
          </section>

          <section className="aopd-settings-card" id="about-application">
            <div className="aopd-settings-section-heading">
              <span className="aopd-settings-icon"><Info aria-hidden="true" /></span>
              <div>
                <h3>About the application</h3>
                <p>OPD Monthly Reporting System</p>
              </div>
            </div>
            <div className="aopd-settings-facts">
              <div><span>Version</span><strong>1.0.0</strong></div>
              <div><span>Facility</span><strong>{settings.healthCenterName || 'Facility name not set'}</strong></div>
              <div><span>Support</span><strong><Link to="/adult-opd/help">Open Help Center</Link></strong></div>
            </div>
            <p className="aopd-settings-note">Use synthetic data unless your organization has reviewed the deployment’s privacy, security, access and backup requirements for clinical information.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
