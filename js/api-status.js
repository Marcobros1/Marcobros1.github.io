(() => {
  "use strict";

  const badges = [...document.querySelectorAll(".api-status[data-api]")];
  if (!badges.length || !("fetch" in window)) return;

  const STATUS_URL = "https://raw.githubusercontent.com/Marcobros1/Marcobros1.github.io/estado-apis/estado.json";
  const STALE_AFTER = 25 * 60 * 1000;

  function setStatus(badge, state, text) {
    badge.dataset.state = state;
    badge.querySelector(".api-status__text").textContent = text;
  }

  function ago(date) {
    const minutes = Math.round((Date.now() - date) / 60000);
    if (minutes < 1) return "hace un momento";
    if (minutes < 60) return `hace ${minutes} min`;
    return `hace ${Math.round(minutes / 60)} h`;
  }

  function when(date) {
    const parsed = new Date(date);
    const time = parsed.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
    if (days === 0) return `hoy a las ${time}`;
    if (days === 1) return `ayer a las ${time}`;
    return `el ${parsed.toLocaleDateString("es-ES", { weekday: "long" })} a las ${time}`;
  }

  const startupText = (seconds) => (seconds >= 3 ? `, arrancó en ${Math.round(seconds)} s` : "");

  // Both keyed by API name; a null entry means estado.json has nothing usable for it
  const stored = new Map();
  const answerSecondsByApi = new Map();

  function render(badge) {
    const name = badge.dataset.api;
    // Without an entry estado.json is still loading, and the badge stays hidden
    if (!stored.has(name)) return;
    badge.hidden = false;
    const entry = stored.get(name);
    if (answerSecondsByApi.has(name)) {
      const last = entry ? ` · última comprobación ${when(entry.date)}` : "";
      setStatus(badge, "online", `Acaba de responder${startupText(answerSecondsByApi.get(name))}${last}`);
      return;
    }
    if (!entry) {
      setStatus(badge, "down", "No se pudo comprobar la API");
      return;
    }
    const { api, date } = entry;
    // Outside the workflow's hours the data is stale, not bad: shown in neutral, never red
    if (Date.now() - date > STALE_AFTER) {
      const last = api.codigo === 200 ? "respondió bien" : "no respondió";
      setStatus(badge, "stale", `Última comprobación ${when(date)}: ${last}`);
      return;
    }
    if (api.codigo !== 200) {
      setStatus(badge, "down", "La API no responde bien ahora");
      return;
    }
    setStatus(badge, "online", `API en línea · comprobada ${ago(date)}${startupText(api.segundos)}`);
  }

  function showStored(data) {
    const date = Date.parse(data?.actualizado);
    for (const badge of badges) {
      const api = data?.apis?.[badge.dataset.api];
      stored.set(badge.dataset.api, api && !Number.isNaN(date) ? { api, date } : null);
      render(badge);
    }
  }

  document.addEventListener("api:awake", (event) => {
    answerSecondsByApi.set(event.detail.api, event.detail.seconds);
    badges.filter((badge) => badge.dataset.api === event.detail.api).forEach(render);
  });

  // Read estado.json (raw.githubusercontent.com, open CORS) instead of calling the APIs
  fetch(STATUS_URL, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(showStored)
    .catch(() => showStored(null));
})();
