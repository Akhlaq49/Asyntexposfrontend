import { useSyncExternalStore } from 'react';

/**
 * "Hide amounts" (the eye button on the Admin Dashboard and Profit & Loss): while on, every figure on those pages is
 * shown as dots, like a password, so it can't be read over the user's shoulder. Remembered on this computer, and the
 * same on both pages.
 */
const KEY = 'pos.hideAmounts';
const listeners = new Set<() => void>();

const read = () => {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
};

export const setAmountsHidden = (hidden: boolean) => {
  try { localStorage.setItem(KEY, hidden ? '1' : '0'); } catch { /* private mode: only for this page */ }
  listeners.forEach((l) => l());
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) l(); };   // another tab
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(l); window.removeEventListener('storage', onStorage); };
};

export const useAmountsHidden = () => useSyncExternalStore(subscribe, read, () => false);

/** What a hidden figure shows: always the same dots, so not even its size can be told */
export const HIDDEN = '••••••';
