import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  HybridClock,
  isSyncMessage,
  livePeers,
  mergeEvents,
  mergeInto,
  newestStamp,
  upsertPresence,
  type Presence,
  type SyncMessage,
} from '../domain/sync';
import type { Role, Stamped } from '../domain/types';
import { ROLES } from '../domain/types';
import { IncidentDB } from '../data/db';
import { PEOPLE } from '../data/people';
import * as repo from '../data/repo';

export interface Notice {
  id: number;
  text: string;
  tone: 'ok' | 'warn' | 'error';
}

type OpResult = repo.Changes | { changes: repo.Changes } | void;

function toChanges(r: OpResult): repo.Changes | null {
  if (!r) return null;
  return 'changes' in r ? r.changes : r;
}

interface StoreValue {
  data: repo.Snapshot;
  db: IncidentDB;
  tabId: string;
  role: Role;
  setRole: (r: Role) => void;
  peers: Presence[];
  setViewing: (incidentId: string | null) => void;
  name: (id: string | null | undefined) => string;
  /** Runs a write as the current role, applies and broadcasts what changed, and reports errors. */
  run: <R extends OpResult>(
    fn: (db: IncidentDB, actor: repo.Actor) => Promise<R>,
    success?: string | ((r: R) => string),
  ) => Promise<R | undefined>;
  reset: () => Promise<void>;
  setStartHereHidden: (hidden: boolean) => Promise<void>;
  notices: Notice[];
  notify: (text: string, tone?: Notice['tone']) => void;
  dismiss: (id: number) => void;
  syncEvents: number;
}

const Ctx = createContext<StoreValue | null>(null);
const db = new IncidentDB();
const CHANNEL = 'incident-command-sync';

function makeTabId(): string {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return `t${a[0]!.toString(36)}${a[1]!.toString(36)}`.slice(0, 10);
}

function initialRole(): Role {
  const fromUrl = new URLSearchParams(window.location.search).get('as');
  if (fromUrl && (ROLES as readonly string[]).includes(fromUrl)) return fromUrl as Role;
  const saved = sessionStorage.getItem('ic-role');
  return saved && (ROLES as readonly string[]).includes(saved) ? (saved as Role) : 'ic';
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<repo.Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [role, setRoleState] = useState<Role>(initialRole);
  const [peers, setPeers] = useState<Presence[]>([]);
  const [syncEvents, setSyncEvents] = useState(0);
  const tabId = useMemo(makeTabId, []);
  const clock = useMemo(() => new HybridClock(tabId), [tabId]);
  const channel = useRef<BroadcastChannel | null>(null);
  const viewing = useRef<string | null>(null);
  const roleRef = useRef(role);
  const seq = useRef(0);

  const reload = useCallback(async () => setData(await repo.loadSnapshot(db)), []);

  useEffect(() => {
    repo
      .ensureSeeded(db)
      .then(reload)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [reload]);

  const notify = useCallback((text: string, tone: Notice['tone'] = 'ok') => {
    const id = ++seq.current;
    setNotices((n) => [...n.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), tone === 'error' ? 9000 : 5000);
  }, []);
  const dismiss = useCallback((id: number) => setNotices((n) => n.filter((x) => x.id !== id)), []);

  const applyPuts = useCallback(
    (
      puts: { table: repo.Changes['puts'][number]['table']; records: Stamped[] }[],
      events: repo.Changes['events'],
    ) => {
      setData((prev) => {
        if (!prev) return prev;
        const next = { ...prev };
        for (const p of puts) {
          for (const r of p.records) clock.observe(newestStamp(r));
          // Each table holds one record type; the merge is generic over Stamped.
          (next as unknown as Record<string, Stamped[]>)[p.table] = mergeInto(
            (prev as unknown as Record<string, Stamped[]>)[p.table] ?? [],
            p.records,
          );
        }
        if (events.length) next.events = mergeEvents(prev.events, events);
        return next;
      });
    },
    [clock],
  );

  const post = useCallback((m: SyncMessage) => channel.current?.postMessage(m), []);

  const announce = useCallback(() => {
    const p: Presence = {
      tab: tabId,
      role: roleRef.current,
      personId: '',
      incidentId: viewing.current,
      seenAt: Date.now(),
    };
    post({ type: 'presence', from: tabId, presence: p });
  }, [post, tabId]);

  // Cross-tab sync: every tab shares the IndexedDB; this channel tells the others what changed.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL);
    channel.current = ch;
    const known = new Set<string>();
    ch.onmessage = (ev: MessageEvent<unknown>) => {
      const m = ev.data;
      if (!isSyncMessage(m) || m.from === tabId) return;
      switch (m.type) {
        case 'put':
          applyPuts([{ table: m.table, records: m.records }], []);
          setSyncEvents((n) => n + 1);
          break;
        case 'events':
          applyPuts([], m.events);
          setSyncEvents((n) => n + 1);
          break;
        case 'presence':
          setPeers((ps) => upsertPresence(ps, { ...m.presence, seenAt: Date.now() }));
          if (!known.has(m.from)) {
            known.add(m.from);
            announce();
          }
          break;
        case 'bye':
          known.delete(m.from);
          setPeers((ps) => ps.filter((p) => p.tab !== m.from));
          break;
        case 'reset':
          void reload();
          break;
      }
    };
    announce();
    const beat = window.setInterval(() => {
      announce();
      setPeers((ps) => livePeers(ps, tabId, Date.now()));
    }, 4000);
    const bye = () => post({ type: 'bye', from: tabId });
    window.addEventListener('pagehide', bye);
    return () => {
      bye();
      window.clearInterval(beat);
      window.removeEventListener('pagehide', bye);
      ch.close();
      channel.current = null;
    };
  }, [announce, applyPuts, post, reload, tabId]);

  const setRole = useCallback(
    (r: Role) => {
      roleRef.current = r;
      setRoleState(r);
      sessionStorage.setItem('ic-role', r);
      announce();
    },
    [announce],
  );

  const setViewing = useCallback(
    (id: string | null) => {
      if (viewing.current === id) return;
      viewing.current = id;
      announce();
    },
    [announce],
  );

  const run = useCallback(
    async <R extends OpResult>(
      fn: (d: IncidentDB, actor: repo.Actor) => Promise<R>,
      success?: string | ((r: R) => string),
    ) => {
      try {
        const actor: repo.Actor = { role: roleRef.current, tick: () => clock.tick(), now: new Date() };
        const r = await fn(db, actor);
        const changes = toChanges(r);
        if (changes) {
          applyPuts(changes.puts, changes.events);
          for (const p of changes.puts)
            post({ type: 'put', from: tabId, table: p.table, records: p.records });
          if (changes.events.length) post({ type: 'events', from: tabId, events: changes.events });
        }
        if (success) notify(typeof success === 'string' ? success : success(r));
        return r;
      } catch (e) {
        notify(
          e instanceof Error ? e.message : String(e),
          e instanceof repo.PermissionError ? 'warn' : 'error',
        );
        return undefined;
      }
    },
    [applyPuts, clock, notify, post, tabId],
  );

  const reset = useCallback(async () => {
    await repo.resetDemo(db);
    await reload();
    post({ type: 'reset', from: tabId });
    notify('Demo data reset. Clocks restarted from now.');
  }, [notify, post, reload, tabId]);

  const setStartHereHidden = useCallback(async (hidden: boolean) => {
    await repo.hideStartHere(db, hidden);
    setData((p) => (p ? { ...p, meta: { ...p.meta, startHereHidden: hidden } } : p));
  }, []);

  const people = useMemo(() => new Map(PEOPLE.map((p) => [p.id, p])), []);
  const name = useCallback(
    (id: string | null | undefined) => (id ? (people.get(id)?.name ?? id) : ''),
    [people],
  );

  if (error) {
    return (
      <div className="boot" role="alert">
        <h1>Could not open the local database</h1>
        <p>{error}</p>
        <p>
          This demo stores its data in your browser (IndexedDB). Private browsing modes sometimes block it.
        </p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="boot" aria-busy="true">
        <p className="boot-mark">INCIDENT COMMAND</p>
        <p>Loading the incident board</p>
      </div>
    );
  }

  const value: StoreValue = {
    data,
    db,
    tabId,
    role,
    setRole,
    peers: livePeers(peers, tabId, Date.now()),
    setViewing,
    name,
    run,
    reset,
    setStartHereHidden,
    notices,
    notify,
    dismiss,
    syncEvents,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
