import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CalendarClock,
  Check,
  CircleAlert,
  Clock3,
  FileText,
  Filter,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import {
  approveFacilityRegistration,
  getPlatformApprovalSummary,
  listPlatformApprovalEvents,
  listPlatformFacilityInvitations,
  listPlatformFacilityRegistrations,
  rejectFacilityRegistration,
  requestFacilityRegistrationInformation,
} from '../services/facilityAccess';
import './PlatformApproval.css';

const TABS = [
  { id: 'pending', label: 'Pending Applications' },
  { id: 'approved', label: 'Approved Facilities' },
  { id: 'rejected', label: 'Rejected Applications' },
  { id: 'invitations', label: 'Access Requests' },
  { id: 'activities', label: 'All Activities' },
];

const EMPTY_SUMMARY = {
  pending_count: 0,
  approved_count: 0,
  rejected_count: 0,
  total_facilities: 0,
};

function formatDate(value, options = {}) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-ET', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(date);
}

function statusLabel(status) {
  if (status === 'needs_info') return 'More info requested';
  return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown';
}

function statusClass(status) {
  if (status === 'approved' || status === 'accepted') return 'is-approved';
  if (status === 'rejected' || status === 'revoked') return 'is-rejected';
  if (status === 'needs_info') return 'is-info';
  return 'is-pending';
}

function StatCard({ title, value, description, tone, icon: Icon }) {
  return (
    <article className={`platform-stat-card is-${tone}`}>
      <span className="platform-stat-icon" aria-hidden="true"><Icon /></span>
      <div className="platform-stat-copy">
        <strong>{value}</strong>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </article>
  );
}

function ApplicationTable({ rows, selectedId, onSelect, onChooseDecision }) {
  if (!rows.length) {
    return (
      <div className="platform-empty-state">
        <Building2 aria-hidden="true" />
        <strong>No applications match this view</strong>
        <span>Try changing the search or region filter.</span>
      </div>
    );
  }

  return (
    <div className="platform-table-scroll">
      <table className="platform-data-table">
        <thead>
          <tr>
            <th>Facility #</th>
            <th>Facility Name</th>
            <th>Facility Type</th>
            <th>Region</th>
            <th>Woreda</th>
            <th>Owner</th>
            <th>Submitted Date</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((request) => (
            <tr
              key={request.request_id}
              className={selectedId === request.request_id ? 'is-selected' : ''}
              aria-selected={selectedId === request.request_id}
              tabIndex={0}
              onClick={() => onSelect(request.request_id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(request.request_id);
                }
              }}
            >
              <td className="platform-facility-number">{request.facility_code || request.request_id.slice(0, 8).toUpperCase()}</td>
              <td><strong>{request.facility_name}</strong></td>
              <td>{request.facility_type || '—'}</td>
              <td>{request.region || '—'}</td>
              <td>{request.woreda || '—'}</td>
              <td>{request.requester_name || request.requester_email || request.contact_email || '—'}</td>
              <td>{formatDate(request.submitted_at)}</td>
              <td><span className={`platform-status ${statusClass(request.status)}`}>{statusLabel(request.status)}</span></td>
              <td>
                <div className="platform-row-actions" onClick={(event) => event.stopPropagation()}>
                  <button type="button" className="platform-action-view" onClick={() => onSelect(request.request_id)}>View</button>
                  {['pending', 'needs_info'].includes(request.status) && (
                    <>
                      <button type="button" className="platform-action-approve" onClick={() => onChooseDecision(request.request_id, 'approve')}>Approve</button>
                      <button type="button" className="platform-action-reject" onClick={() => onChooseDecision(request.request_id, 'reject')}>Reject</button>
                      {request.status === 'pending' && (
                        <details className="platform-more-menu">
                          <summary aria-label={`More actions for ${request.facility_name}`}>•••</summary>
                          <div>
                            <button type="button" onClick={() => onChooseDecision(request.request_id, 'information')}>Request more info</button>
                          </div>
                        </details>
                      )}
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FacilityInvitationsTable({ rows }) {
  if (!rows.length) {
    return (
      <div className="platform-empty-state">
        <Mail aria-hidden="true" />
        <strong>No facility invitations found</strong>
        <span>Invitations issued by facility administrators will appear here.</span>
      </div>
    );
  }

  return (
    <div className="platform-table-scroll">
      <table className="platform-data-table platform-invitations-table">
        <thead>
          <tr>
            <th>Facility</th>
            <th>Facility Type</th>
            <th>Region</th>
            <th>Invitee</th>
            <th>Role</th>
            <th>Sent Date</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((invitation) => (
            <tr key={invitation.invitation_id}>
              <td><strong>{invitation.facility_name || '—'}</strong></td>
              <td>{invitation.facility_type || '—'}</td>
              <td>{invitation.region || '—'}</td>
              <td>{invitation.email}</td>
              <td>{invitation.role.replace(/_/g, ' ')}</td>
              <td>{formatDate(invitation.created_at)}</td>
              <td><span className={`platform-status ${statusClass(invitation.status)}`}>{statusLabel(invitation.status)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActivityList({ events }) {
  if (!events.length) {
    return (
      <div className="platform-empty-state">
        <Clock3 aria-hidden="true" />
        <strong>No recorded activity yet</strong>
        <span>Application submissions and decisions will be listed here.</span>
      </div>
    );
  }

  return (
    <div className="platform-activity-list">
      {events.map((event) => (
        <article className="platform-activity-item" key={event.event_id}>
          <span className="platform-activity-icon" aria-hidden="true">
            {event.action === 'approved' ? <Check /> : event.action === 'rejected' ? <CircleAlert /> : <Clock3 />}
          </span>
          <div>
            <strong>{statusLabel(event.action === 'information_requested' ? 'needs_info' : event.action)} · {event.facility_name}</strong>
            <p>
              {event.message || `Status changed from ${event.previous_status || 'new'} to ${event.new_status}.`}
            </p>
            <small>
              {event.actor_id ? `Reviewer / user ${event.actor_id.slice(0, 8)}` : 'System event'}
              {' · '}
              {formatDate(event.event_at, { hour: 'numeric', minute: '2-digit' })}
            </small>
          </div>
        </article>
      ))}
    </div>
  );
}

export default function PlatformApproval() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = TABS.some((tab) => tab.id === searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'pending';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [requests, setRequests] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [decision, setDecision] = useState('');
  const [decisionMessage, setDecisionMessage] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [regionInput, setRegionInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedRegion, setAppliedRegion] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const requestedTab = TABS.some((tab) => tab.id === searchParams.get('tab'))
      ? searchParams.get('tab')
      : 'pending';
    setActiveTab(requestedTab);
  }, [searchParams]);

  const refresh = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const [nextSummary, nextRequests, nextInvitations, nextEvents] = await Promise.all([
        getPlatformApprovalSummary(),
        listPlatformFacilityRegistrations(),
        listPlatformFacilityInvitations(),
        listPlatformApprovalEvents(),
      ]);
      setSummary(nextSummary);
      setRequests(nextRequests);
      setInvitations(nextInvitations);
      setEvents(nextEvents);
      setLastUpdated(new Date());
      setSelectedId((current) => (
        nextRequests.some((request) => request.request_id === current)
          ? current
          : nextRequests.find((request) => ['pending', 'needs_info'].includes(request.status))?.request_id
            || nextRequests[0]?.request_id
            || ''
      ));
      window.dispatchEvent(new Event('platform-approval-updated'));
    } catch (loadError) {
      setError(loadError.message || 'Could not load platform approval data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const selectedRequest = requests.find((request) => request.request_id === selectedId) || null;
  const regions = useMemo(
    () => [...new Set(requests.map((request) => request.region).filter(Boolean))].sort(),
    [requests],
  );

  const matchingRequests = useMemo(() => requests.filter((request) => {
    const matchesTab = activeTab === 'pending'
      ? ['pending', 'needs_info'].includes(request.status)
      : activeTab === 'approved'
        ? request.status === 'approved'
        : activeTab === 'rejected'
          ? request.status === 'rejected'
          : false;
    if (!matchesTab) return false;
    const query = appliedSearch.trim().toLocaleLowerCase();
    const searchable = [
      request.facility_name,
      request.facility_code,
      request.facility_type,
      request.region,
      request.woreda,
      request.requester_name,
      request.requester_email,
      request.contact_email,
    ].filter(Boolean).join(' ').toLocaleLowerCase();
    return (!query || searchable.includes(query))
      && (!appliedRegion || request.region === appliedRegion);
  }), [activeTab, appliedRegion, appliedSearch, requests]);

  function chooseTab(tabId) {
    setActiveTab(tabId);
    setDecision('');
    setDecisionMessage('');
    setSearchParams(tabId === 'pending' ? {} : { tab: tabId });
  }

  function chooseDecision(requestId, nextDecision) {
    setSelectedId(requestId);
    setDecision(nextDecision);
    setDecisionMessage('');
  }

  function applyFilters(event) {
    event.preventDefault();
    setAppliedSearch(searchInput);
    setAppliedRegion(regionInput);
  }

  async function confirmDecision() {
    if (!selectedRequest || !decision || busy) return;
    const label = decision === 'approve'
      ? 'approve this facility'
      : decision === 'reject'
        ? 'reject this application'
        : 'request more information';
    if (!window.confirm(`Confirm that you want to ${label} for ${selectedRequest.facility_name}?`)) return;

    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (decision === 'approve') {
        await approveFacilityRegistration(selectedRequest.request_id);
        setNotice(`${selectedRequest.facility_name} was approved and its owner membership was created.`);
      } else if (decision === 'reject') {
        await rejectFacilityRegistration(selectedRequest.request_id, decisionMessage);
        setNotice(`${selectedRequest.facility_name} was rejected.`);
      } else {
        await requestFacilityRegistrationInformation(selectedRequest.request_id, decisionMessage);
        setNotice(`More information was requested for ${selectedRequest.facility_name}.`);
      }
      setDecision('');
      setDecisionMessage('');
      await refresh(true);
    } catch (decisionError) {
      setError(decisionError.message || 'The approval decision could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  function cancelDecision() {
    setDecision('');
    setDecisionMessage('');
    setError('');
  }

  const displayTab = TABS.find((tab) => tab.id === activeTab)?.label || TABS[0].label;
  const isDecisionAllowed = selectedRequest && ['pending', 'needs_info'].includes(selectedRequest.status);
  const requiresMessage = decision === 'reject' || decision === 'information';

  return (
    <main className="platform-approval-page">
      <section className="platform-approval-heading">
        <div className="platform-heading-copy">
          <span className="platform-heading-icon" aria-hidden="true"><ShieldCheck /></span>
          <div>
            <h1>Platform Approval</h1>
            <p>Review and approve facility applications and access requests.</p>
          </div>
        </div>
        <div className="platform-updated">
          <span>Last updated {lastUpdated ? formatDate(lastUpdated) : '—'}</span>
          <button type="button" onClick={() => refresh(true)} disabled={loading || refreshing} aria-label="Refresh approval data">
            <RefreshCw className={refreshing ? 'is-spinning' : ''} aria-hidden="true" />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </section>

      {error && <p className="platform-feedback is-error" role="alert">{error}</p>}
      {notice && <p className="platform-feedback is-success" role="status">{notice}</p>}

      <section className="platform-stats" aria-label="Facility approval summary">
        <StatCard
          title="Pending Approvals"
          value={loading ? '—' : summary.pending_count}
          description="Applications awaiting review"
          tone="orange"
          icon={Clock3}
        />
        <StatCard
          title="Approved Facilities"
          value={loading ? '—' : summary.approved_count}
          description="Facilities approved in Supabase"
          tone="green"
          icon={BadgeCheck}
        />
        <StatCard
          title="Rejected Requests"
          value={loading ? '—' : summary.rejected_count}
          description="Applications declined"
          tone="red"
          icon={CircleAlert}
        />
        <StatCard
          title="Total Facilities"
          value={loading ? '—' : summary.total_facilities}
          description="Facility records in Supabase"
          tone="blue"
          icon={Building2}
        />
      </section>

      <nav className="platform-approval-tabs" aria-label="Approval categories">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={activeTab === tab.id ? 'is-active' : ''}
            aria-current={activeTab === tab.id ? 'page' : undefined}
            onClick={() => chooseTab(tab.id)}
          >
            {tab.label}
            {tab.id === 'pending' && !loading && <span>{summary.pending_count}</span>}
          </button>
        ))}
      </nav>

      <section className="platform-approval-table-card">
        <div className="platform-section-title">
          <div>
            <h2>{displayTab}</h2>
            <p>
              {activeTab === 'invitations'
                ? 'Read-only view of facility invitations issued by facility administrators.'
                : activeTab === 'activities'
                  ? 'Recorded submissions and platform-admin decisions.'
                  : 'Select an application to review its details and decision history.'}
            </p>
          </div>
          {['pending', 'approved', 'rejected'].includes(activeTab) && (
            <form className="platform-filters" onSubmit={applyFilters}>
              <label className="platform-search-field">
                <Search aria-hidden="true" />
                <span className="sr-only">Search facilities</span>
                <input
                  type="search"
                  placeholder="Search facility"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
              </label>
              <label className="platform-region-filter">
                <span className="sr-only">Filter by region</span>
                <MapPin aria-hidden="true" />
                <select value={regionInput} onChange={(event) => setRegionInput(event.target.value)}>
                  <option value="">All regions</option>
                  {regions.map((region) => <option key={region} value={region}>{region}</option>)}
                </select>
              </label>
              <button type="submit" className="platform-filter-button"><Filter aria-hidden="true" />Filter</button>
            </form>
          )}
        </div>

        {loading ? (
          <div className="platform-loading" role="status">Loading approval data…</div>
        ) : activeTab === 'invitations' ? (
          <FacilityInvitationsTable rows={invitations} />
        ) : activeTab === 'activities' ? (
          <ActivityList events={events} />
        ) : (
          <ApplicationTable
            rows={matchingRequests}
            selectedId={selectedId}
            onSelect={(requestId) => {
              setSelectedId(requestId);
              setDecision('');
              setDecisionMessage('');
            }}
            onChooseDecision={chooseDecision}
          />
        )}
      </section>

      {activeTab !== 'invitations' && activeTab !== 'activities' && (
        <section className="platform-review-grid">
          <article className="platform-review-panel platform-details-panel">
            <header><Building2 aria-hidden="true" /><h2>Application Details</h2></header>
            {selectedRequest ? (
              <div className="platform-panel-body">
                <div className="platform-facility-preview">
                  <span><Building2 aria-hidden="true" /></span>
                  <div>
                    <strong>{selectedRequest.facility_name}</strong>
                    <small>{selectedRequest.facility_type || 'Facility type not provided'}</small>
                  </div>
                  <span className={`platform-status ${statusClass(selectedRequest.status)}`}>{statusLabel(selectedRequest.status)}</span>
                </div>
                <dl className="platform-detail-list">
                  <div><dt><MapPin aria-hidden="true" />Region</dt><dd>{selectedRequest.region || '—'}</dd></div>
                  <div><dt><MapPin aria-hidden="true" />Zone</dt><dd>{selectedRequest.zone || '—'}</dd></div>
                  <div><dt><MapPin aria-hidden="true" />Woreda</dt><dd>{selectedRequest.woreda || '—'}</dd></div>
                  <div><dt><UserRound aria-hidden="true" />Owner / requester</dt><dd>{selectedRequest.requester_name || 'Not provided'}</dd></div>
                  <div><dt><Mail aria-hidden="true" />Owner email</dt><dd>{selectedRequest.requester_email || selectedRequest.contact_email || '—'}</dd></div>
                  <div><dt><Phone aria-hidden="true" />Phone number</dt><dd>{selectedRequest.contact_phone || '—'}</dd></div>
                  <div><dt><FileText aria-hidden="true" />Registration number</dt><dd>{selectedRequest.facility_code || 'Not provided'}</dd></div>
                  <div><dt><CalendarClock aria-hidden="true" />Application date</dt><dd>{formatDate(selectedRequest.submitted_at)}</dd></div>
                </dl>
                <section className="platform-documents">
                  <h3>Submitted Documents</h3>
                  <p>Registration requests in the current system do not store license or certificate uploads.</p>
                  <div className="platform-document-actions">
                    <button type="button" disabled><FileText aria-hidden="true" />View License</button>
                    <button type="button" disabled><FileText aria-hidden="true" />View Certificate</button>
                  </div>
                </section>
                {selectedRequest.reviewed_by && (
                  <p className="platform-review-meta">
                    Last reviewed {formatDate(selectedRequest.reviewed_at)} · Reviewer ID {selectedRequest.reviewed_by}
                  </p>
                )}
                {selectedRequest.rejection_reason && (
                  <p className="platform-request-message"><strong>Rejection reason:</strong> {selectedRequest.rejection_reason}</p>
                )}
                {selectedRequest.reviewer_message && (
                  <p className="platform-request-message"><strong>Information requested:</strong> {selectedRequest.reviewer_message}</p>
                )}
              </div>
            ) : (
              <div className="platform-empty-details">Select a facility application to see its details.</div>
            )}
          </article>

          <article className="platform-review-panel platform-decision-panel">
            <header><Check aria-hidden="true" /><h2>Approval Decision</h2></header>
            <div className="platform-panel-body">
              <p className="platform-decision-intro">
                {selectedRequest
                  ? `Review ${selectedRequest.facility_name} and confirm an action.`
                  : 'Select an application from the table before making a decision.'}
              </p>
              <div className="platform-decision-buttons">
                <button
                  type="button"
                  className={`is-approve${decision === 'approve' ? ' is-selected' : ''}`}
                  onClick={() => setDecision('approve')}
                  disabled={!isDecisionAllowed || busy}
                ><Check aria-hidden="true" />Approve Facility</button>
                <button
                  type="button"
                  className={`is-reject${decision === 'reject' ? ' is-selected' : ''}`}
                  onClick={() => setDecision('reject')}
                  disabled={!isDecisionAllowed || busy}
                ><CircleAlert aria-hidden="true" />Reject Application</button>
                <button
                  type="button"
                  className={`is-information${decision === 'information' ? ' is-selected' : ''}`}
                  onClick={() => setDecision('information')}
                  disabled={!isDecisionAllowed || busy || selectedRequest?.status === 'needs_info'}
                ><Mail aria-hidden="true" />Request More Info</button>
              </div>
              {!isDecisionAllowed && selectedRequest && (
                <p className="platform-readonly-notice">This application has already been decided and cannot be changed here.</p>
              )}
              {decision && (
                <label className="platform-decision-message">
                  {decision === 'reject' ? 'Rejection reason' : 'Information to request'}
                  <textarea
                    value={decisionMessage}
                    onChange={(event) => setDecisionMessage(event.target.value)}
                    maxLength={decision === 'reject' ? 500 : 1000}
                    rows={4}
                    required={requiresMessage}
                    disabled={busy}
                    placeholder={decision === 'reject'
                      ? 'Explain why this application is being rejected'
                      : decision === 'information'
                        ? 'Describe the information or documents needed'
                        : ''}
                  />
                  {requiresMessage && (
                    <small>{decisionMessage.length} / {decision === 'reject' ? 500 : 1000} characters</small>
                  )}
                </label>
              )}
              <div className="platform-decision-footer">
                <button type="button" className="platform-cancel-button" onClick={cancelDecision} disabled={!decision || busy}>Cancel</button>
                <button
                  type="button"
                  className="platform-confirm-button"
                  onClick={confirmDecision}
                  disabled={!decision || busy || (requiresMessage && !decisionMessage.trim())}
                >
                  {busy ? 'Saving…' : 'Confirm Decision'}
                </button>
              </div>
            </div>
          </article>
        </section>
      )}
    </main>
  );
}
