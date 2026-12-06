import React from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  CalendarRange,
  ClipboardList,
  LayoutDashboard,
  ShieldCheck,
} from 'lucide-react';
import packageJson from '../../package.json';
import './DeveloperCredit.css';

const QUICK_LINKS = [
  { to: '/adult-opd', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/adult-opd/monthly', label: 'Monthly report', icon: ClipboardList },
  { to: '/adult-opd/yearly', label: 'Yearly report', icon: CalendarRange },
  { to: '/adult-opd/help', label: 'Help center', icon: ShieldCheck },
];

function HealthcareMark() {
  return (
    <span className="aopd-footer-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <circle cx="24" cy="24" r="23" fill="white" />
        <path d="M21 11h6v10h10v6H27v10h-6V27H11v-6h10z" fill="#0871df" />
        <path d="M10 31c4 1 7 4 9 9-5-1-8-4-9-9Zm28 0c-4 1-7 4-9 9 5-1 8-4 9-9Z" fill="#1bb67b" />
      </svg>
    </span>
  );
}

export default function DeveloperCredit({ healthCenterName, facilityId }) {
  const centerName = healthCenterName?.trim() || 'Health Center not set';
  const currentYear = new Date().getFullYear();

  return (
    <footer className="aopd-app-footer">
      <div className="aopd-footer-main">
        <Link className="aopd-footer-brand" to="/adult-opd" aria-label="OPD Monthly Reporting System home">
          <HealthcareMark />
          <span>
            <strong>OPD Monthly</strong>
            <small>Reporting System</small>
          </span>
        </Link>

        <div className="aopd-footer-facility">
          <Building2 size={17} aria-hidden="true" />
          <span>
            <small>Health Center</small>
            <strong title={centerName}>{centerName}</strong>
          </span>
        </div>

        <nav className="aopd-footer-navigation" aria-label="Footer quick navigation">
          <span className="aopd-footer-nav-title">Quick links</span>
          <div>
            {QUICK_LINKS.map(({ to, label, icon: Icon }) => (
              <Link to={to} key={to}>
                <Icon size={15} aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        </nav>

        <span className="aopd-footer-version">Version {packageJson.version}</span>
      </div>

      <div className="aopd-footer-meta">
        <span>© {currentYear} OPD Monthly Reporting System</span>
        <span>
          <CalendarRange size={15} aria-hidden="true" />
          Ethiopian Calendar
        </span>
        <span>
          <ShieldCheck size={15} aria-hidden="true" />
          {facilityId ? 'Facility-secured access' : 'Secure workspace'}
        </span>
      </div>
    </footer>
  );
}
