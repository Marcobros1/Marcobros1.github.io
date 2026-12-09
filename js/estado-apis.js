/* ============================================
   Estado de las APIs de Render, leído de estado.json.
   Un workflow del repositorio público llama a la ruta de salud de cada API cada
   10 minutos en horario laboral y guarda el resultado en estado.json (rama
   estado-apis). La web no llama a las APIs: lee ese fichero, que sirve
   raw.githubusercontent.com con CORS abierto. Así no hace falta tocar las APIs
   y la lectura no depende de que el navegador deje leer su respuesta.
   La etiqueta dice cuándo se comprobó por última vez. Fuera de horario el dato
   se queda viejo y la etiqueta lo dice en neutro, sin el rojo de "caída".
   ============================================ */
(() => {
  "use strict";

  const etiquetas = [...document.querySelectorAll(".estado-api[data-api]")];
  if (!etiquetas.length || !("fetch" in window)) return;

  const ESTADO = "https://raw.githubusercontent.com/Marcobros1/Marcobros1.github.io/estado-apis/estado.json";
  // Pasado este tiempo sin una comprobación nueva, el dato ya no vale para decir "en línea"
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

  // "hoy a las 15:13", "ayer a las 15:13" o "el lunes a las 15:13", en la hora de quien lo lee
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
    // Fuera del horario del workflow el dato es viejo, no malo: se dice en neutro, sin rojo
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

  // Una sola petición para todas las tarjetas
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
