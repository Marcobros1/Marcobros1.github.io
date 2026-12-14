(() => {
  "use strict";

  const raiz = document.documentElement;
  raiz.classList.add("js");
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  const punteroFino = window.matchMedia("(hover: hover) and (pointer: fine)");

  function iniciarCampo() {
    const hero = document.querySelector(".hero");
    if (!hero) return;

    const lienzo = document.createElement("canvas");
    lienzo.className = "campo";
    lienzo.setAttribute("aria-hidden", "true");
    hero.prepend(lienzo);
    hero.classList.add("hero--campo");

    const ctx = lienzo.getContext("2d");
    const estilo = getComputedStyle(raiz);
    const tintas = ["--color-glyph-1", "--color-glyph-2", "--color-glyph-3", "--color-glyph-4", "--color-accent-deep"]
      .map((nombre) => estilo.getPropertyValue(nombre).trim());
    const RAMPA = " .:-=+*#%@";
    const CELDA_X = 8;
    const CELDA_Y = 16;
    // At most 1.25 device pixels per CSS pixel: glyphs stay sharp on scaled screens at about half the canvas size
    const ESCALA_MAX = 1.25;

    let columnas = 0;
    let filas = 0;
    let escala = 1;
    let estrecho = false;
    // Characters fade out over FUNDIDO px around each gap, so it reads as a margin, not as jagged cut-outs
    let huecos = [];
    const HOLGURA = 12;
    const FUNDIDO = 72;
    let visible = true;
    let corriendo = false;
    // Per-cell values that never change between frames are computed on measure, not every frame
    let mascaras = new Float32Array(0);
    let fundidos = new Float32Array(0);
    const puntero = { x: -1e4, y: -1e4 };

    let tActual = 0;

    function medir() {
      escala = Math.min(window.devicePixelRatio || 1, ESCALA_MAX);
      const ancho = hero.clientWidth;
      const alto = hero.clientHeight;
      // Resizing a canvas clears it, so only reassign when the size really changes
      const w = Math.round(ancho * escala);
      const h = Math.round(alto * escala);
      if (lienzo.width !== w) lienzo.width = w;
      if (lienzo.height !== h) lienzo.height = h;
      columnas = Math.ceil(ancho / CELDA_X);
      filas = Math.ceil(alto / CELDA_Y);
      estrecho = ancho < 960;
      ctx.font = `${12 * escala}px "Geist Mono", ui-monospace, monospace`;
      ctx.textBaseline = "top";

      // Measure the actual text, not its container, which spans the full width in a single column
      const base = hero.getBoundingClientRect();
      const caja = (rects) => ({
        x0: Math.min(...rects.map((r) => r.left)) - base.left - HOLGURA,
        x1: Math.max(...rects.map((r) => r.right)) - base.left + HOLGURA,
        y0: Math.min(...rects.map((r) => r.top)) - base.top - HOLGURA,
        y1: Math.max(...rects.map((r) => r.bottom)) - base.top + HOLGURA
      });
      // Hidden elements measure 0x0 at the corner and would stretch the gap
      const medidas = (sel) => [...hero.querySelectorAll(sel)]
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
      huecos = [caja(medidas("h1, .hero__sub, .hero__actions .btn, .main-menu a"))];
      const tarjeta = medidas(".hero__escenario, .ascii-portrait");
      if (tarjeta.length) huecos.push(caja(tarjeta));

      mascaras = new Float32Array(columnas * filas);
      fundidos = new Float32Array(columnas * filas);
      for (let f = 0; f < filas; f++) {
        for (let c = 0; c < columnas; c++) {
          const i = f * columnas + c;
          mascaras[i] = estrecho ? 0.5 : Math.min(0.75, Math.max(0.3, (c / columnas - 0.15) / 0.6));
          fundidos[i] = atenuar(c, f);
        }
      }
    }

    // 0 inside a gap, 1 at FUNDIDO px or more from all of them, and a smooth ramp in between
    function atenuar(c, f) {
      const x = (c + 0.5) * CELDA_X;
      const y = (f + 0.5) * CELDA_Y;
      let factor = 1;
      for (const h of huecos) {
        const dx = Math.max(h.x0 - x, 0, x - h.x1);
        const dy = Math.max(h.y0 - y, 0, y - h.y1);
        const t = Math.min(1, Math.hypot(dx, dy) / FUNDIDO);
        factor = Math.min(factor, t * t * (3 - 2 * t));
      }
      return factor;
    }

    // Cheap continuous noise: three crossed waves, normalised to 0..1
    function ruido(c, f, t) {
      const v = Math.sin(c * 0.09 + t * 0.6) * Math.cos(f * 0.21 - t * 0.4)
        + Math.sin((c + f * 2) * 0.045 + t * 0.3)
        + 0.5 * Math.sin(c * 0.023 - f * 0.11 + t * 0.2);
      return Math.pow((v + 2.5) / 5, 1.8);
    }

    function pintar(t) {
      tActual = t;
      ctx.clearRect(0, 0, lienzo.width, lienzo.height);
      const capas = tintas.map(() => []);
      const pc = puntero.x / CELDA_X;
      const pf = puntero.y / CELDA_Y;

      for (let f = 0; f < filas; f++) {
        for (let c = 0; c < columnas; c++) {
          const i = f * columnas + c;
          const fundido = fundidos[i];
          if (fundido === 0) continue;
          let v = ruido(c, f, t) * mascaras[i];
          const d = Math.hypot((c - pc) * 0.5, f - pf);
          if (d < 9) v += (1 - d / 9) * 0.55;
          if (estrecho) v = Math.min(v, 0.42);
          v *= fundido;
          if (v < 0.26) continue;
          const glifo = Math.min(RAMPA.length - 1, Math.floor(v * RAMPA.length));
          const capa = Math.min(tintas.length - 1, Math.floor(v * tintas.length));
          capas[capa].push(c, f, glifo);
        }
      }

      // One pass per ink, so fillStyle is not changed for every cell
      for (let k = 0; k < capas.length; k++) {
        const capa = capas[k];
        if (!capa.length) continue;
        ctx.fillStyle = tintas[k];
        for (let j = 0; j < capa.length; j += 3) {
          ctx.fillText(RAMPA[capa[j + 2]], capa[j] * CELDA_X * escala, capa[j + 1] * CELDA_Y * escala);
        }
      }
    }

    function bucle(ahora) {
      if (!visible || document.hidden || quieto.matches) {
        corriendo = false;
        return;
      }
      // The noise advances with the clock, not with the frame count
      requestAnimationFrame(bucle);
      pintar(ahora / 1000);
    }

    function arrancar() {
      if (corriendo || quieto.matches) return;
      corriendo = true;
      requestAnimationFrame(bucle);
    }

    if (punteroFino.matches) {
      hero.addEventListener("pointermove", (e) => {
        const r = hero.getBoundingClientRect();
        puntero.x = e.clientX - r.left;
        puntero.y = e.clientY - r.top;
      });
      hero.addEventListener("pointerleave", () => {
        puntero.x = -1e4;
        puntero.y = -1e4;
      });
    }

    new IntersectionObserver(([entrada]) => {
      visible = entrada.isIntersecting;
      if (visible) arrancar();
    }).observe(hero);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) arrancar();
    });
    // Repaint at the same instant after measuring, so no blank frame shows.
    // The text block is observed too: the level menu moves the gap without resizing the hero.
    const alCambiarDeTamaño = new ResizeObserver(() => {
      medir();
      pintar(tActual);
    });
    alCambiarDeTamaño.observe(hero);
    const bloqueDeTexto = hero.querySelector(".hero__texto");
    if (bloqueDeTexto) alCambiarDeTamaño.observe(bloqueDeTexto);
    quieto.addEventListener("change", () => {
      if (quieto.matches) pintar(tActual);
      else arrancar();
    });

    // Canvas text does not trigger font loading: request the font explicitly
    const fuente = document.fonts ? document.fonts.load('12px "Geist Mono"') : Promise.resolve();
    fuente.catch(() => {}).then(() => {
      medir();
      pintar(quieto.matches ? 12 : performance.now() / 1000);
      arrancar();
    });
  }

  // The real text is in a screen-reader-only span and the scramble is aria-hidden, so nobody hears fake characters
  function descifrar() {
    const titular = document.querySelector(".hero h1");
    if (!titular || quieto.matches) return;

    // An invisible copy holds the final size, so the scramble never resizes the headline or moves the hero
    const final = titular.textContent.trim();
    const original = titular.innerHTML;
    const real = document.createElement("span");
    real.className = "sr-only";
    real.textContent = final;
    const molde = document.createElement("span");
    molde.className = "descifrar__molde";
    molde.setAttribute("aria-hidden", "true");
    molde.textContent = final;
    const vista = document.createElement("span");
    vista.className = "descifrar__vista";
    vista.setAttribute("aria-hidden", "true");
    titular.classList.add("descifrar");
    titular.replaceChildren(real, molde, vista);

    const GLIFOS = "!<>-_/[]{}=+*^?#01";
    const DURACION = 900;
    const letras = [...final].map((letra, i) => ({
      letra,
      fija: 150 + (i / final.length) * 600 + Math.random() * 150
    }));
    const inicio = performance.now();

    function paso(ahora) {
      const t = ahora - inicio;
      let texto = "";
      for (const { letra, fija } of letras) {
        texto += letra === " " || t >= fija ? letra : GLIFOS[Math.floor(Math.random() * GLIFOS.length)];
      }
      vista.textContent = texto;
      if (t < DURACION) {
        requestAnimationFrame(paso);
      } else {
        titular.classList.remove("descifrar");
        titular.innerHTML = original;
      }
    }
    requestAnimationFrame(paso);
  }

  function iniciarIndice() {
    const lista = document.querySelector(".indice");
    if (!lista || !punteroFino.matches || lista.hasAttribute("data-project-select")) return;

    const caja = document.createElement("div");
    caja.className = "indice__vista";
    caja.setAttribute("aria-hidden", "true");
    const imagen = document.createElement("img");
    imagen.alt = "";
    const velo = document.createElement("canvas");
    velo.className = "indice__velo";
    caja.append(imagen, velo);
    document.body.append(caja);
    const revelar = crearRevelado(velo);

    let x = 0;
    let y = 0;
    let destinoX = 0;
    let destinoY = 0;
    let marco = 0;

    function mover() {
      const suave = quieto.matches ? 1 : 0.18;
      x += (destinoX - x) * suave;
      y += (destinoY - y) * suave;
      caja.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      marco = Math.abs(destinoX - x) > 0.5 || Math.abs(destinoY - y) > 0.5 ? requestAnimationFrame(mover) : 0;
    }

    lista.addEventListener("pointermove", (e) => {
      destinoX = e.clientX + 24;
      destinoY = e.clientY - 90;
      if (!caja.classList.contains("is-activa")) {
        x = destinoX;
        y = destinoY;
      }
      if (!marco) marco = requestAnimationFrame(mover);
    });

    for (const fila of lista.querySelectorAll(".indice__fila")) {
      fila.addEventListener("pointerenter", () => {
        if (fila.dataset.vista) {
          imagen.src = fila.dataset.vista;
          caja.classList.toggle("indice__vista--contener", fila.dataset.vistaAjuste === "contener");
          caja.classList.add("is-activa");
          revelar(fila.dataset.vista);
        } else {
          caja.classList.remove("is-activa");
        }
      });
    }

    lista.addEventListener("pointerleave", () => caja.classList.remove("is-activa"));
  }

  function crearRevelado(lienzo) {
    const ctx = lienzo.getContext("2d");
    const RAMPA = "@#%8&$Bwm*oahkbdpq0ZOLCJUYXzcvunxrjft/|()1{}[]?-_+~<>i!lI;:,^`'. ";
    const CELDA_X = 7;
    const CELDA_Y = 14;
    const DURACION = 520;
    const cache = new Map();
    let turno = 0;

    function cargar(src) {
      if (!cache.has(src)) {
        const img = new Image();
        img.src = src;
        cache.set(src, img.decode().then(() => img));
      }
      return cache.get(src);
    }

    return function revelar(src) {
      if (quieto.matches) return;
      const mio = ++turno;
      const ancho = lienzo.clientWidth;
      const alto = lienzo.clientHeight;
      const escala = Math.min(window.devicePixelRatio || 1, 2);
      lienzo.width = Math.round(ancho * escala);
      lienzo.height = Math.round(alto * escala);
      const columnas = Math.ceil(ancho / CELDA_X);
      const filas = Math.ceil(alto / CELDA_Y);
      const estilo = getComputedStyle(raiz);
      const fondo = estilo.getPropertyValue("--color-graphite").trim();
      const tinta = estilo.getPropertyValue("--color-accent-2").trim();
      ctx.fillStyle = fondo;
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);

      cargar(src).then((img) => {
        if (mio !== turno) return;
        const muestra = document.createElement("canvas");
        muestra.width = columnas;
        muestra.height = filas;
        const mctx = muestra.getContext("2d", { willReadFrequently: true });
        mctx.drawImage(img, 0, 0, columnas, filas);
        const datos = mctx.getImageData(0, 0, columnas, filas).data;

        ctx.fillStyle = fondo;
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        ctx.font = `${Math.round(CELDA_Y * 0.8 * escala)}px "Geist Mono", ui-monospace, monospace`;
        ctx.textBaseline = "top";
        ctx.fillStyle = tinta;
        const total = columnas * filas;
        const luces = new Float32Array(total);
        let media = 0;
        for (let i = 0; i < total; i++) {
          luces[i] = (0.299 * datos[i * 4] + 0.587 * datos[i * 4 + 1] + 0.114 * datos[i * 4 + 2]) / 255;
          media += luces[i];
        }
        media /= total;
        let maximo = 0.05;
        for (let i = 0; i < total; i++) maximo = Math.max(maximo, Math.abs(luces[i] - media));
        // Density comes from each cell's distance to the mean tone, not brightness, so light and dark captures mark edges alike
        const orden = [];
        for (let i = 0; i < total; i++) {
          const v = Math.abs(luces[i] - media) / maximo;
          const glifo = RAMPA[Math.min(RAMPA.length - 1, Math.floor((1 - v) * (RAMPA.length - 1)))];
          if (glifo !== " ") ctx.fillText(glifo, (i % columnas) * CELDA_X * escala, Math.floor(i / columnas) * CELDA_Y * escala);
          orden.push(i);
        }
        for (let i = orden.length - 1; i > 0; i--) {
          const j = (Math.random() * (i + 1)) | 0;
          [orden[i], orden[j]] = [orden[j], orden[i]];
        }

        const inicio = performance.now();
        let hechas = 0;
        function paso(ahora) {
          if (mio !== turno) return;
          const t = Math.min(1, (ahora - inicio) / DURACION);
          const hasta = Math.floor(orden.length * t * t);
          for (; hechas < hasta; hechas++) {
            const i = orden[hechas];
            ctx.clearRect((i % columnas) * CELDA_X * escala, Math.floor(i / columnas) * CELDA_Y * escala, CELDA_X * escala + 1, CELDA_Y * escala + 1);
          }
          if (t < 1) requestAnimationFrame(paso);
          else ctx.clearRect(0, 0, lienzo.width, lienzo.height);
        }
        requestAnimationFrame(paso);
        // If the browser throttles frames (background tab), do not leave the veil covering the image
        setTimeout(() => {
          if (mio === turno) ctx.clearRect(0, 0, lienzo.width, lienzo.height);
        }, DURACION + 150);
      }).catch(() => ctx.clearRect(0, 0, lienzo.width, lienzo.height));
    };
  }

  function iniciarEntradas() {
    const selector = ".page-head, .project, .timeline__item, .indice__fila, .form, .contact__info, .bio__figure";
    const piezas = [...document.querySelectorAll(selector)];
    if (!piezas.length || quieto.matches || !("IntersectionObserver" in window)) return;

    const observador = new IntersectionObserver((entradas) => {
      let orden = 0;
      for (const entrada of entradas) {
        if (!entrada.isIntersecting) continue;
        entrada.target.style.setProperty("--i", Math.min(orden++, 5));
        entrada.target.classList.add("is-visible");
        observador.unobserve(entrada.target);
      }
    }, { rootMargin: "0px 0px 12% 0px", threshold: 0 });

    const alto = window.innerHeight;
    for (const pieza of piezas) {
      if (pieza.getBoundingClientRect().top < alto) continue;
      pieza.classList.add("reveal");
      observador.observe(pieza);
    }
  }

  function iniciarGuia() {
    const guia = document.querySelector(".guia");
    if (!guia) return;

    let frases = [...guia.querySelectorAll(".guia__frases li")].map((li) => li.textContent.trim());
    if (!frases.length) return;
    // When closed, only open if the event asks (detail.abrir): simulating a click would mark it as dismissed
    guia.addEventListener("guia:frases", (e) => {
      frases = [...guia.querySelectorAll(".guia__frases li")].map((li) => li.textContent.trim());
      if (e.detail && e.detail.abrir) abrirSolo();
      else if (!caja.hidden) mostrar(0);
    });

    let protegido = false;
    document.addEventListener("guia:proteger", (e) => {
      protegido = Boolean(e.detail);
      if (protegido && !caja.hidden) ocultar(false);
    });

    guia.addEventListener("guia:decir", (e) => {
      if (!e.detail || !e.detail.texto) return;
      frases = [e.detail.texto];
      abrir();
    });

    const caja = guia.querySelector(".guia__caja");
    const texto = guia.querySelector(".guia__texto");
    const lector = guia.querySelector('[aria-live]');
    const cara = guia.querySelector(".guia__cara");
    const retrato = cara.querySelector("img");
    // Reassigning the same GIF restarts it
    const ponerRetrato = (src) => {
      if (src && retrato.getAttribute("src") !== src) retrato.src = src;
    };
    const siguiente = guia.querySelector(".guia__siguiente");
    const cerrar = guia.querySelector(".guia__cerrar");
    const reposoSrc = quieto.matches ? retrato.dataset.quieto : retrato.getAttribute("src");
    const hablaSrc = retrato.dataset.habla;
    ponerRetrato(reposoSrc);
    const VELOCIDAD = 28;
    const claveVista = `guia-vista-${guia.dataset.pagina}`;
    const claveCerrada = "guia-cerrada";

    let indice = 0;
    let temporizador = 0;
    let escribiendo = false;

    new Image().src = hablaSrc;

    function callar() {
      escribiendo = false;
      clearTimeout(temporizador);
      ponerRetrato(reposoSrc);
    }

    function mostrar(i) {
      indice = i;
      const frase = frases[indice];
      lector.textContent = frase;
      siguiente.textContent = indice < frases.length - 1 ? "Siguiente" : "Entendido";

      if (quieto.matches) {
        texto.textContent = frase;
        return;
      }

      clearTimeout(temporizador);
      escribiendo = true;
      ponerRetrato(hablaSrc);
      let n = 0;
      const escribir = () => {
        texto.textContent = frase.slice(0, ++n);
        if (n < frase.length) {
          temporizador = setTimeout(escribir, VELOCIDAD);
        } else {
          callar();
        }
      };
      escribir();
    }

    function abrir() {
      caja.hidden = false;
      guia.classList.add("is-abierta");
      cara.setAttribute("aria-expanded", "true");
      cara.setAttribute("aria-label", "Cerrar el mensaje de Marco");
      mostrar(0);
    }

    function abrirSolo() {
      if (!protegido) abrir();
    }

    function ocultar(recordar) {
      callar();
      caja.hidden = true;
      guia.classList.remove("is-abierta");
      cara.setAttribute("aria-expanded", "false");
      cara.setAttribute("aria-label", "Abrir el mensaje de Marco");
      if (recordar) sessionStorage.setItem(claveCerrada, "1");
    }

    siguiente.addEventListener("click", () => {
      if (escribiendo) {
        callar();
        texto.textContent = frases[indice];
        return;
      }
      if (indice < frases.length - 1) {
        mostrar(indice + 1);
      } else {
        ocultar(false);
        cara.focus();
      }
    });

    cerrar.addEventListener("click", () => {
      ocultar(true);
      cara.focus();
    });

    cara.addEventListener("click", () => {
      if (caja.hidden) abrir();
      else ocultar(true);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !caja.hidden) {
        ocultar(true);
        cara.focus();
      }
    });

    const escenario = document.querySelector(".hero__escenario");
    let enEscenario = false;

    function situarEnEscenario() {
      const r = escenario.getBoundingClientRect();
      // Width without the scrollbar, so the bubble never overflows
      const util = document.documentElement.clientWidth;
      const margen = 16;
      const anchoCaja = Math.min(380, util - 2 * margen);
      const centro = r.left + r.width / 2;
      const izquierdaCaja = Math.max(margen, Math.min(centro - anchoCaja / 2, util - margen - anchoCaja));
      guia.style.setProperty("--esc-x", `${r.left + window.scrollX}px`);
      guia.style.setProperty("--esc-y", `${r.top + window.scrollY}px`);
      guia.style.setProperty("--esc-w", `${r.width}px`);
      guia.style.setProperty("--esc-caja", `${anchoCaja}px`);
      guia.style.setProperty("--esc-desvio", `${izquierdaCaja - (centro - anchoCaja / 2)}px`);
    }

    function cambiarSitio(alEscenario, animar) {
      if (alEscenario === enEscenario) return;
      const antes = cara.getBoundingClientRect();
      if (!alEscenario && !caja.hidden) ocultar(false);
      enEscenario = alEscenario;
      if (alEscenario) situarEnEscenario();
      guia.classList.toggle("en-escenario", alEscenario);
      if (!animar || quieto.matches || !antes.width) return;
      const despues = cara.getBoundingClientRect();
      if (!despues.width) return;
      cara.animate([
        {
          transformOrigin: "top left",
          transform: `translate(${antes.left - despues.left}px, ${antes.top - despues.top}px) scale(${antes.width / despues.width})`
        },
        { transformOrigin: "top left", transform: "none" }
      ], { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }

    if (escenario && getComputedStyle(escenario).display !== "none") {
      cambiarSitio(true, false);
      // The top margin discounts the fixed header, which covers that strip
      new IntersectionObserver(([entrada]) => {
        cambiarSitio(entrada.intersectionRatio >= 0.35, true);
      }, { rootMargin: "-72px 0px 0px 0px", threshold: [0, 0.35, 1] }).observe(escenario);
      const recolocar = () => { if (enEscenario) situarEnEscenario(); };
      new ResizeObserver(recolocar).observe(escenario);
      window.addEventListener("resize", recolocar, { passive: true });
      if (document.fonts) document.fonts.ready.then(recolocar);
    }

    guia.classList.add("is-lista");

    // In the corner of a narrow screen it would cover the hero, so it waits for the first scroll
    if (!sessionStorage.getItem(claveCerrada) && !sessionStorage.getItem(claveVista)) {
      sessionStorage.setItem(claveVista, "1");
      if (!enEscenario && window.matchMedia("(max-width: 560px)").matches) {
        window.addEventListener("scroll", () => setTimeout(abrirSolo, 400), { once: true, passive: true });
      } else {
        setTimeout(abrirSolo, quieto.matches ? 0 : 1200);
      }
    }
  }

  function iniciar() {
    iniciarCampo();
    descifrar();
    iniciarIndice();
    iniciarEntradas();
    iniciarGuia();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar, { once: true });
  } else {
    iniciar();
  }
})();
