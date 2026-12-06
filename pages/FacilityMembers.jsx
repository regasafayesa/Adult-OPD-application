import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock3,
  Eye,
  Info,
  Mail,
  MailPlus,
  Plus,
  Search,
  ShieldCheck,
  UserMinus,
  UserRound,
  Users,
  UserRoundCheck,
  UserRoundX,
  UserCog,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAdultOpd } from '../context/AdultOpdContext';
import {
  changeFacilityMemberRole,
  inviteFacilityMember,
  listFacilityInvitations,
  listFacilityMemberActivity,
  listFacilityMembers,
  removeFacilityMember,
  revokeFacilityInvitation,
} from '../services/facilityAccess';
import { formatDisplayDate } from '../utils/dates';
import './FacilityMembers.css';

const ROLE_LABELS = {
  owner: 'Owner',
  admin: 'Admin',
  data_entry: 'Data Entry',
  viewer: 'Viewer',
};

const INVITATION_LABELS = {
  pending: 'Pending',
  accepted: 'Accepted',
  expired: 'Expired',
  revoked: 'Cancelled',
};

const ACTIVITY_LABELS = {
  member_added: 'Member added',
  member_role_changed: 'Role changed',
  member_removed: 'Member removed',
  invitation_created: 'Invitation created',
  invitation_accepted: 'Invitation accepted',
  invitation_revoked: 'Invitation cancelled',
  invitation_expired: 'Invitation expired',
};

function formatRole(role) {
  return ROLE_LABELS[role] || 'Unknown role';
}

function formatTimestamp(value, includeTime = false) {
  if (!value) return 'Never signed in';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  const formattedDate = formatDisplayDate(date);
  if (!includeTime) return formattedDate;
  return `${formattedDate} · ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

function invitationStatus(invitation) {
  if (invitation.status === 'pending'
    && invitation.expires_at
    && new Date(invitation.expires_at).getTime() <= Date.now()) {
    return 'expired';
  }
  return invitation.status;
}

function roleClass(role) {
  return `aopd-member-role is-${role || 'unknown'}`;
}

export default function FacilityMembers({ userEmail = '' }) {
  const { facilityId, role, settings } = useAdultOpd();
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [activity, setActivity] = useState([]);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('data_entry');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [editingRole, setEditingRole] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextMembers, nextInvitations, nextActivity] = await Promise.all([
        listFacilityMembers(facilityId),
        listFacilityInvitations(facilityId),
        listFacilityMemberActivity(facilityId),
      ]);
      setMembers(nextMembers);
      setInvitations(nextInvitations);
      setActivity(nextActivity);
      setSelectedMemberId((current) => (
        nextMembers.some((member) => member.user_id === current)
          ? current
          : nextMembers[0]?.user_id || ''
      ));
    } catch (loadError) {
      setError(loadError.message || 'Could not load facility member management data.');
    } finally {
      setLoading(false);
    }
  }, [facilityId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const selectedMember = members.find((member) => member.user_id === selectedMemberId);
  const ownerCount = members.filter((member) => member.role === 'owner').length;
  const activeCount = members.filter((member) => member.status !== 'inactive').length;
  const inactiveCount = members.length - activeCount;
  const pendingCount = invitations.filter((invitation) => invitationStatus(invitation) === 'pending').length;
  const expiredCount = invitations.filter((invitation) => invitationStatus(invitation) === 'expired').length;
  const acceptedCount = invitations.filter((invitation) => invitationStatus(invitation) === 'accepted').length;
  const facilityName = settings.healthCenterName?.trim() || 'Facility name not set';
  const facilityLocation = [settings.region, settings.zone, settings.woreda]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' · ');

  const visibleMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return members.filter((member) => {
      const matchesQuery = !query
        || `${member.display_name || ''} ${member.email || ''} ${formatRole(member.role)}`
          .toLowerCase()
          .includes(query);
      const matchesRole = roleFilter === 'all' || member.role === roleFilter;
      const matchesStatus = statusFilter === 'all' || member.status === statusFilter;
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [members, roleFilter, search, statusFilter]);

  const visibleInvitations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return invitations.filter((invitation) => (
      !query
      || `${invitation.email} ${formatRole(invitation.role)} ${INVITATION_LABELS[invitationStatus(invitation)] || ''}`
        .toLowerCase()
        .includes(query)
    ));
  }, [invitations, search]);

  const inviteRoles = role === 'owner'
    ? ['admin', 'data_entry', 'viewer']
    : ['data_entry', 'viewer'];

  function canChangeMemberRole(member) {
    if (role === 'owner') return member.role !== 'owner' || ownerCount > 1;
    return role === 'admin' && ['data_entry', 'viewer'].includes(member.role);
  }

  function canRemoveMember(member) {
    if (member.role === 'owner') return false;
    if (role === 'owner') return true;
    return role === 'admin' && ['data_entry', 'viewer'].includes(member.role);
  }

  async function handleInvite(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const invitedEmail = email.trim();
      await inviteFacilityMember(facilityId, invitedEmail, inviteRole);
      setEmail('');
      setNotice(`Invitation for ${invitedEmail} was created. Ask the staff member to sign in or create a verified account with that email and accept the invitation.`);
      await refresh();
    } catch (inviteError) {
      setError(inviteError.message || 'Could not create this facility invitation.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(member) {
    if (!window.confirm(
      `Remove ${member.email || 'this member'} from this facility? Their account and access to other facilities will not be changed.`
    )) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await removeFacilityMember(facilityId, member.user_id);
      setNotice(`${member.email || 'The member'} no longer has access to this facility.`);
      setEditingRole('');
      await refresh();
    } catch (removeError) {
      setError(removeError.message || 'Could not remove this facility membership.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(invitation) {
    if (!window.confirm(
      `Cancel the pending invitation for ${invitation.email}? The invitee will no longer be able to accept it.`
    )) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await revokeFacilityInvitation(invitation.id);
      setNotice(`The invitation for ${invitation.email} was cancelled.`);
      await refresh();
    } catch (revokeError) {
      setError(revokeError.message || 'Could not cancel this invitation.');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangeRole(event) {
    event.preventDefault();
    if (!selectedMember || !editingRole || editingRole === selectedMember.role) return;
    if (!window.confirm(
      `Change ${selectedMember.email || 'this member'} from ${formatRole(selectedMember.role)} to ${formatRole(editingRole)}? Their facility permissions will change immediately.`
    )) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await changeFacilityMemberRole(facilityId, selectedMember.user_id, editingRole);
      setNotice(`${selectedMember.email || 'Member'}'s role was changed to ${formatRole(editingRole)}.`);
      setEditingRole('');
      await refresh();
    } catch (roleError) {
      setError(roleError.message || 'Could not change this facility member’s role.');
    } finally {
      setBusy(false);
    }
  }

  function selectMember(member) {
    setSelectedMemberId(member.user_id);
    setEditingRole('');
    document.getElementById('aopd-member-details')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function beginRoleChange(member) {
    setSelectedMemberId(member.user_id);
    setEditingRole(member.role);
    document.getElementById('aopd-member-details')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  return (
    <div className="aopd-page aopd-member-page">
      <header className="aopd-member-heading">
        <div className="aopd-member-brand">
          <span className="aopd-member-brand-icon"><Users aria-hidden="true" /></span>
          <div>
            <p className="aopd-member-eyebrow">Facility administration</p>
            <h1>Facility Members</h1>
            <p>Manage staff and access for {facilityName}</p>
          </div>
        </div>
        <div className="aopd-member-facility">
          <Building2 aria-hidden="true" />
          <div>
            <strong>{facilityName}</strong>
            <small>{facilityLocation || 'Facility location not provided'}</small>
          </div>
          <span className="aopd-member-active"><i aria-hidden="true" /> Active</span>
        </div>
        <div className="aopd-member-account">
          <Link className="aopd-member-help" to="/adult-opd/help">Help</Link>
          <div>
            <Mail aria-hidden="true" />
            <span><strong>{userEmail || 'Signed-in account'}</strong><small>{formatRole(role)}</small></span>
          </div>
        </div>
      </header>

      {error && <p className="aopd-member-message is-error" role="alert">{error}</p>}
      {notice && <p className="aopd-member-message is-success" role="status">{notice}</p>}

      <section className="aopd-member-summary" aria-label="Membership summary">
        <article className="aopd-member-stat tone-blue">
          <span className="aopd-member-stat-icon"><Users aria-hidden="true" /></span>
          <div><span>Total Members</span><strong>{loading ? '—' : members.length}</strong></div>
        </article>
        <article className="aopd-member-stat tone-green">
          <span className="aopd-member-stat-icon"><UserRoundCheck aria-hidden="true" /></span>
          <div><span>Active Members</span><strong>{loading ? '—' : activeCount}</strong></div>
        </article>
        <article className="aopd-member-stat tone-purple">
          <span className="aopd-member-stat-icon"><MailPlus aria-hidden="true" /></span>
          <div><span>Pending Invitations</span><strong>{loading ? '—' : pendingCount}</strong></div>
        </article>
        <article className="aopd-member-stat tone-cyan">
          <span className="aopd-member-stat-icon"><UserRoundX aria-hidden="true" /></span>
          <div><span>Inactive Accounts</span><strong>{loading ? '—' : inactiveCount}</strong></div>
        </article>
      </section>

      <section className="aopd-member-invite-card" aria-labelledby="aopd-invite-heading">
        <div className="aopd-member-card-heading aopd-member-section-heading">
          <Plus aria-hidden="true" />
          <div>
            <h2 id="aopd-invite-heading">Invite Staff</h2>
          </div>
          <p className="aopd-member-invite-info"><Info aria-hidden="true" />Access is granted only after the invitee accepts using a verified matching email.</p>
        </div>
        <form className="aopd-member-invite-form" onSubmit={handleInvite}>
          <label>
            Staff email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@facility.org"
              required
              disabled={busy}
            />
          </label>
          <label>
            Facility role
            <select value={inviteRole} onChange={(event) => setInviteRole(event.target.value)} disabled={busy}>
              {inviteRoles.map((availableRole) => (
                <option key={availableRole} value={availableRole}>{formatRole(availableRole)}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="aopd-btn aopd-member-create-button" disabled={busy}>
            <MailPlus aria-hidden="true" />
            {busy ? 'Creating invitation…' : 'Create Invitation'}
          </button>
        </form>
        <p className="aopd-member-form-note">
          {role === 'owner'
            ? 'Owners may invite administrators, data-entry staff and viewers. Owner assignments are reserved for the trusted facility setup process.'
            : 'Administrators may invite data-entry staff and viewers. Only an owner can grant administrator access.'}
        </p>
      </section>

      <div className="aopd-member-workspace">
        <section className="aopd-member-card" aria-labelledby="aopd-members-heading">
          <div className="aopd-member-card-heading aopd-member-table-heading">
            <span className="aopd-member-icon"><Users aria-hidden="true" /></span>
            <div>
              <h3 id="aopd-members-heading">Facility members</h3>
              <p>Only current facility memberships are shown. Last activity uses the account’s recorded sign-in.</p>
            </div>
            <div className="aopd-member-filters">
              <label className="aopd-member-search">
                <Search aria-hidden="true" />
                <span className="aopd-visually-hidden">Search members and invitations</span>
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search members…" />
              </label>
              <label>
                <span className="aopd-visually-hidden">Filter by role</span>
                <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
                  <option value="all">All roles</option>
                  {Object.keys(ROLE_LABELS).map((memberRole) => (
                    <option key={memberRole} value={memberRole}>{formatRole(memberRole)}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="aopd-visually-hidden">Filter by status</span>
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive account</option>
                </select>
              </label>
            </div>
          </div>

          {loading && <p className="aopd-member-empty" role="status">Loading member directory…</p>}
          {!loading && members.length === 0 && (
            <p className="aopd-member-empty">No member records were returned for this facility.</p>
          )}
          {!loading && members.length > 0 && visibleMembers.length === 0 && (
            <p className="aopd-member-empty">No members match these search and filter options.</p>
          )}
          {!loading && visibleMembers.length > 0 && (
            <div className="aopd-member-table-wrap">
              <table className="aopd-member-table">
                <thead>
                  <tr>
                    <th scope="col">Member</th>
                    <th scope="col">Role</th>
                    <th scope="col">Status</th>
                    <th scope="col">Date added</th>
                    <th scope="col">Last activity</th>
                    <th scope="col"><span className="aopd-visually-hidden">Member actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMembers.map((member) => {
                    const status = member.status === 'inactive' ? 'inactive' : 'active';
                    return (
                      <tr
                        key={member.user_id}
                        className={selectedMemberId === member.user_id ? 'is-selected' : ''}
                      >
                        <td>
                          <span className="aopd-member-identity">
                            <span className="aopd-member-avatar" aria-hidden="true">
                              <UserRound size={17} />
                            </span>
                            <span className="aopd-member-email">{member.email || 'Email unavailable'}</span>
                          </span>
                        </td>
                        <td><span className={roleClass(member.role)}>{formatRole(member.role)}</span></td>
                        <td><span className={`aopd-member-status is-${status}`}>{status === 'active' ? 'Active' : 'Inactive'}</span></td>
                        <td><time dateTime={member.created_at}>{formatTimestamp(member.created_at)}</time></td>
                        <td>
                          {member.last_activity_at
                            ? <time dateTime={member.last_activity_at}>{formatTimestamp(member.last_activity_at, true)}</time>
                            : <span className="aopd-member-muted">Never signed in</span>}
                        </td>
                        <td>
                          <div className="aopd-member-actions">
                            <button type="button" className="is-view" onClick={() => selectMember(member)} disabled={busy}>
                              <Eye aria-hidden="true" /><span>View details</span>
                            </button>
                            {canChangeMemberRole(member) && (
                              <button type="button" className="is-change" onClick={() => beginRoleChange(member)} disabled={busy}>
                                <UserCog aria-hidden="true" /><span>Change role</span>
                              </button>
                            )}
                            {canRemoveMember(member) && (
                              <button type="button" className="is-remove" onClick={() => handleRemove(member)} disabled={busy}>
                                <UserMinus aria-hidden="true" /><span>Remove</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="aopd-member-footnote">
            Inactive means Supabase Auth currently reports the account as banned. This database does not support a separate facility-level suspension state.
          </p>
        </section>

        <aside className="aopd-member-detail-card" id="aopd-member-details" aria-labelledby="aopd-member-details-heading">
          <div className="aopd-member-card-heading">
            <span className="aopd-member-icon"><ShieldCheck aria-hidden="true" /></span>
            <div>
              <h3 id="aopd-member-details-heading">Member details</h3>
              <p>Facility-specific access and membership information.</p>
            </div>
          </div>
          {selectedMember ? (
            <>
              <div className="aopd-member-profile">
                <span className="aopd-member-profile-icon" aria-hidden="true"><UserRound size={25} /></span>
                <strong>{selectedMember.email || 'Email unavailable'}</strong>
                <span className={roleClass(selectedMember.role)}>{formatRole(selectedMember.role)}</span>
              </div>
              <dl className="aopd-member-detail-list">
                <div><dt>Membership status</dt><dd>{selectedMember.status === 'inactive' ? 'Inactive account' : 'Active'}</dd></div>
                <div><dt>Date added</dt><dd>{formatTimestamp(selectedMember.created_at)}</dd></div>
                <div>
                  <dt>Last activity</dt>
                  <dd>{selectedMember.last_activity_at ? formatTimestamp(selectedMember.last_activity_at, true) : 'Never signed in'}</dd>
                </div>
              </dl>
              {editingRole && (
                <form className="aopd-member-role-editor" onSubmit={handleChangeRole}>
                  <label>
                    Change facility role
                    <select value={editingRole} onChange={(event) => setEditingRole(event.target.value)} disabled={busy}>
                      {selectedMember.role === 'owner' && (
                        <option value="owner">Owner (current role)</option>
                      )}
                      {inviteRoles.map((availableRole) => (
                        <option key={availableRole} value={availableRole}>{formatRole(availableRole)}</option>
                      ))}
                    </select>
                  </label>
                  <div className="aopd-member-role-actions">
                    <button className="aopd-btn" type="submit" disabled={busy || editingRole === selectedMember.role}>
                      {busy ? 'Saving…' : 'Save role'}
                    </button>
                    <button className="aopd-btn secondary" type="button" onClick={() => setEditingRole('')} disabled={busy}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              {selectedMember.role === 'owner' && ownerCount === 1 && (
                <p className="aopd-member-protection"><ShieldCheck aria-hidden="true" /> The last facility owner cannot be demoted or removed.</p>
              )}
              <div className="aopd-member-permissions">
                <h4>Role permissions</h4>
                <ul>
                  <li><CheckCircle2 className="is-owner" aria-hidden="true" /><div><strong>Owner</strong><span>Full facility and membership management</span></div></li>
                  <li><CheckCircle2 className="is-admin" aria-hidden="true" /><div><strong>Admin</strong><span>Manage members, settings and facility records</span></div></li>
                  <li><CheckCircle2 className="is-data-entry" aria-hidden="true" /><div><strong>Data Entry</strong><span>Create and edit OPD records</span></div></li>
                  <li><CheckCircle2 className="is-viewer" aria-hidden="true" /><div><strong>Viewer</strong><span>Read-only facility access</span></div></li>
                </ul>
              </div>
            </>
          ) : (
            <p className="aopd-member-empty">{loading ? 'Loading member details…' : 'Select a member to view their details.'}</p>
          )}
        </aside>
      </div>

      <section className="aopd-member-card" aria-labelledby="aopd-invitations-heading">
        <div className="aopd-member-card-heading aopd-member-table-heading">
          <span className="aopd-member-icon"><MailPlus aria-hidden="true" /></span>
          <div>
            <h3 id="aopd-invitations-heading">Invitations</h3>
            <p>Pending invitations expire after seven days. Existing invitations without an expiry remain valid.</p>
          </div>
        </div>
        <div className="aopd-invitation-summary">
          <span>{pendingCount} pending</span>
          <span>{acceptedCount} accepted</span>
          <span>{expiredCount} expired</span>
        </div>
        {loading && <p className="aopd-member-empty" role="status">Loading invitations…</p>}
        {!loading && visibleInvitations.length === 0 && (
          <p className="aopd-member-empty">{invitations.length ? 'No invitations match your search.' : 'No invitations have been recorded for this facility.'}</p>
        )}
        {!loading && visibleInvitations.length > 0 && (
          <div className="aopd-member-table-wrap">
            <table className="aopd-member-table aopd-invitation-table">
              <thead>
                <tr>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Date created</th>
                  <th scope="col">Expires</th>
                  <th scope="col"><span className="aopd-visually-hidden">Invitation actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visibleInvitations.map((invitation) => {
                  const status = invitationStatus(invitation);
                  return (
                    <tr key={invitation.id}>
                      <td><span className="aopd-member-email">{invitation.email}</span></td>
                      <td><span className={roleClass(invitation.role)}>{formatRole(invitation.role)}</span></td>
                      <td><span className={`aopd-member-status is-${status}`}>{INVITATION_LABELS[status] || status}</span></td>
                      <td><time dateTime={invitation.created_at}>{formatTimestamp(invitation.created_at)}</time></td>
                      <td>{invitation.expires_at ? <time dateTime={invitation.expires_at}>{formatTimestamp(invitation.expires_at)}</time> : 'No expiry set'}</td>
                      <td>
                        {status === 'pending' && (
                          <button
                            type="button"
                            className="aopd-member-text-action"
                            onClick={() => handleRevoke(invitation)}
                            disabled={busy}
                          >
                            <UserMinus aria-hidden="true" /> Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="aopd-member-card" aria-labelledby="aopd-activity-heading">
        <div className="aopd-member-card-heading aopd-member-table-heading">
          <span className="aopd-member-icon"><Activity aria-hidden="true" /></span>
          <div>
            <h3 id="aopd-activity-heading">Membership activity</h3>
            <p>Audit events are recorded by database triggers for membership and invitation changes.</p>
          </div>
        </div>
        {loading && <p className="aopd-member-empty" role="status">Loading activity…</p>}
        {!loading && activity.length === 0 && (
          <p className="aopd-member-empty">No member changes have been recorded yet.</p>
        )}
        {!loading && activity.length > 0 && (
          <ol className="aopd-member-activity-list">
            {activity.map((event) => (
              <li key={event.id}>
                <span className="aopd-member-activity-icon"><Clock3 aria-hidden="true" /></span>
                <div>
                  <strong>{ACTIVITY_LABELS[event.action] || 'Membership event'}</strong>
                  <span>{event.subject_email || 'Member account'}{event.previous_role && event.new_role && event.previous_role !== event.new_role ? ` · ${formatRole(event.previous_role)} → ${formatRole(event.new_role)}` : ''}</span>
                  <small>By {event.actor_email || 'System'} · {formatTimestamp(event.occurred_at, true)}</small>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
