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

  function render(badge, data) {
    const api = data.apis?.[badge.dataset.api];
    const date = Date.parse(data.actualizado);
    if (!api || Number.isNaN(date)) {
      setStatus(badge, "down", "No se pudo comprobar la API");
      return;
    }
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
    const startup = api.segundos >= 3 ? `, arrancó en ${Math.round(api.segundos)} s` : "";
    setStatus(badge, "online", `API en línea · comprobada ${ago(date)}${startup}`);
  }

  // Read estado.json (raw.githubusercontent.com, open CORS) instead of calling the APIs
  fetch(STATUS_URL, { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((data) => {
      for (const badge of badges) {
        badge.hidden = false;
        render(badge, data);
      }
    })
    .catch(() => {
      for (const badge of badges) {
        badge.hidden = false;
        setStatus(badge, "down", "No se pudo comprobar la API");
      }
    });
})();
