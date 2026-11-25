import { api } from './api.js';

function toQuery(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

const inFlight = new Map();

const abortError = () => {
  const err = new Error('The request was cancelled.');
  err.name = 'AbortError';
  return err;
};

export function sharedGet(path, { signal } = {}) {
  if (signal?.aborted) return Promise.reject(abortError());
  let entry = inFlight.get(path);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, users: 0, promise: null };
    entry.promise = api.get(path, { signal: controller.signal }).finally(() => {
      if (inFlight.get(path) === entry) inFlight.delete(path);
    });
    inFlight.set(path, entry);
  }
  const shared = entry;
  shared.users += 1;
  return new Promise((resolve, reject) => {
    let done = false;
    const leave = () => {
      if (done) return;
      done = true;
      shared.users -= 1;
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      leave();
      if (shared.users === 0 && inFlight.get(path) === shared) {
        inFlight.delete(path);
        shared.controller.abort();
      }
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort);
    shared.promise.then(
      (value) => {
        if (done) return;
        leave();
        resolve(value);
      },
      (err) => {
        if (done) return;
        leave();
        reject(err);
      }
    );
  });
}

export const studentsApi = {
  list: (params, options) => api.get(`/users${toQuery(params)}`, options),
  detail: (id, options) => sharedGet(`/users/${id}`, options),
  advisingSummary: (id, options) => sharedGet(`/users/${id}/advising-summary`, options),
  filterOptions: (options) => api.get('/users/studentFilters', options)
};
