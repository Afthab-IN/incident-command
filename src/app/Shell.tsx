import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ROLE_INFO, siteNames, TYPES } from '../domain/catalog';
import { isActive } from '../domain/lifecycle';
import { ROLES } from '../domain/types';
import { Btn, clockText, Digits, Modal, SevBadge } from '../ui/kit';
import { useNow } from './hooks';
import { useStore } from './store';

const NAV = [
  { to: '/', label: 'Command deck', end: true },
  { to: '/incidents', label: 'Incidents' },
  { to: '/breach', label: 'Breach clock' },
  { to: '/actions', label: 'Action items' },
  { to: '/metrics', label: 'Metrics' },
  { to: '/playbooks', label: 'Playbooks' },
];

function LiveClock() {
  const now = useNow();
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  const zone =
    new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
      .formatToParts(d)
      .find((x) => x.type === 'timeZoneName')?.value ?? '';
  return (
    <div className="liveclock" role="group" aria-label="Current time">
      <Digits
        text={`${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`}
        className="liveclock-time"
      />
      <span className="liveclock-zone">{zone}</span>
    </div>
  );
}

function Ticker() {
  const { data } = useStore();
  const now = useNow();
  const active = data.incidents
    .filter(isActive)
    .sort((a, b) => a.severity - b.severity || a.declaredAt.localeCompare(b.declaredAt));
  if (!active.length) {
    return (
      <section className="ticker ticker-quiet" data-testid="ticker" aria-label="Active incidents">
        <span>No active incidents</span>
      </section>
    );
  }
  return (
    <section
      aria-label="Active incidents"
      className={`ticker ${active.some((i) => i.severity === 1) ? 'ticker-sev1' : ''}`}
      data-testid="ticker"
    >
      <span className="ticker-head">Active {active.length}</span>
      <ul>
        {active.map((i) => (
          <li key={i.id}>
            <Link to={`/incidents/${i.id}`}>
              <SevBadge sev={i.severity} size="sm" />
              <span className="ticker-id">{i.id}</span>
              <span className="ticker-type">{TYPES[i.type].short}</span>
              <span className="ticker-site">{siteNames(i.sites)}</span>
              <Digits text={clockText(now - Date.parse(i.declaredAt))} className="ticker-clock" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoleSwitcher() {
  const { role, setRole, peers, data } = useStore();
  return (
    <div className="roleswitch">
      <div className="roleswitch-group" role="radiogroup" aria-label="Acting as">
        <span className="roleswitch-label" aria-hidden="true">
          Acting as
        </span>
        {ROLES.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={role === r}
            tabIndex={role === r ? 0 : -1}
            onKeyDown={(e) => {
              if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
              e.preventDefault();
              const index = ROLES.indexOf(r);
              const direction = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
              const next =
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? ROLES.length - 1
                    : (index + direction + ROLES.length) % ROLES.length;
              setRole(ROLES[next]!);
              e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
            }}
            className={`roleswitch-btn ${role === r ? 'on' : ''}`}
            onClick={() => setRole(r)}
            title={ROLE_INFO[r].duty}
          >
            {ROLE_INFO[r].short}
          </button>
        ))}
      </div>
      <div className="presence" data-testid="presence" title="Other open tabs of this app, synced live">
        {peers.length ? (
          <>
            <span className="presence-count">{peers.length + 1} tabs live</span>
            <span className="presence-list">
              {peers.map((p) => {
                const inc = p.incidentId ? data.incidents.find((i) => i.id === p.incidentId) : null;
                return (
                  <span key={p.tab} className="presence-peer">
                    {ROLE_INFO[p.role as keyof typeof ROLE_INFO]?.short ?? p.role}
                    {inc ? ` in ${inc.id}` : ''}
                  </span>
                );
              })}
            </span>
          </>
        ) : (
          <span className="presence-count presence-solo">1 tab</span>
        )}
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { notices, dismiss, reset } = useStore();
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const loc = useLocation();
  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [loc.pathname]);

  return (
    <div className={'app relay-app' + (loc.pathname === '/' ? ' relay-home' : '')}>
      <a
        href="#main"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          const main = document.getElementById('main');
          main?.focus();
          main?.scrollIntoView({ block: 'start' });
        }}
      >
        Skip to content
      </a>
      <header className="top">
        <Link to="/" className="brand" aria-label="Incident Command home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 36 36" fill="none">
              <path
                d="M3 18h8l4-10 7 20 4-10h7"
                stroke="currentColor"
                strokeWidth="2.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M4 7h6m16 22h6"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity=".45"
              />
            </svg>
          </span>
          <span className="brand-text">
            <span className="brand-name">
              relay<span className="relay-product">Incident Command</span>
            </span>
            <span className="brand-org">Cedarline Health IT</span>
          </span>
        </Link>
        <LiveClock />
        <RoleSwitcher />
        <Link to="/declare" className="btn btn-primary btn-md top-declare">
          Declare incident
        </Link>
        <button
          type="button"
          className="menu-btn"
          aria-expanded={menu}
          aria-controls="mainnav"
          onClick={() => setMenu((m) => !m)}
        >
          Menu
        </button>
      </header>
      {loc.pathname !== '/' && <Ticker />}
      <nav id="mainnav" className={`nav ${menu ? 'nav-open' : ''}`} aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive: a }) => (a ? 'on' : '')}>
            {n.label}
          </NavLink>
        ))}
        <Link to="/declare" className="nav-declare">
          Declare incident
        </Link>
      </nav>
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="foot">
        <p>
          Cedarline Health is fictional. All people, incidents and patient counts are invented. Data stays in
          this browser (IndexedDB); nothing is sent anywhere.
        </p>
        <Btn kind="quiet" size="sm" onClick={() => setConfirm(true)}>
          Reset demo data
        </Btn>
        <a href="https://afthab-in.github.io/" className="foot-link">
          Built by Syed Afthab
        </a>
      </footer>
      <div className="toasts" role="status" aria-live="polite">
        {notices.map((n) => (
          <div key={n.id} className={`toast toast-${n.tone}`}>
            <span>{n.text}</span>
            <button type="button" onClick={() => dismiss(n.id)} aria-label="Dismiss message">
              Dismiss
            </button>
          </div>
        ))}
      </div>
      <Modal open={confirm} title="Reset demo data?" onClose={() => setConfirm(false)}>
        <p>
          This deletes everything you changed in this browser and reseeds the demo. The live incidents restart
          with their clocks counting from now. Other open tabs reload too.
        </p>
        <div className="row-actions">
          <Btn
            kind="danger"
            onClick={async () => {
              setConfirm(false);
              await reset();
            }}
          >
            Reset everything
          </Btn>
          <Btn onClick={() => setConfirm(false)}>Keep my changes</Btn>
        </div>
      </Modal>
    </div>
  );
}
