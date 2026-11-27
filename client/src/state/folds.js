import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

const FOLDS_KEY = 'campusos-folds';
const MODE_KEY = 'campusos-foldmode';
let scope = '';
const foldsKey = () => FOLDS_KEY + scope;
const modeKey = () => MODE_KEY + scope;

export function setFoldScope(role) {
  const next = role ? `:${role}` : '';
  scope = next;
}
export const FOLD_MODES = ['remember', 'open', 'closed'];

const listeners = new Set();
const mounted = new Map();
let snapshot = { ids: [], anyOpen: false };

function readJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

export function readFoldMode() {
  try {
    const mode = localStorage.getItem(modeKey());
    // Nothing picked yet: every section starts collapsed (Always collapsed is the default for everyone).
    return FOLD_MODES.includes(mode) ? mode : 'closed';
  } catch {
    return 'closed';
  }
}

export function saveFoldMode(mode) {
  try {
    localStorage.setItem(modeKey(), mode);
  } catch {
    return;
  }
  emit();
}

export function resetRememberedFolds() {
  try {
    localStorage.removeItem(foldsKey());
  } catch {
    return;
  }
}

export function rememberedFoldCount() {
  const saved = readJson(foldsKey(), {});
  return saved && typeof saved === 'object' ? Object.keys(saved).length : 0;
}

function initialOpen(id, fallback) {
  const mode = readFoldMode();
  if (mode === 'open') return true;
  if (mode === 'closed') return false;
  const saved = readJson(foldsKey(), {});
  return typeof saved?.[id] === 'boolean' ? saved[id] : fallback;
}

function persist(id, open) {
  if (readFoldMode() !== 'remember') return;
  const saved = readJson(foldsKey(), {});
  writeJson(foldsKey(), { ...(saved && typeof saved === 'object' ? saved : {}), [id]: open });
}

function emit() {
  const ids = [...mounted.keys()];
  snapshot = { ids, anyOpen: ids.some((id) => mounted.get(id).open) };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setAllFolds(open) {
  mounted.forEach((entry, id) => {
    entry.set(open);
    persist(id, open);
  });
}

export function useFold(id, fallback = true) {
  const [open, setOpenState] = useState(() => initialOpen(id, fallback));

  useEffect(() => {
    mounted.set(id, { open, set: setOpenState });
    emit();
  }, [id, open]);

  useEffect(
    () => () => {
      mounted.delete(id);
      emit();
    },
    [id]
  );

  const setOpen = useCallback(
    (next) => {
      setOpenState((current) => {
        const value = typeof next === 'function' ? next(current) : next;
        persist(id, value);
        return value;
      });
    },
    [id]
  );

  const toggle = useCallback(() => setOpen((current) => !current), [setOpen]);
  return [open, toggle, setOpen];
}

export function useFoldPage() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot
  );
}
