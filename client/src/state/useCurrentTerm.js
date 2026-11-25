import { useEffect, useState } from 'react';
import { academicTermsApi } from '../services/academicTermsApi.js';
import { pickAdvisingTerm } from '../utils/preferences.js';

const FRESH_MS = 60 * 1000;
let cache = { term: null, at: 0, request: null };

export function loadCurrentTerm() {
  if (cache.term && Date.now() - cache.at < FRESH_MS) return Promise.resolve(cache.term);
  return load();
}

function load() {
  if (cache.request) return cache.request;
  cache.request = academicTermsApi
    .list()
    .then((terms) => {
      cache = { term: pickAdvisingTerm(Array.isArray(terms) ? terms : []) || null, at: Date.now(), request: null };
      return cache.term;
    })
    .catch(() => {
      cache = { ...cache, request: null };
      return cache.term;
    });
  return cache.request;
}

export function useCurrentTerm(enabled = true) {
  const [term, setTerm] = useState(cache.term);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    if (cache.term && Date.now() - cache.at < FRESH_MS) {
      setTerm(cache.term);
      return undefined;
    }
    load().then((next) => {
      if (alive) setTerm(next);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);

  return term;
}