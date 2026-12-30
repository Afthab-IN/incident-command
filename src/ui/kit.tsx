import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { sevLabel } from '../domain/severity';
import { clockParts } from '../domain/time';
import type { Severity } from '../domain/types';

export function SevBadge({ sev, size = 'md' }: { sev: Severity; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  return (
    <span className={`sev sev-${sev} sev-${size}`} aria-label={`Severity ${sev}`}>
      {sevLabel(sev)}
    </span>
  );
}

/** Text with fixed-width digits, so ticking clocks never jitter. */
export function Digits({ text, className }: { text: string; className?: string }) {
  return (
    <span className={`digits ${className ?? ''}`} aria-label={text}>
      {[...text].map((ch, k) => (
        <span key={k} className={/\d/.test(ch) ? 'dg' : 'dp'} aria-hidden="true">
          {ch}
        </span>
      ))}
    </span>
  );
}

const p2 = (n: number) => String(n).padStart(2, '0');

/** Elapsed or remaining time as a clock: 02:07:45, or 3d 02:07 when past a day. */
export function clockText(ms: number): string {
  const c = clockParts(ms);
  if (c.days > 0) return `${c.days}d ${p2(c.hours)}:${p2(c.minutes)}`;
  return `${p2(c.hours)}:${p2(c.minutes)}:${p2(c.seconds)}`;
}

export function BigClock({
  label,
  ms,
  tone = 'plain',
  sub,
  testId,
}: {
  label: string;
  ms: number;
  tone?: 'plain' | 'alert' | 'muted';
  sub?: ReactNode;
  testId?: string;
}) {
  return (
    <div className={`bigclock bigclock-${tone}`} data-testid={testId}>
      <span className="bigclock-label">{label}</span>
      <Digits text={`${ms < 0 ? '-' : ''}${clockText(Math.abs(ms))}`} className="bigclock-value" />
      {sub ? <span className="bigclock-sub">{sub}</span> : null}
    </div>
  );
}

export function Btn({
  children,
  kind = 'ghost',
  size = 'md',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'primary' | 'ghost' | 'quiet' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <button type="button" {...rest} className={`btn btn-${kind} btn-${size} ${rest.className ?? ''}`}>
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className={`field ${error ? 'field-error' : ''}`}>
      <label className="field-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <p className="field-hint">{hint}</p> : null}
      {error ? (
        <p className="field-err" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="pagehead">
      <div>
        <h1>{title}</h1>
        {sub ? <p className="pagehead-sub">{sub}</p> : null}
      </div>
      {actions ? <div className="pagehead-actions">{actions}</div> : null}
    </header>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children ? <div className="empty-body">{children}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'modal-wide' : ''}`}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {open ? (
        <>
          <div className="modal-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="modal-x" onClick={onClose} aria-label="Close dialog">
              Close
            </button>
          </div>
          <div className="modal-body">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  testId,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'alert' | 'ok';
  testId?: string;
}) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value" data-testid={testId}>
        {value}
      </span>
      {sub ? <span className="stat-sub">{sub}</span> : null}
    </div>
  );
}

export function Denied({ text }: { text: string }) {
  return (
    <p className="denied" role="note">
      {text}
    </p>
  );
}

export function NotLegalAdvice({ text }: { text: string }) {
  return (
    <p className="legal" role="note">
      <strong>Not legal advice.</strong> {text}
    </p>
  );
}

/** A text box that saves when it loses focus, and follows remote changes while not being edited. */
export function SavedText({
  id,
  label,
  value,
  onSave,
  disabled,
  rows = 2,
  hint,
  single,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onSave: (v: string) => void;
  disabled?: boolean;
  rows?: number;
  hint?: ReactNode;
  single?: boolean;
}) {
  const [v, setV] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setV(value);
  }, [value, editing]);
  const common = {
    id,
    value: v,
    disabled,
    onFocus: () => setEditing(true),
    onBlur: () => {
      setEditing(false);
      if (v !== value) onSave(v);
    },
  };
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      {single ? (
        <input {...common} onChange={(e) => setV(e.target.value)} />
      ) : (
        <textarea {...common} rows={rows} onChange={(e) => setV(e.target.value)} />
      )}
    </Field>
  );
}
