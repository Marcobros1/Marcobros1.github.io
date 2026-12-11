/* ============================================
   Cobalt: animaciones de las cuatro páginas
   Campo ASCII del hero, titular que se descifra, lista de proyectos
   con vista previa y entradas al hacer scroll. Todo respeta
   prefers-reduced-motion y el contenido se ve igual sin JavaScript.
   ============================================ */
(() => {
  "use strict";

  const raiz = document.documentElement;
  raiz.classList.add("js");
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  const punteroFino = window.matchMedia("(hover: hover) and (pointer: fine)");

  /* ---------- Campo ASCII del hero ---------- */
  // Rejilla de 8 x 16 px. La densidad crece hacia la derecha para no
  // pisar el titular, y el puntero hace de lupa sobre las celdas.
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
    // Resolución del lienzo: hasta 1,25 píxeles físicos por píxel CSS. En pantallas escaladas
    // (1,5 o 2) los glifos de 12 px se siguen leyendo nítidos y el lienzo pesa casi la mitad
    const ESCALA_MAX = 1.25;

    let columnas = 0;
    let filas = 0;
    let escala = 1;
    let estrecho = false;
    // Zonas que el campo deja libres: el bloque de texto entero (titular, párrafo
    // y botones como un solo rectángulo) y la tarjeta. El borde no es un corte
    // seco: los caracteres se desvanecen a lo largo de FUNDIDO px, así el hueco
    // se lee como un margen y no como una escalera de recortes.
    let huecos = [];
    const HOLGURA = 12;
    const FUNDIDO = 72;
    let visible = true;
    let corriendo = false;
    // Por celda, lo que no cambia entre fotogramas: la máscara de densidad y el
    // fundido junto a los huecos. Se calculan al medir, no en cada fotograma
    let mascaras = new Float32Array(0);
    let fundidos = new Float32Array(0);
    const puntero = { x: -1e4, y: -1e4 };

    // Último instante pintado: los repintados fuera del bucle lo reutilizan para
    // que el dibujo no salte a otro estado
    let tActual = 0;

    function medir() {
      escala = Math.min(window.devicePixelRatio || 1, ESCALA_MAX);
      const ancho = hero.clientWidth;
      const alto = hero.clientHeight;
      // Reasignar el tamaño de un canvas lo deja en blanco: solo se hace si cambia de verdad
      const w = Math.round(ancho * escala);
      const h = Math.round(alto * escala);
      if (lienzo.width !== w) lienzo.width = w;
      if (lienzo.height !== h) lienzo.height = h;
      columnas = Math.ceil(ancho / CELDA_X);
      filas = Math.ceil(alto / CELDA_Y);
      estrecho = ancho < 960;
      ctx.font = `${12 * escala}px "Geist Mono", ui-monospace, monospace`;
      ctx.textBaseline = "top";

      // Coordenadas en píxeles, relativas al hero. El bloque de texto se mide por
      // lo que ocupa de verdad (titular, párrafo y botones juntos), no por su
      // contenedor, que en una columna llega de lado a lado aunque el texto no.
      const base = hero.getBoundingClientRect();
      const caja = (rects) => ({
        x0: Math.min(...rects.map((r) => r.left)) - base.left - HOLGURA,
        x1: Math.max(...rects.map((r) => r.right)) - base.left + HOLGURA,
        y0: Math.min(...rects.map((r) => r.top)) - base.top - HOLGURA,
        y1: Math.max(...rects.map((r) => r.bottom)) - base.top + HOLGURA
      });
      // Hidden elements measure 0x0 at the corner: they would stretch the gap, so they don't count
      const medidas = (sel) => [...hero.querySelectorAll(sel)]
        .map((el) => el.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
      // The level menu (js/menu-juego.js) replaces the buttons: the field leaves it free too
      huecos = [caja(medidas("h1, .hero__sub, .hero__actions .btn, .menu-principal a"))];
      // El campo de ruido deja libre el sitio del retrato (el del compañero o el ASCII)
      const tarjeta = medidas(".hero__escenario, .retrato-ascii");
      if (tarjeta.length) huecos.push(caja(tarjeta));

      mascaras = new Float32Array(columnas * filas);
      fundidos = new Float32Array(columnas * filas);
      for (let f = 0; f < filas; f++) {
        for (let c = 0; c < columnas; c++) {
          const i = f * columnas + c;
          // Más denso hacia la derecha, pero contenido: el retrato es la figura y el campo, el fondo.
          // Los huecos alrededor del contenido los pone atenuar()
          mascaras[i] = estrecho ? 0.5 : Math.min(0.75, Math.max(0.3, (c / columnas - 0.15) / 0.6));
          fundidos[i] = atenuar(c, f);
        }
      }
    }

    // 0 dentro de un hueco, 1 a FUNDIDO px o más de cualquiera, y una rampa suave entre medias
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

    // Ruido continuo y barato: tres ondas cruzadas, normalizado a 0..1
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
          // Dentro de un hueco no se pinta nada: ni se calcula el ruido
          const fundido = fundidos[i];
          if (fundido === 0) continue;
          let v = ruido(c, f, t) * mascaras[i];
          const d = Math.hypot((c - pc) * 0.5, f - pf);
          if (d < 9) v += (1 - d / 9) * 0.55;
          if (estrecho) v = Math.min(v, 0.42);
          // La atenuación va después de la lupa: el puntero tampoco pinta dentro del hueco
          v *= fundido;
          if (v < 0.26) continue;
          const glifo = Math.min(RAMPA.length - 1, Math.floor(v * RAMPA.length));
          const capa = Math.min(tintas.length - 1, Math.floor(v * tintas.length));
          capas[capa].push(c, f, glifo);
        }
      }

      // Una pasada por tinta para no cambiar fillStyle en cada celda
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
      // Un dibujo por refresco de pantalla; el ruido avanza con el reloj, no con los fotogramas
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

    // Se para fuera de pantalla y con la pestaña oculta
    new IntersectionObserver(([entrada]) => {
      visible = entrada.isIntersecting;
      if (visible) arrancar();
    }).observe(hero);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) arrancar();
    });
    // Repinta en el mismo instante tras medir: nunca queda un fotograma en blanco
    // The text block too: when the level menu replaces the buttons, the gap moves
    // even if the hero keeps its size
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

    // El lienzo no dispara la carga de la fuente: hay que pedirla
    const fuente = document.fonts ? document.fonts.load('12px "Geist Mono"') : Promise.resolve();
    fuente.catch(() => {}).then(() => {
      medir();
      pintar(quieto.matches ? 12 : performance.now() / 1000);
      arrancar();
    });
  }

  /* ---------- Titular que se descifra ---------- */
  // El texto real queda en un span oculto para lectores de pantalla y el
  // revuelto va en otro con aria-hidden, así nadie oye los caracteres falsos.
  function descifrar() {
    const titular = document.querySelector(".hero h1");
    if (!titular || quieto.matches) return;

    // Tres capas: el texto para lectores de pantalla, una copia invisible que
    // ocupa el sitio del texto final y el revuelto superpuesto encima. El
    // revuelto nunca cambia el tamaño del titular, así que el hero (y el campo
    // ASCII que se mide con él) no se mueve durante la animación.
    const final = titular.textContent.trim();
    // El marcado original (por ejemplo, la palabra de remate en cursiva) se restaura al terminar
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

  /* ---------- Lista de proyectos con vista previa ---------- */
  // Solo con ratón: en pantallas táctiles no hay hover que seguir.
  function iniciarIndice() {
    const lista = document.querySelector(".indice");
    if (!lista || !punteroFino.matches || lista.hasAttribute("data-seleccion")) return;

    const caja = document.createElement("div");
    caja.className = "indice__vista";
    caja.setAttribute("aria-hidden", "true");
    const imagen = document.createElement("img");
    imagen.alt = "";
    // Encima de la captura, la misma captura en caracteres, que se disuelve celda a celda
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

    // Una fila sin portada oculta la vista, para no dejar la de la fila anterior
    for (const fila of lista.querySelectorAll(".indice__fila")) {
      fila.addEventListener("pointerenter", () => {
        if (fila.dataset.vista) {
          imagen.src = fila.dataset.vista;
          // Un sprite vertical se ve entero; una captura llena el marco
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

  // Dibuja la imagen en caracteres sobre el lienzo y la borra celda a celda en orden
  // aleatorio, dejando ver la captura de debajo. Las imágenes se guardan para no
  // volver a decodificarlas. Con movimiento reducido no hace nada: se ve la captura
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
      // Mientras se decodifica, el velo tapa la captura con el fondo liso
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
        // La densidad sale de cuánto se aparta cada celda del tono medio de la captura, no de su
        // brillo: en una web clara o en un juego oscuro se marcan igual el texto, los bordes y los bloques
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
          // Arranca despacio y acaba deprisa: la imagen en caracteres se llega a leer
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
        // Si el navegador frena los fotogramas (pestaña en segundo plano), el velo no se queda tapando la captura
        setTimeout(() => {
          if (mio === turno) ctx.clearRect(0, 0, lienzo.width, lienzo.height);
        }, DURACION + 150);
      }).catch(() => ctx.clearRect(0, 0, lienzo.width, lienzo.height));
    };
  }

  /* ---------- Entradas al hacer scroll ---------- */
  // Lo que ya está en pantalla al cargar no se toca, para que no parpadee.
  // El resto entra escalonado por tandas, en el orden en que aparece.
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
    // Se dispara un poco antes de que la pieza llegue: así ya está entrando cuando se lee,
    // en vez de verse gris un instante al llegar con el scroll
    }, { rootMargin: "0px 0px 12% 0px", threshold: 0 });

    const alto = window.innerHeight;
    for (const pieza of piezas) {
      if (pieza.getBoundingClientRect().top < alto) continue;
      pieza.classList.add("reveal");
      observador.observe(pieza);
    }
  }

  /* ---------- Acompañante: el retrato que presenta cada página ---------- */
  // Se abre solo una vez por página y sesión. Si el visitante lo cierra, deja de
  // abrirse solo en el resto de páginas, pero la cara sigue en la esquina para
  // reabrirlo. Sin JavaScript no se muestra nada: el aside entero lleva hidden
  // en CSS hasta que el script lo prepara.
  function iniciarGuia() {
    const guia = document.querySelector(".guia");
    if (!guia) return;

    let frases = [...guia.querySelectorAll(".guia__frases li")].map((li) => li.textContent.trim());
    if (!frases.length) return;
    // La página larga (js/santal.js) cambia las frases al entrar en cada sección y avisa con este
    // evento. Si la caja está abierta, empieza la lista nueva; si está cerrada, solo se abre cuando
    // el evento lo pide (detail.abrir), sin simular un clic, que la daría por cerrada
    guia.addEventListener("guia:frases", (e) => {
      frases = [...guia.querySelectorAll(".guia__frases li")].map((li) => li.textContent.trim());
      if (e.detail && e.detail.abrir) abrirSolo();
      else if (!caja.hidden) mostrar(0);
    });

    // Zonas que la caja no debe tapar (js/menu-juego.js avisa con guia:proteger): el panel
    // de la selección de proyecto y la ficha de jugador. Mientras están a la vista la caja
    // no se abre sola y, si estaba abierta, se cierra sin darla por cerrada. Si el
    // visitante pulsa la cara, se abre igual: lo ha pedido él
    let protegido = false;
    document.addEventListener("guia:proteger", (e) => {
      protegido = Boolean(e.detail);
      if (protegido && !caja.hidden) ocultar(false);
    });

    // Otro script puede pedirle una frase suelta (el código Konami, por ejemplo)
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
    // Solo se cambia la imagen si es otra: reasignar el mismo GIF lo reinicia
    const ponerRetrato = (src) => {
      if (src && retrato.getAttribute("src") !== src) retrato.src = src;
    };
    const siguiente = guia.querySelector(".guia__siguiente");
    const cerrar = guia.querySelector(".guia__cerrar");
    // En reposo, la animación idle (parpadea); mientras escribe, la de hablar.
    // Con "reducir movimiento" se queda quieto en el primer fotograma.
    const reposoSrc = quieto.matches ? retrato.dataset.quieto : retrato.getAttribute("src");
    const hablaSrc = retrato.dataset.habla;
    ponerRetrato(reposoSrc);
    const VELOCIDAD = 28;
    const claveVista = `guia-vista-${guia.dataset.pagina}`;
    const claveCerrada = "guia-cerrada";

    let indice = 0;
    let temporizador = 0;
    let escribiendo = false;

    // El GIF de hablar se precarga para que la boca se mueva desde la primera letra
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

      // Efecto de máquina de escribir, letra a letra, mientras la boca se mueve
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
      // Un clic a mitad de frase la completa; el siguiente pasa de frase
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

    /* ----- Escenario: en grande dentro del hero, en la esquina al bajar ----- */
    // Solo en la portada, que es la única página con .hero__escenario
    const escenario = document.querySelector(".hero__escenario");
    let enEscenario = false;

    // Copia la posición y el tamaño del hueco a la guía, en coordenadas de página
    function situarEnEscenario() {
      const r = escenario.getBoundingClientRect();
      // Ancho útil sin la barra de scroll, para que el bocadillo nunca se salga
      const util = document.documentElement.clientWidth;
      const margen = 16;
      const anchoCaja = Math.min(380, util - 2 * margen);
      // El bocadillo se centra bajo el retrato, pero sin salirse por los lados
      const centro = r.left + r.width / 2;
      const izquierdaCaja = Math.max(margen, Math.min(centro - anchoCaja / 2, util - margen - anchoCaja));
      guia.style.setProperty("--esc-x", `${r.left + window.scrollX}px`);
      guia.style.setProperty("--esc-y", `${r.top + window.scrollY}px`);
      guia.style.setProperty("--esc-w", `${r.width}px`);
      guia.style.setProperty("--esc-caja", `${anchoCaja}px`);
      guia.style.setProperty("--esc-desvio", `${izquierdaCaja - (centro - anchoCaja / 2)}px`);
    }

    // Cambia de sitio con un salto: FLIP sobre el retrato (solo transform)
    function cambiarSitio(alEscenario, animar) {
      if (alEscenario === enEscenario) return;
      const antes = cara.getBoundingClientRect();
      // Al irse a la esquina el bocadillo se cierra, sin darlo por cerrado para siempre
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
      // Antes de mostrarse: así no aparece un instante en la esquina
      cambiarSitio(true, false);
      // Vuelve a la esquina cuando el hueco del retrato sale casi entero de la vista.
      // El margen superior descuenta la cabecera fija, que tapa esa franja
      new IntersectionObserver(([entrada]) => {
        cambiarSitio(entrada.intersectionRatio >= 0.35, true);
      }, { rootMargin: "-72px 0px 0px 0px", threshold: [0, 0.35, 1] }).observe(escenario);
      // Si el hueco cambia de tamaño o de sitio, el retrato lo sigue
      const recolocar = () => { if (enEscenario) situarEnEscenario(); };
      new ResizeObserver(recolocar).observe(escenario);
      window.addEventListener("resize", recolocar, { passive: true });
      if (document.fonts) document.fonts.ready.then(recolocar);
    }

    guia.classList.add("is-lista");

    // Primera visita a la página en la sesión: se abre sola, sin robar el foco.
    // En la esquina de una pantalla estrecha taparía el hero, así que espera al
    // primer scroll. En el escenario no tapa nada: el bocadillo va bajo el retrato.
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
