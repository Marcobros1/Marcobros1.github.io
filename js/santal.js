/* ============================================
   Santal: motor de escenas de scroll.
   Cada elemento con [data-escena] recibe --p, su avance de 0 a 1:
   - escena fija (data-escena vacío): 0 cuando se pega arriba, 1 cuando termina.
   - escena de paso (data-escena="paso"): 0 cuando asoma por abajo, 1 cuando
     sale por arriba. No se fija; sirve para parallax mientras cruza la pantalla.
   El JavaScript solo publica ese número; el CSS decide qué se mueve,
   siempre con transform y opacity, sin cambiar alturas.
   Con prefers-reduced-motion no se publica nada y todo queda en reposo.
   ============================================ */
(() => {
  "use strict";

  /* ---------- Página larga: sección activa en la cabecera ---------- */
  // Funciona también con movimiento reducido: no anima nada, solo marca el enlace.
  // La sección activa es la que cruza la línea situada a un tercio de la pantalla.
  function iniciarNavegacion() {
    const enlaces = [...document.querySelectorAll('.nav__link[href^="#"]')];
    const secciones = enlaces
      .map((a) => document.getElementById(a.getAttribute("href").slice(1)))
      .filter(Boolean);
    if (!secciones.length) return;

    let activa = null;
    const marcar = () => {
      const linea = window.innerHeight / 3;
      let actual = secciones[0];
      for (const s of secciones) {
        if (s.id === "main") continue;
        if (s.getBoundingClientRect().top <= linea) actual = s;
      }
      if (actual === activa) return;
      activa = actual;
      for (const a of enlaces) {
        if (a.getAttribute("href") === `#${actual.id}`) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      }
      document.dispatchEvent(new CustomEvent("santal:seccion", { detail: actual.id }));
    };

    window.addEventListener("scroll", marcar, { passive: true });
    window.addEventListener("resize", marcar, { passive: true });
    marcar();
  }

  /* ---------- Compañero: comenta al entrar en cada sección ---------- */
  // Las frases de cada sección están en <ol class="guia__seccion" data-seccion="...">.
  // Solo comenta una vez por sección y sesión, y nunca si el visitante cerró el compañero.
  // Reutiliza la caja de js/cobalt.js: rellena sus frases y la abre con su propio botón.
  function iniciarComentarios() {
    const guia = document.querySelector(".guia");
    if (!guia) return;
    const listas = new Map(
      [...guia.querySelectorAll(".guia__seccion")].map((ol) => [ol.dataset.seccion, ol]),
    );
    const principal = guia.querySelector(".guia__frases");
    if (!listas.size || !principal) return;

    // Las frases de inicio son las que trae la lista principal al cargar
    const frasesInicio = principal.innerHTML;

    // Al salir del hero el compañero salta a la esquina y ese salto cierra la caja,
    // así que se espera a que termine antes de abrirse solo
    const ESPERA = 700;
    let temporizador = 0;
    let actual = null;

    document.addEventListener("santal:seccion", (e) => {
      if (e.detail === actual) return;
      actual = e.detail;
      clearTimeout(temporizador);

      // 1. La lista cambia siempre, para que al abrir el compañero hable de la sección visible.
      //    Una sección sin frases propias (Contacto) conserva las de la sección anterior.
      const lista = listas.get(actual);
      const html = actual === "main" ? frasesInicio : lista ? lista.innerHTML : null;
      if (html !== null && html !== principal.innerHTML) {
        principal.innerHTML = html;
        guia.dispatchEvent(new CustomEvent("guia:frases", { detail: { abrir: false } }));
      }

      // 2. Abrirse solo: una vez por sección y sesión, y nunca si el visitante lo cerró
      const clave = `guia-vista-${actual}`;
      if (!lista || sessionStorage.getItem("guia-cerrada") || sessionStorage.getItem(clave)) return;
      const seccion = actual;
      temporizador = setTimeout(() => {
        // Si al pasar rápido ya se está en otra sección, esta no se abre
        if (actual !== seccion) return;
        sessionStorage.setItem(clave, "1");
        guia.dispatchEvent(new CustomEvent("guia:frases", { detail: { abrir: true } }));
      }, ESPERA);
    });
  }

  /* ---------- Página larga: tono de la sección bajo la cabecera ---------- */
  // Cada sección pinta su propio tono en css/santal.css. Aquí solo se marca en el <body>
  // qué sección pasa por debajo de la cabecera (data-tono), para que la cabecera, el compañero
  // y el código de fondo, que son fijos, tomen ese mismo tono. No anima nada.
  function iniciarTonos() {
    const ids = ["biografia", "portfolio", "contacto"];
    const secciones = ids.map((id) => document.getElementById(id));
    if (secciones.some((s) => !s)) return;
    const CABECERA = 72;
    let pendiente = false;

    function marcar() {
      pendiente = false;
      let tono = "inicio";
      for (const s of secciones) {
        if (s.getBoundingClientRect().top <= CABECERA) tono = s.id;
      }
      if (document.body.dataset.tono !== tono) document.body.dataset.tono = tono;
    }

    const programar = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(marcar);
    };
    window.addEventListener("scroll", programar, { passive: true });
    window.addEventListener("resize", programar, { passive: true });
    marcar();
  }

  /* ---------- Cabecera: la línea de "=" se rellena con el avance ---------- */
  // Cada tramo de "=" va antes de un enlace y se llena mientras se recorre la sección
  // anterior: el tramo de Biografía, durante Inicio; el de Portfolio, durante Biografía.
  // Se llena del todo justo cuando su enlace se marca como activo (misma línea, a un
  // tercio de la pantalla). El primer tramo, el de Inicio, está lleno desde el principio.
  // No es una animación, es el estado de la lectura: se mantiene con movimiento reducido.
  function iniciarProgreso() {
    const tramos = [...document.querySelectorAll(".site-header .nav__list li")];
    const secciones = tramos.map((li) => {
      const a = li.querySelector('a[href^="#"]');
      return a ? document.getElementById(a.getAttribute("href").slice(1)) : null;
    });
    if (!tramos.length || secciones.some((s) => !s)) return;

    // Posición de cada sección en la página; solo cambia si cambia la maquetación
    let inicios = [];
    let tope = 0;
    function medir() {
      inicios = secciones.map((s, i) => (i === 0 ? 0 : s.getBoundingClientRect().top + window.scrollY));
      // La última sección puede no llegar a la línea si la página se acaba antes:
      // su tramo se completa al llegar al final
      tope = document.documentElement.scrollHeight - window.innerHeight + window.innerHeight / 3;
    }

    let pendiente = false;
    const valores = [];
    function pintar() {
      pendiente = false;
      const lectura = window.scrollY + window.innerHeight / 3;
      tramos.forEach((li, i) => {
        let v = 1;
        if (i > 0) {
          const desde = inicios[i - 1];
          const hasta = Math.min(inicios[i], tope);
          v = Math.min(1, Math.max(0, (lectura - desde) / Math.max(1, hasta - desde)));
        }
        // Solo se escribe si cambia de forma visible: evita estilos en cada píxel de scroll
        const redondeado = Math.round(v * 1000) / 1000;
        if (valores[i] !== redondeado) {
          valores[i] = redondeado;
          li.style.setProperty("--relleno", String(redondeado));
        }
      });
    }

    const programar = () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(pintar);
    };
    window.addEventListener("scroll", programar, { passive: true });
    // Fuentes, imágenes y el propio tamaño de ventana cambian dónde empieza cada sección
    new ResizeObserver(() => {
      medir();
      programar();
    }).observe(document.body);
    medir();
    pintar();
  }

  iniciarNavegacion();
  iniciarProgreso();
  iniciarComentarios();
  iniciarTonos();

  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (quieto.matches) return;

  const escenas = [...document.querySelectorAll("[data-escena]")];
  if (!escenas.length) return;

  document.documentElement.classList.add("santal-escenas");

  let pendiente = false;

  // El compañero (js/cobalt.js) se coloca sobre .hero__escenario en coordenadas de página
  // y solo se recalcula al cambiar el tamaño. Dentro de una capa fija el hueco se queda
  // quieto mientras la página baja, así que aquí se le copia la posición en cada fotograma.
  const guia = document.querySelector(".guia");
  const hueco = document.querySelector(".escena .hero__escenario");

  function seguirHueco() {
    if (!guia || !hueco || !guia.classList.contains("en-escenario")) return;
    const r = hueco.getBoundingClientRect();
    guia.style.setProperty("--esc-x", `${r.left + window.scrollX}px`);
    guia.style.setProperty("--esc-y", `${r.top + window.scrollY}px`);
  }

  // Altura de la cabecera de navegación, bajo la que se pegan las capas
  const CABECERA = 72;

  // Avance dentro de la escena: el recorrido útil es su altura menos lo que ocupa
  // la capa sticky (una pantalla sin la cabecera). Empieza cuando la escena llega a la cabecera
  function actualizar() {
    pendiente = false;
    const alto = window.innerHeight - CABECERA;
    for (const escena of escenas) {
      const r = escena.getBoundingClientRect();
      let p;
      if (escena.dataset.escena === "paso") {
        // Escena sin fijar: 0 cuando asoma por abajo, 1 cuando sale por arriba
        p = (window.innerHeight - r.top) / (window.innerHeight + r.height);
      } else {
        const recorrido = Math.max(1, r.height - alto);
        p = (CABECERA - r.top) / recorrido;
      }
      p = Math.min(1, Math.max(0, p));
      escena.style.setProperty("--p", p.toFixed(4));
    }
    seguirHueco();
  }

  // Una sola actualización por fotograma, como mucho
  function programar() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(actualizar);
  }

  window.addEventListener("scroll", programar, { passive: true });
  window.addEventListener("resize", programar, { passive: true });
  actualizar();
})();
