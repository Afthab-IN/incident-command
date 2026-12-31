import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { localDate } from '../domain/time';
import { useStore } from './store';

// One shared one-second ticker for every clock on the page.
let now = Date.now();
const listeners = new Set<() => void>();
let timer: number | null = null;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (timer === null) {
    timer = window.setInterval(() => {
      now = Date.now();
      for (const l of listeners) l();
    }, 1000);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

/** The current time, re-rendering once a second. */
export function useNow(): number {
  return useSyncExternalStore(
    subscribe,
    () => now,
    () => now,
  );
}

/** The current local date, re-rendering when it changes. */
export function useToday(): string {
  const n = useNow();
  return localDate(n);
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | Relay · Incident Command`;
  }, [title]);
}

export function useIncident(id: string | undefined) {
  const { data } = useStore();
  return useMemo(() => data.incidents.find((i) => i.id === id), [data.incidents, id]);
}

export function download(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
