// Remembers how a list page was filtered when one of its rows opens a details page, so Back from the
// details page shows the same list (same filters, sort and page) with the opened row focused.
// sessionStorage can be unavailable (private mode), so both helpers fail quietly.

export function saveListView(key, view) {
  try {
    sessionStorage.setItem(key, JSON.stringify(view));
  } catch {
    // Back then simply opens the list with its default filters.
  }
}

export function readListView(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
