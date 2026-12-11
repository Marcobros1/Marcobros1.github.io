/* ============================================
   La web como menú de un juego.
   - Selección de nivel en la portada, con CONTINUAR al último proyecto visto.
   - Portfolio como selección de proyecto: lista, captura grande y ficha.
   - Fichas de estadísticas en las tarjetas, construidas desde sus data-ficha-*.
   - Ficha de desarrollador en Biografía, desde el JSON de #datos-jugador.
   - Sonido sintetizado con Web Audio, apagado hasta que se activa en la pausa (Escape).
   Las funciones puras se exportan para los tests (tests/menu-juego*.test.mjs).
   ============================================ */
(() => {
  "use strict";

  // ---------- Lógica pura ----------

  // Siguiente índice visible en la dirección dada (1 abajo, -1 arriba).
  // Con actual -1 empieza por el primero (o el último, si sube). Sin visibles, -1
  function moverCursor(actual, direccion, visibles, opciones) {
    const ciclico = !opciones || opciones.ciclico !== false;
    const total = visibles.length;
    if (!visibles.some(Boolean)) return -1;

    let i = actual < 0 ? (direccion > 0 ? -1 : total) : actual;
    for (let paso = 0; paso < total; paso++) {
      i += direccion;
      if (i < 0 || i >= total) {
        if (!ciclico) return actual;
        i = (i + total) % total;
      }
      if (visibles[i]) return i;
    }
    return actual;
  }

  // Campos de la ficha en orden fijo. Lo que no tenga un valor real no aparece
  const CAMPOS = [
    ["motor", "Motor"],
    ["stack", "Stack"],
    ["equipo", "Equipo"],
    ["rol", "Rol"],
    ["dato", "Dato"],
  ];

  function construirFicha(datos) {
    if (!datos) return [];
    const ficha = [];
    for (const [clave, etiqueta] of CAMPOS) {
      const valor = typeof datos[clave] === "string" ? datos[clave].trim() : "";
      if (valor) ficha.push([etiqueta, valor]);
    }
    return ficha;
  }

  // Lo que muestra el panel de la selección para el proyecto i (índice ajustado a la lista)
  function vistaSeleccion(proyectos, i) {
    if (!proyectos || !proyectos.length) return null;
    const indice = Math.min(Math.max(i, 0), proyectos.length - 1);
    const p = proyectos[indice];
    return {
      indice,
      id: p.id,
      titulo: p.titulo,
      tipo: p.tipo || "",
      imagen: p.imagen || null,
      ajuste: p.ajuste === "contener" ? "contener" : "cubrir",
      video: p.video || null,
      enlace: p.enlace,
      ficha: construirFicha(p.ficha),
    };
  }

  // The panel only plays a project's video once the person picks it. On page load it
  // shows the still image: the Your Mask video weighs 27 MB and playing it there made
  // every visit download it (caught by the browser tests on 10/12/2026)
  function debeReproducirVideo(vista, { eligioLaPersona, movimientoReducido }) {
    if (!vista.video) return false;
    if (movimientoReducido) return false;
    return eligioLaPersona;
  }

  // Atributos de la ficha de desarrollador en orden fijo. Cada uno es una lista de valores
  const ATRIBUTOS = [
    ["perfil", "Perfil"],
    ["estudios", "Estudios"],
    ["idiomas", "Idiomas"],
    ["lenguajes", "Lenguajes"],
    ["herramientas", "Herramientas"],
    ["certificaciones", "Certificaciones"],
    ["logros", "Logros"],
  ];

  function construirFichaJugador(datos) {
    if (!datos) return [];
    const ficha = [];
    for (const [clave, etiqueta] of ATRIBUTOS) {
      const bruto = datos[clave];
      const lista = Array.isArray(bruto) ? bruto : typeof bruto === "string" ? [bruto] : [];
      const valores = lista.filter((v) => typeof v === "string").map((v) => v.trim()).filter(Boolean);
      if (valores.length) ficha.push([etiqueta, valores]);
    }
    return ficha;
  }

  // Escape solo abre la pausa cuando no tiene otra tarea: cerrar la caja del
  // compañero, salir de un campo o de la pantalla completa van antes
  function decidirEscape(estado) {
    const e = estado || {};
    if (e.cajaAbierta || e.enCampo || e.pantallaCompleta) return "ninguna";
    return e.pausaAbierta ? "cerrar-pausa" : "abrir-pausa";
  }

  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

  // Avanza el código Konami con una tecla. Una tecla equivocada no tira todo el
  // avance: se queda con el prefijo más largo que siga valiendo (↑↑↑ sigue en ↑↑)
  function avanzarKonami(progreso, tecla) {
    const t = typeof tecla === "string" && tecla.length === 1 ? tecla.toLowerCase() : tecla;
    const tecleado = [...KONAMI.slice(0, progreso), t];
    for (let inicio = 0; inicio < tecleado.length; inicio++) {
      const resto = tecleado.slice(inicio);
      if (resto.every((k, i) => k === KONAMI[i])) {
        if (resto.length === KONAMI.length) return { progreso: 0, completo: true };
        return { progreso: resto.length, completo: false };
      }
    }
    return { progreso: 0, completo: false };
  }

  // Partida guardada: una sola clave con el id del último proyecto visto. Si el
  // almacenamiento falla (modo privado, cuota), la web sigue igual
  const CLAVE_PARTIDA = "menu-juego-partida";

  function leerPartida(almacen, idsValidos) {
    try {
      const id = almacen ? almacen.getItem(CLAVE_PARTIDA) : null;
      return id && idsValidos.includes(id) ? id : null;
    } catch (error) {
      return null;
    }
  }

  function guardarPartida(almacen, id) {
    if (!almacen || !id) return false;
    try {
      almacen.setItem(CLAVE_PARTIDA, id);
      return true;
    } catch (error) {
      return false;
    }
  }

  // Los logros nombran su proyecto entre paréntesis: "Nota 10 en el TFG (Your Mask)"
  const normalizar = (texto) => texto.replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();

  function logroDeProyecto(logros, titulo) {
    if (!Array.isArray(logros) || !titulo) return null;
    for (const logro of logros) {
      const m = /^(.*)\(([^)]+)\)\s*$/.exec(logro);
      if (m && normalizar(m[2]) === normalizar(titulo)) return m[1].trim();
    }
    return null;
  }

  // El aviso de un logro sale una vez por sesión: vistos guarda los proyectos ya avisados
  function siguienteAvisoLogro(vistos, id, logro) {
    const lista = Array.isArray(vistos) ? vistos : [];
    if (!logro || lista.includes(id)) return { mostrar: false, vistos: lista };
    return { mostrar: true, vistos: [...lista, id] };
  }

  // Mapa del mundo: un nivel por lugar, en el orden en que se llegó a cada uno
  function construirMapa(hitos) {
    if (!Array.isArray(hitos)) return [];
    const lugares = new Map();
    for (const h of hitos) {
      const texto = typeof h.texto === "string" ? h.texto.trim() : "";
      if (!texto || !h.lugar) continue;
      if (!lugares.has(h.lugar)) lugares.set(h.lugar, []);
      lugares.get(h.lugar).push({ texto, fechas: h.fechas || "", desde: String(h.desde || "") });
    }
    const porFecha = (a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0);
    return [...lugares.entries()]
      .map(([lugar, lista]) => ({ lugar, hitos: lista.sort(porFecha) }))
      .sort((a, b) => porFecha(a.hitos[0], b.hitos[0]))
      .map((n, i) => ({ nivel: i + 1, lugar: n.lugar, hitos: n.hitos.map(({ texto, fechas }) => ({ texto, fechas })) }));
  }

  // Nivel completado: devuelve el nivel actual y la sección siguiente, o null si
  // no hay siguiente sección, no se encuentra la sección o no hay secciones
  function nivelCompletado(id, secciones) {
    if (!Array.isArray(secciones) || secciones.length === 0) return null;
    const seccion = secciones.find((s) => s.id === id);
    if (!seccion || !seccion.siguiente) return null;
    return {
      nivel: seccion.nivel,
      siguiente: seccion.siguiente,
      tituloSiguiente: seccion.tituloSiguiente,
    };
  }

  // La frase del compañero es la primera frase del texto de la tarjeta, recortada por
  // una palabra entera si no cabe en el bocadillo
  function fraseDeProyecto(texto, maximo) {
    if (!texto) return "";
    const limpio = texto.replace(/\s+/g, " ").trim();
    const m = /^.*?[.!?](?=\s|$)/.exec(limpio);
    const frase = m ? m[0] : limpio;
    const tope = maximo || 140;
    if (frase.length <= tope) return frase;
    const corte = frase.slice(0, tope - 1);
    return `${corte.slice(0, corte.lastIndexOf(" ")).replace(/[,;:]$/, "")}…`;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      moverCursor, construirFicha, vistaSeleccion, construirFichaJugador,
      decidirEscape, avanzarKonami, KONAMI, leerPartida, guardarPartida, CLAVE_PARTIDA,
      logroDeProyecto, siguienteAvisoLogro, construirMapa, fraseDeProyecto,
      nivelCompletado, debeReproducirVideo,
    };
  }
  if (typeof document === "undefined") return;

  // ---------- Sonido (Web Audio, sin ficheros) ----------
  // El contexto se crea al activar el botón, que ya es un gesto del usuario
  let audio = null;
  let sonidoActivo = false;

  function nota(frecuencia, inicio, duracion, volumen) {
    if (!audio) return;
    const t = audio.currentTime + inicio;
    const osc = audio.createOscillator();
    const gan = audio.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(frecuencia, t);
    gan.gain.setValueAtTime(volumen, t);
    gan.gain.exponentialRampToValueAtTime(0.0001, t + duracion);
    osc.connect(gan).connect(audio.destination);
    osc.start(t);
    osc.stop(t + duracion + 0.02);
  }

  const sonidos = {
    cursor: () => nota(880, 0, 0.04, 0.03),
    abrir: () => {
      nota(660, 0, 0.06, 0.035);
      nota(990, 0.06, 0.09, 0.035);
    },
  };

  function sonar(nombre) {
    if (sonidoActivo && audio) sonidos[nombre]();
  }

  // ---------- Selección de nivel en la portada ----------
  // Con JavaScript, la lista de niveles sustituye a los dos botones de la portada y se
  // recorre con las flechas y el cursor ▶. Sin JavaScript se ven los botones de siempre
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Opción CONTINUAR: último proyecto visto, guardado en una sola clave de localStorage.
  // The project's name comes from the project index: the menu only links to sections
  function crearContinuar() {
    const nombresIndice = [...document.querySelectorAll(".indice__nombre")];
    const idsIndice = nombresIndice.map((a) => a.getAttribute("href").slice(1));
    const continuarId = leerPartida(localStorage, idsIndice);
    if (!continuarId) return null;
    const referencia = nombresIndice.find((a) => a.getAttribute("href") === `#${continuarId}`);
    const enlace = document.createElement("a");
    enlace.href = `#${continuarId}`;
    enlace.textContent = `CONTINUAR: ${referencia.textContent.trim()}`;
    enlace.className = "menu-principal__continuar";
    return enlace;
  }

  function iniciarSeleccionDeNivel() {
    const menu = document.querySelector(".menu-principal");
    if (!menu) return;

    const opciones = [...menu.querySelectorAll("a")];
    const continuar = crearContinuar();
    if (continuar) {
      const fila = document.createElement("li");
      fila.append(continuar);
      menu.querySelector("ul").prepend(fila);
      opciones.unshift(continuar);
    }

    let actual = 0;
    function marcarOpcion(i, conSonido) {
      if (i < 0 || i === actual) return;
      opciones[actual].classList.remove("is-seleccionada");
      actual = i;
      opciones[actual].classList.add("is-seleccionada");
      if (conSonido) sonar("cursor");
    }

    opciones[0].classList.add("is-seleccionada");
    document.documentElement.classList.add("seleccion-de-nivel");
    menu.hidden = false;

    // Flechas arriba y abajo con el cursor ▶; Enter sigue el enlace
    menu.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const i = moverCursor(actual, e.key === "ArrowDown" ? 1 : -1, opciones.map(() => true), { ciclico: true });
      marcarOpcion(i, true);
      opciones[i].focus();
    });
    opciones.forEach((opcion, i) => {
      opcion.addEventListener("focus", () => marcarOpcion(i, false));
      opcion.addEventListener("pointerenter", () => marcarOpcion(i, true));
      opcion.addEventListener("click", () => sonar("abrir"));
    });
  }

  // ---------- Ficha de desarrollador ----------
  function iniciarJugador() {
    const hueco = document.getElementById("ficha-jugador");
    const fuente = document.getElementById("datos-jugador");
    if (!hueco || !fuente) return;
    let datos = null;
    try {
      datos = JSON.parse(fuente.textContent);
    } catch (error) {
      return;
    }
    const ficha = construirFichaJugador(datos);
    if (!ficha.length) return;

    const titulo = document.createElement("h2");
    titulo.className = "jugador__titulo";
    titulo.textContent = "Ficha de desarrollador";
    const cara = document.createElement("img");
    cara.className = "jugador__cara";
    cara.src = "assets/images/marco-cara.png?v=2";
    cara.alt = "";
    cara.width = 96;
    cara.height = 96;
    const nombre = document.createElement("p");
    nombre.className = "jugador__nombre";
    nombre.textContent = "Marco de Miguel Parga";
    const cabeza = document.createElement("div");
    cabeza.className = "jugador__cabeza";
    const texto = document.createElement("div");
    texto.append(titulo, nombre);
    cabeza.append(cara, texto);

    const lista = document.createElement("dl");
    lista.className = "jugador__atributos";
    for (const [etiqueta, valores] of ficha) {
      const fila = document.createElement("div");
      // Lenguajes y herramientas son el inventario: casillas en rejilla
      const inventario = etiqueta === "Lenguajes" || etiqueta === "Herramientas";
      fila.className = `jugador__fila jugador__fila--${etiqueta === "Logros" ? "logros" : inventario ? "inventario" : "lista"}`;
      const dt = document.createElement("dt");
      dt.textContent = etiqueta;
      const dd = document.createElement("dd");
      const ul = document.createElement("ul");
      for (const valor of valores) {
        const li = document.createElement("li");
        li.textContent = valor;
        ul.append(li);
      }
      dd.append(ul);
      fila.append(dt, dd);
      lista.append(fila);
    }
    hueco.append(cabeza, lista);
    hueco.hidden = false;
  }

  // ---------- Fichas de estadísticas ----------
  function iniciarFichas() {
    for (const tarjeta of document.querySelectorAll(".project[data-ficha-dato], .project[data-ficha-motor], .project[data-ficha-stack]")) {
      const filas = construirFicha({
        motor: tarjeta.dataset.fichaMotor,
        stack: tarjeta.dataset.fichaStack,
        equipo: tarjeta.dataset.fichaEquipo,
        rol: tarjeta.dataset.fichaRol,
        dato: tarjeta.dataset.fichaDato,
      });
      if (!filas.length) continue;

      const ficha = document.createElement("dl");
      ficha.className = "ficha";
      for (const [etiqueta, valor] of filas) {
        const par = document.createElement("div");
        par.className = etiqueta === "Dato" ? "ficha__par ficha__par--dato" : "ficha__par";
        const dt = document.createElement("dt");
        dt.textContent = etiqueta;
        const dd = document.createElement("dd");
        dd.textContent = valor;
        par.append(dt, dd);
        ficha.append(par);
      }
      const desc = tarjeta.querySelector(".project__desc");
      if (desc) desc.after(ficha);
    }
  }

  // ---------- Portfolio: pantalla de selección de proyecto ----------
  // La lista a un lado y, al otro, la captura grande y la ficha del proyecto marcado.
  // Las flechas, el ratón, el foco y el toque cambian la selección; Enter o el clic abren
  // el proyecto. La ficha sale de los data-ficha-* del propio proyecto.
  function leerProyectos(filas) {
    return filas.map((fila) => {
      const enlace = fila.querySelector(".indice__nombre");
      const destino = document.querySelector(enlace.getAttribute("href"));
      const d = destino ? destino.dataset : {};
      const tipo = fila.querySelector(".indice__tipo");
      const destinoProyecto = document.querySelector(enlace.getAttribute("href"));
      const desc = destinoProyecto ? destinoProyecto.querySelector(".project__desc") : null;
      return {
        id: enlace.getAttribute("href").slice(1),
        titulo: enlace.textContent.trim(),
        tipo: tipo ? tipo.textContent.trim() : "",
        imagen: fila.dataset.vista,
        ajuste: fila.dataset.vistaAjuste,
        video: fila.dataset.video,
        enlace: enlace.getAttribute("href"),
        desc: desc ? desc.textContent.trim() : "",
        ficha: { motor: d.fichaMotor, stack: d.fichaStack, equipo: d.fichaEquipo, rol: d.fichaRol, dato: d.fichaDato },
      };
    });
  }

  function crear(etiqueta, clase) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    return el;
  }

  function iniciarSeleccion() {
    const lista = document.querySelector(".indice[data-seleccion]");
    if (!lista) return;
    const filas = [...lista.querySelectorAll(".indice__fila")];
    const enlaces = filas.map((fila) => fila.querySelector(".indice__nombre"));
    const proyectos = leerProyectos(filas);
    // Logros del jugador (de #datos-jugador): para el aviso al llegar a un proyecto
    let logros = [];
    try {
      const fuente = document.getElementById("datos-jugador");
      if (fuente) logros = JSON.parse(fuente.textContent).logros || [];
    } catch (error) {
      logros = [];
    }
    const vistosLogros = [];
    let temporizadorAviso = 0;

    function mostrarAvisoLogro(texto) {
      avisoLogro.textContent = `Logro: ${texto}`;
      avisoLogro.hidden = false;
      clearTimeout(temporizadorAviso);
      temporizadorAviso = setTimeout(() => { avisoLogro.hidden = true; }, 3000);
    }

    let actual = -1;

    // Panel: captura (o vídeo) y ficha. Repite lo que ya está en la página, así que
    // solo el nombre del proyecto se anuncia, en una región viva
    const panel = crear("div", "seleccion__panel");
    const medio = crear("div", "seleccion__medio");
    const img = crear("img");
    img.alt = "";
    img.decoding = "async";
    const video = crear("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "none";
    video.setAttribute("aria-hidden", "true");
    video.hidden = true;
    medio.append(img, video);
    const nombre = crear("p", "seleccion__titulo");
    nombre.setAttribute("aria-live", "polite");
    const tipo = crear("p", "seleccion__tipo");
    const ficha = crear("dl", "ficha seleccion__ficha");
    const abrir = crear("a", "seleccion__abrir");
    const avisoLogro = crear("div", "seleccion__aviso-logro");
    avisoLogro.setAttribute("role", "status");
    avisoLogro.hidden = true;
    panel.append(medio, nombre, tipo, ficha, abrir, avisoLogro);

    const envoltorio = crear("div", "seleccion");
    lista.before(envoltorio);
    envoltorio.append(lista, panel);
    lista.classList.add("indice--menu");

    function pintar(v, eligioLaPersona) {
      nombre.textContent = v.titulo;
      tipo.textContent = v.tipo;
      medio.classList.toggle("seleccion__medio--contener", v.ajuste === "contener");
      if (debeReproducirVideo(v, { eligioLaPersona, movimientoReducido: quieto.matches })) {
        if (video.getAttribute("src") !== v.video) video.src = v.video;
        video.poster = v.imagen || "";
        video.hidden = false;
        img.hidden = true;
        video.play().catch(() => {});
      } else {
        video.pause();
        video.hidden = true;
        img.hidden = !v.imagen;
        if (v.imagen) img.src = v.imagen;
      }
      ficha.replaceChildren();
      for (const [etiqueta, valor] of v.ficha) {
        const par = crear("div", etiqueta === "Dato" ? "ficha__par ficha__par--dato" : "ficha__par");
        const dt = crear("dt");
        dt.textContent = etiqueta;
        const dd = crear("dd");
        dd.textContent = valor;
        par.append(dt, dd);
        ficha.append(par);
      }
      ficha.hidden = !v.ficha.length;
      abrir.href = v.enlace;
      abrir.textContent = `Abrir ${v.titulo}`;
    }

    // eligioLaPersona is false only for the automatic first selection on page load
    function seleccionar(i, conSonido, eligioLaPersona = true) {
      if (i < 0 || i === actual) return;
      if (actual >= 0) filas[actual].classList.remove("is-seleccionada");
      const v = vistaSeleccion(proyectos, i);
      actual = v.indice;
      filas[actual].classList.add("is-seleccionada");
      pintar(v, eligioLaPersona);
      if (conSonido) sonar("cursor");
      // Partida guardada: recuerda el último proyecto visto, en una sola clave. The
      // automatic first selection on page load is not a visit: it would offer
      // CONTINUAR to everyone on their second visit
      if (eligioLaPersona) guardarPartida(localStorage, proyectos[actual].id);
      // El compañero comenta el proyecto elegido (frase del texto de la tarjeta).
      // js/cobalt.js recibe guia:decir y abre la caja si no está protegiendo el panel.
      const frase = fraseDeProyecto(v.desc);
      if (frase) document.dispatchEvent(new CustomEvent("guia:decir", { detail: { texto: frase } }));
      // Aviso de logro la primera vez que se llega a un proyecto con logro, una vez por sesión
      const logro = logroDeProyecto(logros, v.titulo);
      const estadoAviso = siguienteAvisoLogro(vistosLogros, v.id, logro);
      vistosLogros.length = 0;
      estadoAviso.vistos.forEach((idVisto) => vistosLogros.push(idVisto));
      if (estadoAviso.mostrar && logro) mostrarAvisoLogro(logro);
    }

    const visibles = () => filas.map((fila) => !fila.hidden && fila.getClientRects().length > 0);

    lista.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const i = moverCursor(actual, e.key === "ArrowDown" ? 1 : -1, visibles(), { ciclico: true });
      if (i < 0) return;
      e.preventDefault();
      seleccionar(i, true);
      enlaces[i].focus();
    });

    let ultimoPuntero = "mouse";
    filas.forEach((fila, i) => {
      fila.addEventListener("focusin", () => seleccionar(i, false));
      fila.addEventListener("pointerdown", (e) => {
        ultimoPuntero = e.pointerType;
      });
      fila.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") seleccionar(i, true);
      });
    });

    // En táctil con dos columnas, el primer toque elige y el segundo abre. En una sola
    // columna (móvil) el panel queda arriba, así que el toque abre directamente
    const unaColumna = window.matchMedia("(max-width: 960px)");
    enlaces.forEach((enlace, i) => {
      enlace.addEventListener("click", (e) => {
        if (ultimoPuntero === "touch" && actual !== i && !unaColumna.matches) {
          e.preventDefault();
          seleccionar(i, true);
          return;
        }
        sonar("abrir");
      });
    });
    abrir.addEventListener("click", () => sonar("abrir"));

    seleccionar(0, false, false);
  }

  // ---------- El compañero no tapa la selección ni la ficha ----------
  // Mientras el panel de la selección o la ficha de jugador ocupan buena parte de la
  // pantalla, js/cobalt.js no abre la caja sola y cierra la que hubiera abierta. Se
  // eligió esto y no moverla: en una pantalla de 390 px no hay otro sitio libre
  function iniciarProteccion() {
    const zonas = [document.querySelector(".seleccion__panel"), document.getElementById("ficha-jugador")]
      .filter((z) => z && !z.hidden);
    if (!zonas.length || !("IntersectionObserver" in window)) return;
    const visibles = new Set();
    let antes = false;
    const observador = new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        if (e.isIntersecting && e.intersectionRect.height > window.innerHeight * 0.25) visibles.add(e.target);
        else visibles.delete(e.target);
      }
      const ahora = visibles.size > 0;
      if (ahora === antes) return;
      antes = ahora;
      document.dispatchEvent(new CustomEvent("guia:proteger", { detail: ahora }));
    }, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    zonas.forEach((z) => observador.observe(z));
  }

  // Nivel completado: al terminar de leer una sección, muestra una franja con el
  // nivel y el enlace a la siguiente. Sin JavaScript no hay franja: no estorba.
  function iniciarNivelCompletado() {
    const secciones = [...document.querySelectorAll(".seccion[data-siguiente]")];
    if (!secciones.length) return;

    const banner = document.createElement("div");
    banner.className = "nivel-completado";
    banner.setAttribute("role", "status");
    banner.hidden = true;
    document.body.append(banner);

    let mostrando = false;

    function mostrarNivel(id) {
      const resultado = nivelCompletado(id, secciones.map((s) => ({
        id: s.id,
        nivel: s.dataset.nivel ? Number(s.dataset.nivel) : null,
        siguiente: s.dataset.siguiente || null,
        tituloSiguiente: s.dataset.tituloSiguiente || null,
      })));
      if (!resultado || !resultado.siguiente || !resultado.tituloSiguiente) return;
      banner.innerHTML = `NIVEL ${resultado.nivel} COMPLETADO · <a class="nivel-completado__enlace" href="#${resultado.siguiente}">${resultado.tituloSiguiente}</a>`;
      banner.hidden = false;
      mostrando = true;
      setTimeout(() => { banner.hidden = true; mostrando = false; }, 4000);
    }

    secciones.forEach((seccion) => {
      new IntersectionObserver((entradas) => {
        for (const entrada of entradas) {
          if (mostrando) continue;
          if (entrada.isIntersecting) continue;
          if (entrada.boundingClientRect.top > 0) continue;
          mostrarNivel(seccion.id);
        }
      }, { threshold: 0 }).observe(seccion);
    });
  }

  function iniciar() {
    iniciarSeleccionDeNivel();
    iniciarFichas();
    iniciarSeleccion();
    iniciarJugador();
    iniciarProteccion();
    iniciarMapa();
    iniciarPausa();
    iniciarKonami();
    iniciarNivelCompletado();
  }

  // Código Konami: ↑↑↓↓←→←→BA. No bloquea el scroll ni las flechas de la selección.
  function iniciarKonami() {
    let progreso = 0;
    document.addEventListener("keydown", (e) => {
      const activo = document.activeElement;
      // Sin foco en campo, selección ni menú: las flechas siguen su uso normal
      if (activo && activo !== document.body && activo !== document.documentElement) return;
      const resultado = avanzarKonami(progreso, e.key);
      progreso = resultado.progreso;
      if (resultado.completo) {
        progreso = 0;
        guiñarCompanero();
        window.open("https://marcobros1.itch.io/marcos-game-gallery", "_blank");
      }
    });
  }

  function guiñarCompanero() {
    const cara = document.querySelector(".guia__cara");
    if (!cara) return;
    cara.classList.add("guia__cara--guiño");
    setTimeout(() => cara.classList.remove("guia__cara--guiño"), 400);
  }

  function esCampo(elemento) {
    return elemento && (elemento.tagName === "INPUT" || elemento.tagName === "TEXTAREA" || elemento.tagName === "SELECT");
  }

  // Pausa con Escape: solo se abre cuando Escape no tiene otra tarea
  // (cerrar la caja del compañero, salir de un campo o de pantalla completa van primero).
  function iniciarPausa() {
    const pausa = document.createElement("div");
    pausa.id = "pausa";
    pausa.className = "pausa";
    pausa.setAttribute("role", "dialog");
    pausa.setAttribute("aria-label", "Pausa");
    pausa.hidden = true;
    pausa.innerHTML = `
      <h2 class="pausa__titulo">Pausa</h2>
      <ul class="pausa__lista">
        <li><button class="pausa__cerrar" type="button">Volver</button></li>
        <li><a class="pausa__enlace" href="#main">Ir a Inicio</a></li>
        <li><a class="pausa__enlace" href="#biografia">Ir a Biografía</a></li>
        <li><a class="pausa__enlace" href="#portfolio">Ir a Portfolio</a></li>
        <li><a class="pausa__enlace" href="#contacto">Ir a Contacto</a></li>
        <li><button class="pausa__sonido" type="button" aria-pressed="${String(sonidoActivo)}">Sonido: <span class="pausa__sonido__estado">${sonidoActivo ? "activado" : "apagado"}</span></button></li>
      </ul>
    `;
    document.body.append(pausa);

    const cerrar = pausa.querySelector(".pausa__cerrar");
    const botonSonido = pausa.querySelector(".pausa__sonido");
    const estadoSonido = pausa.querySelector(".pausa__sonido__estado");
    const enlaces = pausa.querySelectorAll(".pausa__enlace");

    function abrirPausa() {
      pausa.hidden = false;
      pausa.setAttribute("aria-modal", "true");
      cerrar.focus({ preventScroll: true });
    }

    function cerrarPausa() {
      pausa.hidden = true;
      pausa.removeAttribute("aria-modal");
    }

    cerrar.addEventListener("click", cerrarPausa);
    enlaces.forEach((enlace) => enlace.addEventListener("click", cerrarPausa));

    botonSonido.addEventListener("click", () => {
      sonidoActivo = !sonidoActivo;
      const Contexto = window.AudioContext || window.webkitAudioContext;
      if (sonidoActivo && !audio && Contexto) audio = new Contexto();
      if (audio && audio.state === "suspended") audio.resume();
      botonSonido.setAttribute("aria-pressed", String(sonidoActivo));
      estadoSonido.textContent = sonidoActivo ? "activado" : "apagado";
      if (sonidoActivo) sonar("cursor");
      cerrarPausa();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const guiaCaja = document.getElementById("guia-caja");
      const estado = {
        cajaAbierta: guiaCaja ? !guiaCaja.hidden : false,
        enCampo: esCampo(document.activeElement),
        pantallaCompleta: !!document.fullscreenElement,
        pausaAbierta: !pausa.hidden,
      };
      const accion = decidirEscape(estado);
      if (accion === "abrir-pausa") {
        e.preventDefault();
        abrirPausa();
      } else if (accion === "cerrar-pausa") {
        e.preventDefault();
        cerrarPausa();
      }
    });
  }

  // Mapa del mundo: niveles unidos por una línea, desde los datos de AGENTS.md.
  // Sin JavaScript el HTML ya es una lista de lugares y hitos; con JavaScript se
  // numera cada nivel y se añade el punto sobre la línea.
  function iniciarMapa() {
    const fuente = document.getElementById("datos-mapa");
    const contenedor = document.getElementById("mapa");
    if (!fuente || !contenedor) return;
    let hitos = [];
    try {
      hitos = JSON.parse(fuente.textContent);
    } catch (error) {
      return;
    }
    const niveles = construirMapa(hitos);
    if (!niveles.length) return;
    const items = contenedor.querySelectorAll(".mapa__nivel");
    niveles.forEach((nivel, i) => {
      const item = items[i];
      if (!item) return;
      item.dataset.nivel = nivel.nivel;
      const punto = document.createElement("span");
      punto.className = "mapa__punto";
      punto.setAttribute("aria-hidden", "true");
      punto.textContent = String(nivel.nivel);
      const lugar = item.querySelector(".mapa__lugar");
      if (lugar) lugar.before(punto);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
