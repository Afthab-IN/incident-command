import { useEffect, useMemo, useRef, useState } from 'react';
import { AUDIENCES, EVENT_INFO, ROLE_INFO } from '../../domain/catalog';
import { toCsv } from '../../domain/csv';
import { parseQuickAdd, type QuickKind } from '../../domain/quickadd';
import { formatStamp, formatTime, localDate, minutesBetween } from '../../domain/time';
import type { EventKind, Incident } from '../../domain/types';
import { logEvent } from '../../data/repo';
import { download, useNow } from '../../app/hooks';
import { useStore } from '../../app/store';
import { Btn, Empty } from '../../ui/kit';

const KINDS: { kind: QuickKind; label: string; prefix: string }[] = [
  { kind: 'event', label: 'Event', prefix: 'e:' },
  { kind: 'decision', label: 'Decision', prefix: 'd:' },
  { kind: 'action', label: 'Action', prefix: 'a:' },
  { kind: 'note', label: 'Note', prefix: 'n:' },
];

const FILTERS: { id: string; label: string; kinds: EventKind[] | null }[] = [
  { id: 'all', label: 'All', kinds: null },
  { id: 'decisions', label: 'Decisions', kinds: ['decision'] },
  { id: 'actions', label: 'Actions', kinds: ['action', 'runbook'] },
  { id: 'updates', label: 'Updates', kinds: ['update'] },
  {
    id: 'system',
    label: 'Status and severity',
    kinds: ['detected', 'declared', 'severity', 'status', 'role', 'breach'],
  },
];

export function Timeline({ i }: { i: Incident }) {
  const { data, run, name } = useStore();
  const now = useNow();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<QuickKind>('event');
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // "/" jumps to the quick-add line from anywhere in the room.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const preview = text.trim() ? parseQuickAdd(text, new Date(now), kind) : null;
  const events = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)?.kinds ?? null;
    return data.events
      .filter((e) => e.incidentId === i.id && (!f || f.includes(e.kind)))
      .slice()
      .reverse();
  }, [data.events, filter, i.id]);

  const submit = async () => {
    const r = parseQuickAdd(text, new Date(), kind);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    const ok = await run((db, a) => logEvent(db, i.id, { kind: r.kind, text: r.text, at: r.at }, a));
    if (ok) {
      setText('');
      input.current?.focus();
    }
  };

  const exportCsv = () => {
    const rows = data.events
      .filter((e) => e.incidentId === i.id)
      .map((e) => [
        e.at,
        e.loggedAt,
        EVENT_INFO[e.kind].label,
        e.text,
        name(e.by),
        e.role ? ROLE_INFO[e.role].label : '',
        e.audience ?? '',
      ]);
    download(
      `${i.id}-timeline.csv`,
      'text/csv',
      toCsv([['happened_at', 'logged_at', 'type', 'text', 'by', 'role', 'audience'], ...rows]),
    );
  };

  const today = localDate(now);
  return (
    <div className="timeline">
      <form
        className="quickadd"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="quickadd-kinds" role="radiogroup" aria-label="Entry type">
          {KINDS.map((k, n) => (
            <button
              key={k.kind}
              type="button"
              role="radio"
              aria-checked={kind === k.kind}
              tabIndex={kind === k.kind ? 0 : -1}
              onKeyDown={(e) => {
                if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key))
                  return;
                e.preventDefault();
                const next =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? KINDS.length - 1
                      : (n + (['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1) + KINDS.length) %
                        KINDS.length;
                setKind(KINDS[next]!.kind);
                e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
              }}
              className={kind === k.kind ? 'on' : ''}
              onClick={() => setKind(k.kind)}
              title={`Or start the line with ${k.prefix} (Alt+${n + 1})`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <div className="quickadd-line">
          <label htmlFor="quickadd" className="sr-only">
            Add to the timeline
          </label>
          <input
            id="quickadd"
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.altKey && /^[1-4]$/.test(e.key)) {
                e.preventDefault();
                setKind(KINDS[Number(e.key) - 1]!.kind);
              }
              if (e.key === 'Escape') setText('');
            }}
            placeholder="What happened? Press / to jump here, Enter to log"
            autoComplete="off"
            maxLength={520}
            aria-describedby="quickadd-help"
          />
          <Btn type="submit" kind="primary" disabled={!text.trim()}>
            Log
          </Btn>
        </div>
        <p id="quickadd-help" className="quickadd-help">
          {error ? (
            <span className="err" role="alert">
              {error}
            </span>
          ) : preview && preview.ok ? (
            <span>
              Will log a <strong>{EVENT_INFO[preview.kind].label.toLowerCase()}</strong> at{' '}
              {formatTime(preview.at.getTime())}
              {localDate(preview.at) !== today ? ' yesterday' : ''}.
            </span>
          ) : (
            <span>
              Prefix <kbd>d:</kbd> decision, <kbd>a:</kbd> action, <kbd>n:</kbd> note. Backdate with{' '}
              <kbd>14:05</kbd> or <kbd>-15m</kbd>.
            </span>
          )}
        </p>
      </form>

      <div className="timeline-tools">
        <div className="filters" role="group" aria-label="Filter timeline">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              className={filter === f.id ? 'on' : ''}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Btn size="sm" kind="quiet" onClick={exportCsv}>
          Export CSV
        </Btn>
      </div>

      {events.length ? (
        <ol className="tl" data-testid="timeline">
          {events.map((e) => {
            const off = Math.round(minutesBetween(i.detectedAt, e.at));
            return (
              <li key={e.id} className={`tl-${e.kind}`}>
                <time dateTime={e.at} className="tl-time">
                  {localDate(e.at) === today ? formatTime(e.at) : formatStamp(e.at)}
                  <span className="tl-off">
                    +{off >= 60 ? `${Math.floor(off / 60)}h${String(off % 60).padStart(2, '0')}` : `${off}m`}
                  </span>
                </time>
                <span className="tl-kind">{EVENT_INFO[e.kind].label}</span>
                <p className="tl-text">
                  {e.audience ? <span className="tl-aud">To {AUDIENCES[e.audience].label}: </span> : null}
                  {e.text}
                </p>
                <span className="tl-by">
                  {name(e.by)}
                  {e.role ? `, ${ROLE_INFO[e.role].short}` : ''}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <Empty title="Nothing in this view">
          <p>Try a different filter, or log the first entry above.</p>
        </Empty>
      )}
    </div>
  );
}
