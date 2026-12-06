import React from 'react';
import { useLocation } from 'react-router-dom';
import {
  Activity,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ClipboardList,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScanText,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import DeveloperCredit from './DeveloperCredit';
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
      { to: '/adult-opd/monthly', label: 'Monthly Report', icon: CalendarDays },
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
        label: 'Platform Approvals',
        icon: ShieldCheck,
        platformAdmin: true,
      },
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
  const [collapsed, setCollapsed] = React.useState(
    () => window.localStorage.getItem('adult-opd-sidebar-collapsed') === 'true',
  );
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState('');

  React.useEffect(() => {
    window.localStorage.setItem('adult-opd-sidebar-collapsed', String(collapsed));
  }, [collapsed]);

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
    <div className={`aopd-shell${collapsed ? ' is-collapsed' : ''}`}>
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
        <NavLink
          to="/adult-opd"
          end
          className="aopd-brand"
          title={collapsed ? 'OPD Monthly Reporting System' : undefined}
          onClick={() => setMobileOpen(false)}
        >
          <HealthcareMark />
          <span className="aopd-brand-copy">
            <strong>OPD Monthly</strong>
            <span>Reporting System</span>
            <small>{healthCenterName || 'Health Center'}</small>
          </span>
        </NavLink>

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
                      title={collapsed ? item.label : undefined}
                      aria-label={collapsed ? item.label : undefined}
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

        <div className="aopd-sidebar-account">
          <span className="aopd-avatar" aria-hidden="true">{accountName.charAt(0).toUpperCase()}</span>
          <div className="aopd-sidebar-account-copy">
            <strong title={accountName}>{accountName}</strong>
            <span>{displayRole(role)}</span>
          </div>
          {onSignOut && (
            <button
              type="button"
              className="aopd-sidebar-signout"
              onClick={handleSignOut}
              disabled={signingOut}
              title={signingOut ? 'Signing out' : 'Sign out'}
              aria-label={signingOut ? 'Signing out' : 'Sign out'}
            >
              <LogOut aria-hidden="true" />
            </button>
          )}
        </div>
      </aside>

      <div className="aopd-main">
        <header className="aopd-topbar">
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
          <button
            type="button"
            className="aopd-menu-control aopd-desktop-menu"
            onClick={() => setCollapsed((value) => !value)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          </button>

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

          <details className="aopd-profile-menu">
            <summary aria-label="Open user profile menu">
              <span className="aopd-avatar" aria-hidden="true">{accountName.charAt(0).toUpperCase()}</span>
              <span className="aopd-profile-summary">
                <strong>{accountName}</strong>
                <small>{displayRole(role)}</small>
              </span>
              <ChevronDown className="aopd-profile-chevron" aria-hidden="true" />
            </summary>
            <div className="aopd-profile-dropdown">
              <strong>{accountName}</strong>
              <span>{userEmail || (isLocalDemo ? 'Local demo account' : '')}</span>
              <span className="aopd-account-role">{displayRole(role)}</span>
              {onSignOut && (
                <button type="button" onClick={handleSignOut} disabled={signingOut}>
                  <LogOut aria-hidden="true" />
                  {signingOut ? 'Signing out…' : 'Sign out'}
                </button>
              )}
            </div>
          </details>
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
