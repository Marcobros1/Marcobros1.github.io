(function (root) {
  "use strict";

  // Render's free tier sleeps the APIs; one GET per page load wakes each health endpoint before the visitor clicks
  const APIS = [
    { name: "api-rastro", url: "https://api-rastro-marcodemiguel.onrender.com/api/health" },
    { name: "api-fitval", url: "https://api-fitval-marcodemiguel.onrender.com/api/v1/health" },
  ];

  function wake(fetcher, onAwake) {
    for (const { name, url } of APIS) {
      const sentAt = performance.now();
      fetcher(url, { cache: "no-store", keepalive: true }).then(
        (response) => {
          if (response.ok) onAwake(name, (performance.now() - sentAt) / 1000);
        },
        () => {},
      );
    }
  }

  const api = { wake };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WakeApis = api;

  if (typeof document !== "undefined" && typeof root.fetch === "function") {
    wake((...args) => root.fetch(...args), (name, seconds) => {
      document.dispatchEvent(new CustomEvent("api:awake", { detail: { api: name, seconds } }));
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : this);