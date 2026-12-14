(() => {
  "use strict";

  const etiquetas = [...document.querySelectorAll(".estado-api[data-api]")];
  if (!etiquetas.length || !("fetch" in window)) return;

  const ESTADO = "https://raw.githubusercontent.com/Marcobros1/Marcobros1.github.io/estado-apis/estado.json";
  const CADUCA = 25 * 60 * 1000;

  function poner(etiqueta, estado, texto) {
    etiqueta.dataset.estado = estado;
    etiqueta.querySelector(".estado-api__texto").textContent = texto;
  }

  function hace(fecha) {
    const minutos = Math.round((Date.now() - fecha) / 60000);
    if (minutos < 1) return "hace un momento";
    if (minutos < 60) return `hace ${minutos} min`;
    return `hace ${Math.round(minutos / 60)} h`;
  }

  function cuando(fecha) {
    const d = new Date(fecha);
    const hora = d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const dias = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(fecha).setHours(0, 0, 0, 0)) / 86400000);
    if (dias === 0) return `hoy a las ${hora}`;
    if (dias === 1) return `ayer a las ${hora}`;
    return `el ${d.toLocaleDateString("es-ES", { weekday: "long" })} a las ${hora}`;
  }

  function pintar(etiqueta, datos) {
    const api = datos.apis?.[etiqueta.dataset.api];
    const fecha = Date.parse(datos.actualizado);
    if (!api || Number.isNaN(fecha)) {
      poner(etiqueta, "caida", "No se pudo comprobar la API");
      return;
    }
    // Outside the workflow's hours the data is stale, not bad: shown in neutral, never red
    if (Date.now() - fecha > CADUCA) {
      const ultima = api.codigo === 200 ? "respondió bien" : "no respondió";
      poner(etiqueta, "antigua", `Última comprobación ${cuando(fecha)}: ${ultima}`);
      return;
    }
    if (api.codigo !== 200) {
      poner(etiqueta, "caida", "La API no responde bien ahora");
      return;
    }
    const arranque = api.segundos >= 3 ? `, arrancó en ${Math.round(api.segundos)} s` : "";
    poner(etiqueta, "en-linea", `API en línea · comprobada ${hace(fecha)}${arranque}`);
  }

  // Read estado.json (raw.githubusercontent.com, open CORS) instead of calling the APIs
  fetch(ESTADO, { cache: "no-store" })
    .then((respuesta) => {
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      return respuesta.json();
    })
    .then((datos) => {
      for (const etiqueta of etiquetas) {
        etiqueta.hidden = false;
        pintar(etiqueta, datos);
      }
    })
    .catch(() => {
      for (const etiqueta of etiquetas) {
        etiqueta.hidden = false;
        poner(etiqueta, "caida", "No se pudo comprobar la API");
      }
    });
})();
