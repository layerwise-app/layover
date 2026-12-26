import { useSyncExternalStore } from 'react';

/**
 * What this browser remembers for the reader: which pieces they finished, the
 * ride they are on, and when they were last here. None of it leaves the device.
 */

type Ride = { slugs: string[]; minutes: number };
type Memory = {
  read: string[];
  ride: Ride | null;
  /** The visit before this one, in milliseconds. */
  lastVisit: number | null;
  thisVisit: number | null;
};

const KEY = 'layover:reader';
const EMPTY: Memory = { read: [], ride: null, lastVisit: null, thisVisit: null };
const NEW_VISIT_AFTER = 30 * 60_000;

let cached: Memory = EMPTY;
let cachedText: string | null = null;
const listeners = new Set<() => void>();

function readMemory(): Memory {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    return cached;
  }
  if (text !== cachedText) {
    cachedText = text;
    try {
      cached = { ...EMPTY, ...(JSON.parse(text ?? '{}') as Partial<Memory>) };
    } catch {
      cached = EMPTY;
    }
  }
  return cached;
}

function write(change: Partial<Memory>) {
  const next = { ...readMemory(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private windows can refuse storage; remember it for this page instead.
    cached = next;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export const useReaderMemory = (): Memory =>
  useSyncExternalStore(subscribe, readMemory, () => EMPTY);

export function markRead(slug: string) {
  const { read } = readMemory();
  if (!read.includes(slug)) write({ read: [...read, slug].slice(-2000) });
}
export const startRide = (ride: Ride | null) => write({ ride });
export const forgetRead = () => write({ read: [], ride: null });

/** Call once per page load. */
export function noteVisit(now = Date.now()) {
  const { thisVisit } = readMemory();
  if (thisVisit === null || now - thisVisit > NEW_VISIT_AFTER)
    write({ lastVisit: thisVisit, thisVisit: now });
  else write({ thisVisit: now });
}
