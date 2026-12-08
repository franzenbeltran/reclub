/* =========================================================
   Reclub Web App - URL helpers
   Small, dependency-free helpers for deep-link cleanup.
   Deep links are removed with history.replaceState() only after
   the target content has opened, so a refresh does not reopen it.
   ========================================================= */
(function () {
  "use strict";

  /* Build a URL with the named query params removed. Accepts a relative or
     absolute URL string so it can be unit tested without touching history. */
  function cleanUrl(urlString, names) {
    const url = new URL(urlString || window.location.href, window.location.origin);
    (names || []).forEach((name) => url.searchParams.delete(name));
    return url.pathname + url.search + url.hash;
  }

  /* Remove one query param from the current address bar without adding a
     history entry. Returns true when the URL actually changed. */
  function removeParam(name) {
    const target = cleanUrl(window.location.href, [name]);
    const current = window.location.pathname + window.location.search + window.location.hash;
    if (target === current) return false;
    try {
      window.history.replaceState(window.history.state, "", target);
      return true;
    } catch (e) {
      console.warn("Could not clean up the address bar", e);
      return false;
    }
  }

  /* Add or replace query params while keeping unrelated ones intact. */
  function withParams(params, urlString) {
    const url = new URL(urlString || window.location.href, window.location.origin);
    Object.keys(params || {}).forEach((key) => {
      const value = params[key];
      if (value === null || value === undefined || value === "") url.searchParams.delete(key);
      else url.searchParams.set(key, String(value));
    });
    return url.pathname + url.search + url.hash;
  }

  window.ReclubUrl = { cleanUrl, removeParam, withParams };
})();
