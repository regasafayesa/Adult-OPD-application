import React from 'react';
import { useLocation } from 'react-router-dom';
import {
  Activity,
  Bell,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  CircleHelp,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  ScanText,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import DeveloperCredit from './DeveloperCredit';
import { getPlatformApprovalSummary } from '../../services/facilityAccess';
import './AdultOpdLayout.css';

const NAV_GROUPS = [
  {
    label: 'Main',
    items: [
      { to: '/adult-opd', label: 'Dashboard', icon: LayoutDashboard, end: true },
      {
        to: '/adult-opd/entry',
        label: 'Patient Entry',
        icon: UserPlus,
        roles: ['owner', 'admin', 'data_entry', 'local demo'],
      },
      { to: '/adult-opd/records', label: 'Patient Records', icon: ClipboardList },
      {
        to: '/adult-opd/document-scanner',
        label: 'AI Document Scanner',
        icon: ScanText,
        roles: ['owner', 'admin', 'data_entry'],
      },
    ],
  },
  {
    label: 'Reports',
    items: [
      { to: '/adult-opd/monthly', label: 'Monthly Reports', icon: CalendarDays },
      { to: '/adult-opd/yearly', label: 'Yearly Report', icon: CalendarRange },
      { to: '/adult-opd/pict', label: 'PICT Reporting', icon: HeartPulse },
      {
        to: '/adult-opd/screening',
        label: 'Hypertension & Diabetes Screening',
        icon: Activity,
        roles: ['owner', 'admin', 'data_entry', 'viewer'],
      },
    ],
  },
  {
    label: 'Management',
    items: [
      { to: '/adult-opd/diagnoses', label: 'Diagnoses', icon: Stethoscope },
      {
        to: '/adult-opd/members',
        label: 'Facility Members',
        icon: Users,
        roles: ['owner', 'admin'],
      },
      { to: '/adult-opd/settings', label: 'Settings', icon: Settings },
    ],
  },
  {
    label: 'Administration',
    items: [
      {
        to: '/adult-opd/platform-admin',
        label: 'Platform Approval',
        icon: ShieldCheck,
        platformAdmin: true,
      },
    ],
  },
  {
    label: 'Support',
    items: [
      { to: '/adult-opd/help', label: 'Help & Support', icon: CircleHelp },
    ],
  },
];

const PAGE_GROUPS = NAV_GROUPS.flatMap((group) => group.items.map((item) => ({
  ...item,
  group: group.label,
})));

function HealthcareMark() {
  return (
    <span className="aopd-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <circle cx="24" cy="24" r="23" fill="white" />
        <path d="M21 11h6v10h10v6H27v10h-6V27H11v-6h10z" fill="#0871df" />
        <path d="M10 31c4 1 7 4 9 9-5-1-8-4-9-9Zm28 0c-4 1-7 4-9 9 5-1 8-4 9-9Z" fill="#1bb67b" />
      </svg>
    </span>
  );
}

function displayRole(role) {
  return role ? role.replace(/_/g, ' ') : 'Facility member';
}

export default function AdultOpdLayout({
  children,
  NavLink,
  hasDemoRecords,
  healthCenterName,
  facilityId,
  role,
  userEmail,
  userName,
  onSignOut,
  isLocalDemo = false,
  syncError = '',
  syncErrorKind = '',
  syncRestored = false,
  isOnline = true,
  facilities = [],
  onFacilityChange,
  isPlatformAdmin = false,
}) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState('');
  const [approvalNotificationCount, setApprovalNotificationCount] = React.useState(null);
  const [approvalNotificationError, setApprovalNotificationError] = React.useState('');

  React.useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  React.useEffect(() => {
    if (!mobileOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape') setMobileOpen(false);
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  const isPlatformApprovalPage = location.pathname.startsWith('/adult-opd/platform-admin');

  React.useEffect(() => {
    if (!isPlatformApprovalPage || !isPlatformAdmin) return undefined;
    let active = true;
    const refreshNotificationCount = async () => {
      try {
        const summary = await getPlatformApprovalSummary();
        if (active) {
          setApprovalNotificationCount(summary.pending_count);
          setApprovalNotificationError('');
        }
      } catch (error) {
        if (active) {
          setApprovalNotificationError(error.message || 'Could not load approval notifications.');
        }
      }
    };
    refreshNotificationCount();
    window.addEventListener('platform-approval-updated', refreshNotificationCount);
    return () => {
      active = false;
      window.removeEventListener('platform-approval-updated', refreshNotificationCount);
    };
  }, [isPlatformAdmin, isPlatformApprovalPage]);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError('');
    try {
      await onSignOut();
    } catch (error) {
      setSignOutError(error.message || 'Could not sign out. Please retry.');
    } finally {
      setSigningOut(false);
    }
  }

  const accountName = userName || userEmail || 'Account';
  const currentPage = PAGE_GROUPS.find((item) => (
    item.end
      ? location.pathname === item.to
      : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
  ));
  const pageTitle = currentPage?.label || (
    location.pathname.startsWith('/adult-opd/help') ? 'Help Center' : 'OPD Workspace'
  );
  const pageGroup = currentPage?.group || 'Support';

  return (
    <div className={`aopd-shell${isPlatformApprovalPage ? ' is-platform-approval' : ''}`}>
      <header className="platform-masthead">
        <button
          type="button"
          className="aopd-menu-control aopd-mobile-menu"
          onClick={() => setMobileOpen((value) => !value)}
          aria-expanded={mobileOpen}
          aria-controls="aopd-sidebar"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <NavLink to="/adult-opd" end className="platform-masthead-brand">
          <HealthcareMark />
          <span><strong>OPD Monthly</strong><small>Reporting System</small></span>
        </NavLink>
        <p className="platform-masthead-slogan">Better Data. Better Health.</p>
        {isPlatformAdmin ? (
          <details className="platform-notification-menu">
            <summary aria-label={`${approvalNotificationCount ?? 'Loading'} pending approvals`}>
              <Bell aria-hidden="true" />
              <span>{approvalNotificationCount ?? '…'}</span>
            </summary>
            <div>
              <strong>Facility approvals</strong>
              {approvalNotificationError
                ? <p role="alert">{approvalNotificationError}</p>
                : <p>{approvalNotificationCount ?? 'Loading'} application(s) awaiting review.</p>}
              <NavLink to="/adult-opd/platform-admin?tab=pending">Review pending applications</NavLink>
            </div>
          </details>
        ) : <span className="platform-notification-placeholder" aria-hidden="true" />}
        <details className="aopd-profile-menu platform-masthead-profile">
          <summary aria-label="Open user profile menu">
            <span className="aopd-avatar" aria-hidden="true">{accountName.charAt(0).toUpperCase()}</span>
            <span className="aopd-profile-summary">
              <strong>{accountName}</strong>
              <small>{isPlatformAdmin ? 'Platform Admin' : displayRole(role)}</small>
            </span>
            <ChevronDown className="aopd-profile-chevron" aria-hidden="true" />
          </summary>
          <div className="aopd-profile-dropdown">
            <strong>{accountName}</strong>
            <span>{userEmail || (isLocalDemo ? 'Local demo account' : '')}</span>
            <span className="aopd-account-role">{isPlatformAdmin ? 'Platform Admin' : displayRole(role)}</span>
            {onSignOut && (
              <button type="button" onClick={handleSignOut} disabled={signingOut}>
                <LogOut aria-hidden="true" />
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            )}
          </div>
        </details>
      </header>

      {mobileOpen && (
        <button
          type="button"
          className="aopd-sidebar-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        id="aopd-sidebar"
        className={`aopd-sidebar${mobileOpen ? ' is-open' : ''}`}
        aria-label="Main navigation"
      >
        <nav className="aopd-navigation" aria-label="Application">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => (
              (!item.roles || item.roles.includes(role))
              && (!item.platformAdmin || isPlatformAdmin)
            ));
            if (!visibleItems.length) return null;
            return (
              <section className="aopd-nav-group" key={group.label}>
                <h2 className="aopd-nav-heading">{group.label}</h2>
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) => `aopd-nav-link${isActive ? ' is-active' : ''}`}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon className="aopd-nav-icon" aria-hidden="true" />
                      <span className="aopd-nav-label">{item.label}</span>
                    </NavLink>
                  );
                })}
              </section>
            );
          })}
        </nav>

        <div className="aopd-sidebar-footer">
          <div className="aopd-sidebar-account">
            <span className="aopd-avatar" aria-hidden="true">{accountName.charAt(0).toUpperCase()}</span>
            <div className="aopd-sidebar-account-copy">
              <strong title={accountName}>{accountName}</strong>
              <span>{isPlatformAdmin ? 'Platform Admin' : displayRole(role)}</span>
            </div>
            {onSignOut && (
              <button
                type="button"
                className="aopd-sidebar-signout"
                onClick={handleSignOut}
                disabled={signingOut}
                title={signingOut ? 'Signing out' : 'Logout'}
                aria-label={signingOut ? 'Signing out' : 'Logout'}
              >
                <LogOut aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="aopd-sidebar-brand-footer">
            <HealthcareMark />
            <span>
              <strong>OPD Monthly</strong>
              <small>{healthCenterName || 'Reporting System'}</small>
              <small>Better Data. Better Health.</small>
            </span>
          </div>
        </div>
      </aside>

      <div className="aopd-main">
        <header className="aopd-topbar">
          <div className="aopd-page-heading">
            <p className="aopd-breadcrumb">{pageGroup} <span aria-hidden="true">/</span> {pageTitle}</p>
            <h1>{pageTitle}</h1>
          </div>

          {facilities.length > 1 && (
            <label className="aopd-active-facility">
              <span>Active facility</span>
              <select
                value={facilityId || ''}
                onChange={(event) => onFacilityChange?.(event.target.value)}
              >
                {facilities.map((facility) => (
                  <option key={facility.facilityId} value={facility.facilityId}>
                    {facility.healthCenterName || 'Health facility'}
                  </option>
                ))}
              </select>
            </label>
          )}

          <NavLink to="/adult-opd/help" className="aopd-help-launch" aria-label="Open Help Center">
            <span aria-hidden="true">?</span>
            <span>Help</span>
          </NavLink>
        </header>

        {signOutError && <p className="aopd-auth-error aopd-signout-error" role="alert">{signOutError}</p>}
        {!isOnline && (
          <p className="aopd-auth-error" role="status">
            Offline: changes that require Supabase will not sync until the internet connection returns.
          </p>
        )}
        {syncError && (
          <p className="aopd-auth-error" role="alert">
            {syncErrorKind === 'network'
              ? 'Internet connection problem'
              : syncErrorKind === 'supabase'
                ? 'Supabase synchronization error'
                : 'Cloud synchronization issue'}: {syncError}
          </p>
        )}
        {isOnline && !syncError && syncRestored && (
          <p className="aopd-success" role="status">
            Connection restored and facility data synchronized.
          </p>
        )}
        {hasDemoRecords && (
          <div className="aopd-demo-banner" role="status">
            DEMO DATA — NOT REAL PATIENT DATA
          </div>
        )}
        <div className="aopd-content">{children}</div>
        <DeveloperCredit healthCenterName={healthCenterName} facilityId={facilityId} />
      </div>
    </div>
  );
}
