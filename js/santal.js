(() => {
  "use strict";

  // The active section is the one crossing a line a third of the way down the screen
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

  function iniciarComentarios() {
    const companion = document.querySelector(".companion");
    if (!companion) return;
    const listas = new Map(
      [...companion.querySelectorAll(".companion__section")].map((list) => [list.dataset.section, list]),
    );
    const principal = companion.querySelector(".companion__lines");
    if (!listas.size || !principal) return;

    const frasesInicio = principal.innerHTML;

    // Leaving the hero moves the companion to the corner and that jump closes the bubble, so wait for it
    const ESPERA = 700;
    let temporizador = 0;
    let actual = null;

    document.addEventListener("santal:seccion", (e) => {
      if (e.detail === actual) return;
      actual = e.detail;
      clearTimeout(temporizador);

      const lista = listas.get(actual);
      const html = actual === "main" ? frasesInicio : lista ? lista.innerHTML : null;
      if (html !== null && html !== principal.innerHTML) {
        principal.innerHTML = html;
        companion.dispatchEvent(new CustomEvent("companion:lines", { detail: { open: false } }));
      }

      const clave = `companion-seen-${actual}`;
      if (!lista || sessionStorage.getItem("companion-closed") || sessionStorage.getItem(clave)) return;
      const seccion = actual;
      temporizador = setTimeout(() => {
        if (actual !== seccion) return;
        sessionStorage.setItem(clave, "1");
        companion.dispatchEvent(new CustomEvent("companion:lines", { detail: { open: true } }));
      }, ESPERA);
    });
  }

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

  // Each "=" segment fills while the previous section is read and completes when its link becomes active
  function iniciarProgreso() {
    const tramos = [...document.querySelectorAll(".site-header .nav__list li")];
    const secciones = tramos.map((li) => {
      const a = li.querySelector('a[href^="#"]');
      return a ? document.getElementById(a.getAttribute("href").slice(1)) : null;
    });
    if (!tramos.length || secciones.some((s) => !s)) return;

    let inicios = [];
    let tope = 0;
    function medir() {
      inicios = secciones.map((s, i) => (i === 0 ? 0 : s.getBoundingClientRect().top + window.scrollY));
      // The last section may never reach the line if the page ends first: complete it at the bottom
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
        // Only write when it changes visibly, to avoid style writes on every scrolled pixel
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

  // Inside a pinned layer the gap stays still while the page scrolls, so copy its position every frame
  const companion = document.querySelector(".companion");
  const hueco = document.querySelector(".escena .hero__escenario");

  function seguirHueco() {
    if (!companion || !hueco || !companion.classList.contains("on-stage")) return;
    const r = hueco.getBoundingClientRect();
    companion.style.setProperty("--stage-x", `${r.left + window.scrollX}px`);
    companion.style.setProperty("--stage-y", `${r.top + window.scrollY}px`);
  }

  const CABECERA = 72;

  // Useful travel is the scene height minus the sticky layer (one screen without the header)
  function actualizar() {
    pendiente = false;
    const alto = window.innerHeight - CABECERA;
    for (const escena of escenas) {
      const r = escena.getBoundingClientRect();
      let p;
      if (escena.dataset.escena === "paso") {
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

  function programar() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(actualizar);
  }

  window.addEventListener("scroll", programar, { passive: true });
  window.addEventListener("resize", programar, { passive: true });
  actualizar();
})();
