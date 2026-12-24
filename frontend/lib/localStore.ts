"use client";

import { useSyncExternalStore } from "react";

/*
 * One value kept in this browser's localStorage and read by any component —
 * no account needed. What the favourite club and the starred players sit on.
 *
 * useSyncExternalStore rather than state, so every component reading it moves
 * together when it is written, and another tab's change (the `storage` event)
 * lands too. The server can't see the browser's storage, so it renders with
 * the empty value and the kept one appears after hydration.
 */
export function localStore<T>(
  key: string,
  /** What was stored, checked and typed — `empty` for anything unreadable. */
  parse: (raw: unknown) => T,
  empty: T,
) {
  const event = `localstore:${key}`; // same-tab writes; `storage` only fires in others

  /* The snapshot has to be referentially stable between unchanged reads, so
     the parse is cached against the raw string it came from. */
  let lastRaw: string | null = null;
  let lastValue = empty;

  const get = (): T => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      /* storage blocked — nothing kept */
    }
    if (raw === lastRaw) return lastValue;
    lastRaw = raw;
    try {
      lastValue = raw ? parse(JSON.parse(raw)) : empty;
    } catch {
      lastValue = empty;
    }
    return lastValue;
  };

  const set = (value: T | null) => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage blocked — nothing to keep it in */
    }
    window.dispatchEvent(new Event(event));
  };

  const subscribe = (cb: () => void) => {
    window.addEventListener("storage", cb);
    window.addEventListener(event, cb);
    return () => {
      window.removeEventListener("storage", cb);
      window.removeEventListener(event, cb);
    };
  };

  const use = (): T => useSyncExternalStore(subscribe, get, () => empty);

  return { get, set, use };
}
