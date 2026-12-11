/* ============================================
   "Últimamente en GitHub": las últimas interacciones públicas de Marcobros1.
   Qué cuenta y cómo se dice cada una: docs/specs/actividad-github.md.
   La web pregunta a GitHub desde el navegador de quien la visita, sin servidor ni
   token. Sin token GitHub deja 60 peticiones por hora a cada visitante, así que
   la respuesta ya procesada se guarda 10 minutos en sessionStorage.
   Las funciones puras se exportan para los tests (tests/actividad-github.test.mjs).
   ============================================ */
(() => {
  "use strict";

  const USUARIO = "Marcobros1";
  const URL_EVENTOS = `https://api.github.com/users/${USUARIO}/events/public?per_page=30`;
  const CUANTAS = 6;

  const MINUTO = 60 * 1000;
  const HORA = 60 * MINUTO;
  const DIA = 24 * HORA;
  const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  // ---------- Qué dice cada evento de GitHub ----------

  // Mis repositorios van sin "Marcobros1/"; los de otras personas, con su dueño
  function nombreCorto(repositorio) {
    const prefijo = `${USUARIO}/`;
    return repositorio.startsWith(prefijo) ? repositorio.slice(prefijo.length) : repositorio;
  }

  function urlDe(evento, ruta) {
    return `https://github.com/${evento.repo.name}${ruta}`;
  }

  function linea(evento, accion, donde, enlace) {
    return { accion, donde, repo: nombreCorto(evento.repo.name), enlace, fecha: evento.created_at };
  }

  function dePush(evento) {
    const referencia = evento.payload.ref;
    if (!referencia.startsWith("refs/heads/")) return null;
    const rama = referencia.slice("refs/heads/".length);
    return linea(evento, "Subí cambios a", rama, urlDe(evento, `/tree/${rama}`));
  }

  function dePullRequest(evento) {
    const { action: accionDeGithub, number, pull_request: pullRequest } = evento.payload;
    const cerradoYFusionado = accionDeGithub === "closed" && Boolean(pullRequest && pullRequest.merged);
    const fusionado = accionDeGithub === "merged" || cerradoYFusionado;

    let accion = null;
    if (accionDeGithub === "opened") accion = "Abrí el";
    if (fusionado) accion = "Fusioné el";
    if (!accion) return null;

    return linea(evento, accion, `PR #${number}`, urlDe(evento, `/pull/${number}`));
  }

  const ACCION_DE_REVISION = {
    approved: "Aprobé el",
    changes_requested: "Pedí cambios en el",
    commented: "Revisé el",
  };

  function deRevision(evento) {
    const { action, review, pull_request: pullRequest } = evento.payload;
    if (action !== "created") return null;
    const accion = ACCION_DE_REVISION[review.state.toLowerCase()];
    if (!accion) return null;
    return linea(evento, accion, `PR #${pullRequest.number}`, review.html_url);
  }

  function deComentarioEnPullRequest(evento) {
    const { action, comment, pull_request: pullRequest } = evento.payload;
    if (action !== "created") return null;
    return linea(evento, "Comenté en el", `PR #${pullRequest.number}`, comment.html_url);
  }

  // En GitHub un comentario suelto de un PR llega como comentario de issue
  function deComentarioEnIssue(evento) {
    const { action, comment, issue } = evento.payload;
    if (action !== "created") return null;
    const tipo = issue.pull_request ? "PR" : "issue";
    return linea(evento, "Comenté en el", `${tipo} #${issue.number}`, comment.html_url);
  }

  function deCreacion(evento) {
    const { ref_type: tipo, ref } = evento.payload;
    if (tipo === "repository") return linea(evento, "Creé el repositorio", "", urlDe(evento, ""));
    if (tipo === "branch") return linea(evento, "Creé la rama", ref, urlDe(evento, `/tree/${ref}`));
    return null;
  }

  // Los demás eventos (borrar ramas, estrellas, forks, asignaciones) no cuentan
  const DESCRIPTORES = new Map([
    ["PushEvent", dePush],
    ["PullRequestEvent", dePullRequest],
    ["PullRequestReviewEvent", deRevision],
    ["PullRequestReviewCommentEvent", deComentarioEnPullRequest],
    ["IssueCommentEvent", deComentarioEnIssue],
    ["CreateEvent", deCreacion],
  ]);

  function describirEvento(evento) {
    const describir = DESCRIPTORES.get(evento.type);
    return describir ? describir(evento) : null;
  }

  // Las últimas interacciones que cuentan, de la más nueva a la más vieja, sin agrupar
  function ultimasInteracciones(eventos, cuantas) {
    if (!Array.isArray(eventos)) return [];
    return eventos
      .map(describirEvento)
      .filter((linea) => linea !== null)
      .sort((una, otra) => Date.parse(otra.fecha) - Date.parse(una.fecha))
      .slice(0, cuantas);
  }

  // ---------- Cuándo ----------

  function inicioDelDia(fecha) {
    const dia = new Date(fecha);
    dia.setHours(0, 0, 0, 0);
    return dia;
  }

  function hacePoco(fechaTexto, ahora = new Date()) {
    const fecha = new Date(fechaTexto);
    const transcurrido = ahora - fecha;
    if (transcurrido < MINUTO) return "hace un momento";
    if (transcurrido < HORA) return `hace ${Math.floor(transcurrido / MINUTO)} min`;
    if (transcurrido < DIA) return `hace ${Math.floor(transcurrido / HORA)} h`;

    const dias = Math.round((inicioDelDia(ahora) - inicioDelDia(fecha)) / DIA);
    if (dias === 1) return "ayer";
    if (dias < 7) return `hace ${dias} días`;
    return `${fecha.getDate()} ${MESES[fecha.getMonth()]}`;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { describirEvento, ultimasInteracciones, hacePoco };
  }
  if (typeof document === "undefined") return;

  // ---------- Caché de 10 minutos por sesión ----------
  const CLAVE_CACHE = "actividad-github";
  const DURACION_CACHE = 10 * MINUTO;

  function leerDeLaCache() {
    try {
      const guardado = JSON.parse(sessionStorage.getItem(CLAVE_CACHE));
      const vigente = guardado && Date.now() - guardado.cuando < DURACION_CACHE;
      return vigente ? guardado.lineas : null;
    } catch (error) {
      return null;
    }
  }

  function guardarEnLaCache(lineas) {
    try {
      sessionStorage.setItem(CLAVE_CACHE, JSON.stringify({ cuando: Date.now(), lineas }));
    } catch (error) {
      // Sin almacenamiento (modo privado o cuota llena): se pregunta de nuevo la próxima vez
    }
  }

  async function pedirLineas() {
    const guardadas = leerDeLaCache();
    if (guardadas) return guardadas;

    const respuesta = await fetch(URL_EVENTOS, { headers: { Accept: "application/vnd.github+json" } });
    if (!respuesta.ok) throw new Error(`GitHub respondió ${respuesta.status}`);
    const lineas = ultimasInteracciones(await respuesta.json(), CUANTAS);
    guardarEnLaCache(lineas);
    return lineas;
  }

  // ---------- Pintar la lista ----------
  // Todo con createElement y textContent: nada de lo que devuelve GitHub entra como HTML

  function crearElemento(etiqueta, clase, texto) {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto) elemento.textContent = texto;
    return elemento;
  }

  function crearTexto(datos) {
    const texto = crearElemento("span", "actividad__texto");
    if (datos.donde === "") {
      texto.append(`${datos.accion} `, crearElemento("strong", "", datos.repo));
      return texto;
    }
    texto.append(`${datos.accion} `, crearElemento("strong", "", datos.donde), ` en ${datos.repo}`);
    return texto;
  }

  function crearFila(datos) {
    const fila = crearElemento("li", "actividad__fila");
    const enlace = crearElemento("a", "actividad__enlace");
    enlace.href = datos.enlace;
    enlace.target = "_blank";
    enlace.rel = "noopener";
    enlace.append(
      crearElemento("span", "actividad__cuando", hacePoco(datos.fecha)),
      crearTexto(datos),
      crearElemento("span", "sr-only", " (se abre en otra pestaña)"),
    );
    fila.append(enlace);
    return fila;
  }

  function mostrarAviso(lista, mensaje) {
    const aviso = crearElemento("li", "actividad__aviso", mensaje);
    lista.replaceChildren(aviso);
  }

  async function iniciar() {
    const bloque = document.querySelector("[data-actividad]");
    const lista = bloque && bloque.querySelector(".actividad__lista");
    if (!lista || !("fetch" in window)) return;

    bloque.hidden = false;
    mostrarAviso(lista, "Cargando mi actividad…");
    try {
      const lineas = await pedirLineas();
      if (lineas.length === 0) throw new Error("Sin interacciones que contar");
      lista.replaceChildren(...lineas.map(crearFila));
    } catch (error) {
      mostrarAviso(lista, "Ahora mismo no puedo cargar mi actividad. Puedes verla en mi perfil de GitHub.");
    }
  }

  iniciar();
})();
