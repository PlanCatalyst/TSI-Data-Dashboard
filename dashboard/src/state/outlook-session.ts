// The indicator last picked on an outlook surface, shared for the browser
// session so the map and Explore open on the same indicator.
import { useSyncExternalStore } from "react";

const KEY = "outlook.indicator";
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

let current: string | null = read();

export function getOutlookIndicator(): string | null {
  return current;
}

export function setOutlookIndicator(key: string | null): void {
  current = key;
  try {
    if (key === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, key);
  } catch {
    // Storage can be blocked inside an embed; the in-memory value still works.
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useOutlookIndicator(): [string | null, (key: string | null) => void] {
  const value = useSyncExternalStore(subscribe, getOutlookIndicator, getOutlookIndicator);
  return [value, setOutlookIndicator];
}
