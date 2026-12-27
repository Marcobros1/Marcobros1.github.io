(function (root) {
  "use strict";

  // Render's free tier sleeps the APIs; one GET per page load wakes each health endpoint before the visitor clicks
  const URLS = [
    "https://api-rastro-marcodemiguel.onrender.com/api/health",
    "https://api-fitval-marcodemiguel.onrender.com/api/v1/health",
  ];

  function wake(fetcher) {
    for (const url of URLS) {
      // "no-cors" keeps the response opaque, so CORS headers and status never matter; failures stay silent
      fetcher(url, { mode: "no-cors", cache: "no-store", keepalive: true }).then(
        () => {},
        () => {},
      );
    }
  }

  const api = { URLS, wake };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WakeApis = api;

  if (typeof document !== "undefined" && typeof root.fetch === "function") {
    wake((...args) => root.fetch(...args));
  }
})(typeof globalThis !== "undefined" ? globalThis : this);