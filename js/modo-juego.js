// ============================================
// Modo juego: un nivel de scroll lateral por encima de la web.
//
// El botón "Modo juego" de la cabecera abre una capa a pantalla completa con un
// nivel horizontal propio; Esc o "Salir" la cierran y devuelven al mismo
// punto de la página, con el foco en el botón. La web no se toca por debajo.
// - Los datos salen del DOM: el nombre del titular, las filas del índice
//   (orden, tipo, dato, captura) y los enlaces reales de cada proyecto y de
//   Contacto. No se duplica ningún texto.
// - La lógica pura vive en js/modo-juego-fisica.js (física) y
//   js/modo-juego-nivel.js (construcción, cámara, estaciones), con tests.
//   Este fichero solo lee la página, crea los nodos, pinta y escucha el teclado.
// - Un único requestAnimationFrame con dt real; se para al cerrar y con la
//   pestaña oculta. Solo se mueve con transform.
// - Nada se guarda: al recargar, la web vuelve al modo normal.
//
// Orden de lectura:
//   1. abrir() y cerrar(), al final: qué se prepara y qué se deshace.
//   2. fotograma(): lo que pasa 60 veces por segundo.
//   3. Las funciones crear*(): los nodos de la capa, de fondo a frente.
//   4. Las funciones pintar*(): mueven esos nodos con transform.
// ============================================
(() => {
  "use strict";

  const fisica = window.ModoJuegoFisica;
  const nivelApi = window.ModoJuegoNivel;
  const boton = document.querySelector(".jugar");
  if (!fisica || !nivelApi || !boton) return;

  // ---------- Reglas ----------

  /* Hoy es la cara en pixel art. Para un sprite con animación de caminar basta
     con cambiar estas rutas por los GIF o PNG de cada estado: el código ya
     cambia de imagen al correr, saltar o quedarse quieto */
  const SPRITE = {
    quieto: "assets/images/marco-cara.png?v=2",
    correr: "assets/images/marco-cara.png?v=2",
    aire: "assets/images/marco-cara.png?v=2",
  };
  // Caja de colisión, más estrecha que la imagen: la cara no llena el lienzo de 256 px
  const CAJA = { ancho: 40, alto: 52 };
  const IMAGEN = { lado: 56, x: -8, y: -4 };
  // Lado del sprite reducido en la zona del Pixelizador
  const LADO_SPRITE_PIXEL = 16;
  // Por debajo de esta velocidad horizontal (px/s) el personaje cuenta como quieto
  const VELOCIDAD_PARA_CORRER = 20;

  // Alto del mundo que tiene que caber en pantalla (suelo más un margen por debajo)
  const ALTO_MUNDO = nivelApi.DISEÑO.suelo + 90;
  // El mundo ocupa el 86 % del alto de la ventana, sin pasar de estos límites de escala
  const PANTALLA = { escalaMinima: 0.55, escalaMaxima: 1.15, altoOcupado: 0.86, margenInferior: 40, bajoElSuelo: 60 };

  // Tope de 1/30 s: tras un parón, mejor ir lento un fotograma que atravesar el suelo
  const DT_MAXIMO = 1 / 30;
  // Caer más de esto por debajo del suelo es haber caído por un hueco
  const CAIDA_MORTAL = 300;
  // Segundos que dura cada efecto
  const DURACION = { golpe: 0.5, aterrizaje: 0.12, rotuloDato: 2.4 };
  // Solo un aterrizaje desde esta velocidad de caída (px/s) aplasta el sprite
  const CAIDA_QUE_APLASTA = 500;
  // Soltar el gancho con el salto pulsado da este impulso extra hacia arriba (px/s)
  const IMPULSO_AL_SOLTAR = 250;
  // Al perder contra el jefe se reaparece aquí, desde el principio de su tramo
  const REAPARICION_JEFE = 30;

  // Velocidad (px/s) del cabezal que recorre el bucle de BRLoop
  const VELOCIDAD_CABEZAL = 160;
  // Altura de la regla del bucle sobre el suelo
  const ALTURA_BUCLE = 200;
  // Temblor del peldaño que va a caer: amplitud en px y frecuencia en rad/s
  const TEMBLOR = { amplitud: 2, frecuencia: 60 };
  // Inclinación máxima, en grados, al correr a toda velocidad
  const GIRO_AL_CORRER = 8;
  // Escala del sprite: se aplasta al aterrizar y se estira al subir
  const APLASTADO = { x: 1.18, y: 0.84 };
  const ESTIRADO = { x: 0.92, y: 1.08 };

  // Factor de paralaje de cada capa de fondo: cuanto más cerca, más se mueve
  const PARALAJE = { lejos: 0.2, medio: 0.5, cerca: 0.75 };
  // Ancho que se añade al fondo para que no se acabe en pantallas anchas
  const FONDO_EXTRA = 2400;

  const TECLAS = {
    ArrowLeft: "izq", KeyA: "izq",
    ArrowRight: "der", KeyD: "der",
    ArrowUp: "salto", KeyW: "salto", Space: "salto",
    ArrowDown: "bajar", KeyS: "bajar",
    KeyJ: "gancho", ShiftLeft: "gancho", ShiftRight: "gancho",
  };
  const CAMPOS_DE_TEXTO = ["INPUT", "TEXTAREA", "SELECT"];

  // Plataformas de los escenarios: se pintan todas con la misma regla fina
  const PLATAFORMAS_CON_REGLA = ["laberinto", "flotante", "onda", "bloque", "repisa", "escalon", "cinta", "jefe"];
  const ROTULO_SECCION = {
    subida: "Subida ↑",
    bajada: "Bajada ↓",
    rapido: "Tramo rápido: las cintas empujan →",
    oscuro: "A oscuras: solo ves lo que tienes cerca",
  };
  const NOMBRE_SECCION = { subida: "Subida", bajada: "Bajada", rapido: "Tramo rápido", oscuro: "Tramo a oscuras" };

  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
  const anuncio = document.getElementById("juego-anuncio");

  // ---------- Estado de la partida ----------

  let activo = false;
  let nivel = null;
  let proyectos = [];
  let cuerpo = null;
  let mirando = 1;
  let reloj = 0;
  let estacion = null;
  let escenario = null;
  let seccion = null;
  let llegado = false;
  let jefe = null;
  let objetos = [];
  // Segundos que quedan de cada efecto; 0 es que no está activo
  let aterrizaje = 0;
  let golpe = 0;
  let tiempoDato = 0;

  // Gancho: estado del péndulo (null si no se cuelga) y clic pendiente del ratón
  let gancho = null;
  let ganchoAntes = false;
  let clic = null;
  const pulsadas = { izq: false, der: false, salto: false, bajar: false, gancho: false };

  // Cámara y bucle
  let camara = 0;
  let escala = 1;
  let desplazamientoY = 0;
  let vista = 0;
  let idFotograma = 0;
  let instanteAnterior = 0;

  // La web de debajo, mientras se juega
  let scrollGuardado = 0;
  let inertes = [];
  let spritePixel = "";

  // Nodos de la capa: se crean al abrir y se borran al cerrar
  let capa = null;
  let mundo = null;
  let fondos = [];
  let fondoPixel = null;
  let oscuridad = null;
  let luz = null;
  let jugador = null;
  let imagen = null;
  let mascara = null;
  let cuerda = null;
  let aviso = null;
  let progreso = null;
  let marcador = null;
  let rotuloDato = null;
  let panelContacto = null;
  let resumen = null;
  let metaFinal = null;
  let nodoJefe = null;
  let vidaJefe = null;
  let cabezal = null;
  let moviles = [];
  let caidas = [];
  let nodosObjeto = [];
  let nodosAncla = [];
  let nodosEnemigo = [];
  const carteles = new Map();

  // ---------- Datos, leídos de la propia página ----------

  // Junta espacios y saltos de línea y quita las flechas de los enlaces.
  //   "Rastro\n   ↗"  ->  "Rastro"
  function limpio(texto) {
    const enUnaLinea = texto.replace(/\s+/g, " "); // \s+: cualquier tramo de espacios, tabuladores o saltos
    return enUnaLinea.replaceAll("↗", "").replaceAll("→", "").trim();
  }

  function leerProyectos() {
    return [...document.querySelectorAll(".indice__fila")].map((fila) => {
      const enlace = fila.querySelector(".indice__nombre");
      const id = enlace.getAttribute("href").slice(1); // "#rastro" -> "rastro"
      const ficha = document.getElementById(id);
      const descripcion = ficha && ficha.querySelector(".project__desc, .caso__resumen");
      return {
        id,
        nombre: limpio(enlace.textContent),
        tipo: limpio(fila.querySelector(".indice__tipo").textContent),
        dato: limpio(fila.querySelector(".indice__dato").textContent),
        imagen: fila.dataset.vista,
        contener: fila.dataset.vistaAjuste === "contener",
        desc: descripcion ? limpio(descripcion.textContent) : "",
        destino: destinoDe(ficha, id),
      };
    });
  }

  // Los casos de estudio se leen en la web; el resto abre su enlace principal
  function destinoDe(ficha, id) {
    if (!ficha) return null;
    if (ficha.classList.contains("caso")) return { interno: true, href: `#${id}`, verbo: "leer su caso de estudio en la web" };
    const enlace = ficha.querySelector(".project__link");
    if (!enlace) return null;
    return { interno: false, href: enlace.href, verbo: limpio(enlace.textContent).toLowerCase() };
  }

  function leerContacto() {
    const enlaces = [];
    const correo = document.querySelector('.contact__info a[href^="mailto:"]');
    if (correo) enlaces.push({ href: correo.href, texto: limpio(correo.textContent) });
    for (const red of document.querySelectorAll(".contact__info .social__link")) {
      enlaces.push({ href: red.href, texto: red.getAttribute("title") });
    }
    return enlaces;
  }

  function leerPalabras() {
    const titular = document.getElementById("hero-title");
    return limpio(titular ? titular.textContent : "Marco de Miguel Parga.").split(" ");
  }

  // Líneas de código reales: las del fondo de la web si ya se han cargado
  function leerCodigo() {
    return [...document.querySelectorAll(".codigo-fondo__fila")]
      .map((fila) => fila.textContent.trim())
      .filter((linea) => linea.length > 8);
  }

  // ---------- Ayudantes de nodos ----------

  function el(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto) nodo.textContent = texto;
    return nodo;
  }

  // Coloca un nodo en coordenadas del mundo, solo con transform
  function situar(nodo, x, y) {
    nodo.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  // Crea un nodo, lo coloca en el mundo y lo devuelve
  function añadirAlMundo(etiqueta, clase, texto, x, y) {
    const nodo = el(etiqueta, clase, texto);
    situar(nodo, x, y);
    mundo.append(nodo);
    return nodo;
  }

  // Una regla horizontal del ancho de la plataforma
  function añadirRegla(clase, plataforma) {
    const nodo = añadirAlMundo("div", clase, "", plataforma.x, plataforma.y);
    nodo.style.width = `${plataforma.ancho}px`;
    return nodo;
  }

  // ---------- Construir la capa ----------

  function crearCapa() {
    capa = el("div", "nivel tono-fijo");
    capa.setAttribute("role", "dialog");
    capa.setAttribute("aria-modal", "true");
    capa.setAttribute("aria-label", "Nivel de plataformas: los proyectos de Marco");
    capa.tabIndex = -1;
    capa.append(crearEscena(), crearBarra(), crearHud(), crearPanelContacto());
    document.body.append(capa);
  }

  // De atrás a delante: fondos, fondo de píxeles, mundo y la capa de oscuridad
  function crearEscena() {
    const escena = el("div", "nivel-escena");
    escena.setAttribute("aria-hidden", "true");
    fondos = crearFondos(nivel.ancho);
    for (const fondo of fondos) escena.append(fondo.nodo);
    // Zona del Pixelizador: el fondo se cambia por bloques de píxel grandes
    fondoPixel = el("div", "nivel-fondo-pixel");
    escena.append(fondoPixel);
    crearMundo();
    escena.append(mundo);
    // Tramo oscuro: una capa negra con un agujero de luz que sigue al personaje.
    // El agujero es un degradado radial fijo; solo se mueve con transform
    oscuridad = el("div", "nivel-oscuridad");
    luz = el("div", "nivel-oscuridad__luz");
    oscuridad.append(luz);
    escena.append(oscuridad);
    return escena;
  }

  function crearBarra() {
    const barra = el("div", "nivel-barra");
    progreso = el("p", "nivel-barra__progreso");
    progreso.setAttribute("aria-hidden", "true");
    const salir = el("button", "nivel-barra__salir", "Salir");
    salir.type = "button";
    salir.setAttribute("aria-keyshortcuts", "Escape");
    salir.addEventListener("click", cerrar);
    marcador = el("p", "nivel-barra__marcador");
    marcador.setAttribute("aria-hidden", "true");
    barra.append(progreso, marcador, salir);
    return barra;
  }

  function crearHud() {
    const hud = el("div", "juego-hud");
    hud.setAttribute("aria-hidden", "true");
    hud.innerHTML =
      '<p class="juego-hud__teclas"><kbd>←</kbd><kbd>→</kbd> mover · <kbd>↑</kbd> o <kbd>Espacio</kbd> saltar · <kbd>↓</kbd> bajar · <kbd>J</kbd>, <kbd>Mayús</kbd> o clic gancho · <kbd>E</kbd> abrir · <kbd>Tab</kbd> final · <kbd>Esc</kbd> salir</p>' +
      '<p class="juego-hud__aviso" hidden></p>';
    aviso = hud.querySelector(".juego-hud__aviso");
    return hud;
  }

  // Enlaces reales de Contacto: aparecen al llegar al final
  function crearPanelContacto() {
    panelContacto = el("nav", "nivel-contacto");
    panelContacto.setAttribute("aria-label", "Contacto");
    panelContacto.hidden = true;
    panelContacto.append(el("p", "nivel-contacto__titulo", "Has llegado. Hablamos:"));
    const lista = el("ul", "nivel-contacto__lista");
    for (const contacto of leerContacto()) {
      const elemento = el("li");
      elemento.append(crearEnlaceContacto(contacto));
      lista.append(elemento);
    }
    panelContacto.append(lista);
    resumen = el("p", "nivel-contacto__resumen");
    panelContacto.append(resumen);
    return panelContacto;
  }

  // El correo se abre en el programa de correo; las redes, en otra pestaña
  function crearEnlaceContacto({ href, texto }) {
    const enlace = el("a", "nivel-contacto__enlace", texto);
    enlace.href = href;
    if (!href.startsWith("mailto:")) {
      enlace.target = "_blank";
      enlace.rel = "noopener";
    }
    return enlace;
  }

  /* Tres capas de fondo con la identidad de la web:
     - lejos: una rejilla de glifos como la del retrato ASCII,
     - medio: líneas de código reales de los repositorios,
     - cerca: las líneas de "=" de la navegación.
     Cada una se mueve a una fracción de la cámara. Una capa vacía no se añade */
  function crearFondos(ancho) {
    return [
      { nodo: crearFondoGlifos(ancho), factor: PARALAJE.lejos },
      { nodo: crearFondoCodigo(ancho), factor: PARALAJE.medio },
      { nodo: crearFondoReglas(ancho), factor: PARALAJE.cerca },
    ].filter((fondo) => fondo.nodo.textContent);
  }

  const GLIFOS = " .:-=+*#%"; // de más claro a más denso
  const FILAS_DE_GLIFOS = 34;
  const ANCHO_GLIFO = 9;

  function crearFondoGlifos(ancho) {
    const nodo = el("div", "nivel-fondo nivel-fondo--glifos");
    // Semilla fija: el fondo es siempre el mismo dibujo
    const aleatorio = nivelApi.azar(7);
    const columnas = Math.ceil((ancho * PARALAJE.lejos + FONDO_EXTRA) / ANCHO_GLIFO);
    const filas = [];
    for (let fila = 0; fila < FILAS_DE_GLIFOS; fila++) {
      let linea = "";
      for (let columna = 0; columna < columnas; columna++) linea += glifoEn(fila, columna, aleatorio);
      filas.push(linea);
    }
    nodo.textContent = filas.join("\n");
    return nodo;
  }

  // Dos ondas suaves más un poco de ruido: se lee como un relieve lejano, no como estática
  function glifoEn(fila, columna, aleatorio) {
    const relieve = Math.sin(columna / 23 + fila / 5) + Math.sin(columna / 61 - fila / 9) + aleatorio() * 0.8;
    // relieve va de -2 a 2,8: se lleva al rango de índices de GLIFOS
    const indice = Math.floor((relieve + 1.6) * 1.9);
    return GLIFOS[Math.max(0, Math.min(GLIFOS.length - 1, indice))];
  }

  const FILAS_DE_CODIGO = 9;
  const ANCHO_CARACTER_CODIGO = 8;

  function crearFondoCodigo(ancho) {
    const nodo = el("div", "nivel-fondo nivel-fondo--codigo");
    const codigo = leerCodigo();
    if (!codigo.length) return nodo;
    const aleatorio = nivelApi.azar(3);
    const lineas = [];
    for (let fila = 0; fila < FILAS_DE_CODIGO; fila++) {
      let linea = "";
      while (linea.length * ANCHO_CARACTER_CODIGO < ancho * PARALAJE.medio + FONDO_EXTRA) {
        linea += codigo[Math.floor(aleatorio() * codigo.length)] + "      ";
      }
      lineas.push(linea);
    }
    nodo.textContent = lineas.join("\n\n\n");
    return nodo;
  }

  const ANCHO_CARACTER_REGLA = 10;

  // Una línea de "=" arriba y otra de "-" seis líneas más abajo
  function crearFondoReglas(ancho) {
    const nodo = el("div", "nivel-fondo nivel-fondo--reglas");
    const largo = Math.ceil((ancho * PARALAJE.cerca + FONDO_EXTRA) / ANCHO_CARACTER_REGLA);
    nodo.textContent = ["=".repeat(largo), "", "", "", "", "", "-".repeat(largo)].join("\n");
    return nodo;
  }

  // El orden importa: lo que se añade después se pinta encima
  function crearMundo() {
    mundo = el("div", "nivel-mundo");
    crearSuelo();
    crearPlataformas();
    crearRotulos();
    crearColeccionables();
    añadirAlMundo("p", "nivel-pista", "Sube por el nombre. Los proyectos van después, en el orden del índice.", 40, nivel.suelo - 330);
    crearEstaciones();
    crearMeta();
    crearAnclas();
    crearJefe();
    crearEnemigos();
    cuerda = el("div", "nivel-cuerda");
    cuerda.hidden = true;
    mundo.append(cuerda);
    crearJugador();
  }

  // Una regla por tramo de suelo; donde hay un hueco, no hay regla
  function crearSuelo() {
    for (const plataforma of nivel.plataformas) {
      if (plataforma.tipo === "suelo") añadirRegla("nivel-suelo", plataforma);
    }
  }

  function crearPlataformas() {
    const palabras = nivel.plataformas.filter((plataforma) => plataforma.tipo === "intro");
    const ultimaPalabra = palabras[palabras.length - 1];
    for (const plataforma of nivel.plataformas) {
      const nodo = crearNodoPlataforma(plataforma, plataforma === ultimaPalabra);
      if (!nodo) continue;
      if (plataforma.movil) moviles.push({ plataforma, nodo });
      if (plataforma.cae) {
        // Peldaño que cae: lleva una regla discontinua para que se distinga antes de pisarlo
        nodo.classList.add("nivel-peldaño--cae");
        caidas.push({ plataforma, nodo });
      }
    }
  }

  // null para las plataformas que no se pintan aquí (suelo y carteles)
  function crearNodoPlataforma(plataforma, esUltimaPalabra) {
    if (plataforma.tipo === "intro") {
      // La última palabra lleva el remate en cursiva y cobalto, como el titular de la web
      const clase = esUltimaPalabra ? "nivel-palabra nivel-palabra--remate" : "nivel-palabra";
      const palabra = añadirAlMundo("p", clase, plataforma.texto, plataforma.x, plataforma.y);
      palabra.style.width = `${plataforma.ancho}px`;
      return palabra;
    }
    if (plataforma.tipo === "peldaño") return añadirRegla("nivel-peldaño", plataforma);
    if (PLATAFORMAS_CON_REGLA.includes(plataforma.tipo)) {
      const salida = plataforma.salida ? " nivel-plat--salida" : "";
      return añadirRegla(`nivel-plat nivel-plat--${plataforma.tipo}${salida}`, plataforma);
    }
    return null;
  }

  // Rótulos de los escenarios. Solo dicen lo que el proyecto es de verdad
  function crearRotulos() {
    // Encima de la fila más alta del laberinto
    const alturaLaberinto = 4 * 105 + 120;
    for (const laberinto of nivel.laberintos) {
      añadirAlMundo("p", "nivel-rotulo", `Laberinto generado en esta partida · semilla ${laberinto.semilla}`, laberinto.inicio, nivel.suelo - alturaLaberinto);
    }
    for (const bucle of nivel.bucles) crearBucle(bucle);
    for (const tramo of nivel.secciones) {
      añadirAlMundo("p", "nivel-rotulo nivel-rotulo--seccion", ROTULO_SECCION[tramo.tipo], tramo.inicio + 40, nivel.suelo - 480);
    }
    crearRotulosDeEscenario("pared", "Pared de Hooking to Top: salta, lanza el gancho (J o Mayús) y balancéate");
    crearRotulosDeEscenario("pixel", "Zona Pixelizador: todo lo que entra sale en píxeles");
    añadirAlMundo("p", "nivel-rotulo nivel-rotulo--jefe", "Bug final: alterna gancho, salto y gancho", nivel.jefe.inicio + 70, nivel.suelo - 580);
  }

  function crearRotulosDeEscenario(tipo, texto) {
    for (const estacionDelNivel of nivel.estaciones) {
      if (estacionDelNivel.escenario !== tipo) continue;
      añadirAlMundo("p", "nivel-rotulo", texto, estacionDelNivel.inicio + 40, nivel.suelo - 230);
    }
  }

  // Las marcas loop_start y loop_end de BRLoop, la regla entre ellas y el cabezal
  function crearBucle(bucle) {
    const inicio = bucle.inicio - 20;
    añadirAlMundo("p", "nivel-rotulo nivel-rotulo--bucle", "loop_start", inicio, nivel.suelo - 230);
    añadirAlMundo("p", "nivel-rotulo nivel-rotulo--bucle", "loop_end", inicio + bucle.largo, nivel.suelo - 230);
    const regla = añadirAlMundo("div", "nivel-bucle", "", inicio, nivel.suelo - ALTURA_BUCLE);
    regla.style.width = `${bucle.largo * bucle.vueltas}px`;
    // El cabezal recorre el bucle y, al llegar a loop_end, vuelve a loop_start
    const nodo = añadirAlMundo("div", "nivel-bucle__cabezal", "", inicio, nivel.suelo - ALTURA_BUCLE);
    cabezal = { nodo, inicio, largo: bucle.largo };
  }

  // Un corchete de código que guarda un dato real, y el rótulo que lo muestra al cogerlo
  function crearColeccionables() {
    objetos = nivelApi.colocarColeccionables(nivel, nivelApi.DATOS);
    nodosObjeto = objetos.map((objeto) => añadirAlMundo("div", "nivel-objeto", "{ }", objeto.x, objeto.y));
    rotuloDato = el("p", "nivel-dato");
    rotuloDato.hidden = true;
    mundo.append(rotuloDato);
  }

  function crearEstaciones() {
    nivel.estaciones.forEach((estacionDelNivel, i) => {
      const cartel = nivel.plataformas.find((plataforma) => plataforma.tipo === "proyecto" && plataforma.id === estacionDelNivel.id);
      const marco = crearEstacion(proyectos[i], i, cartel);
      carteles.set(estacionDelNivel.id, marco);
    });
  }

  // Captura como cartel, número, nombre y ficha corta. Devuelve el marco del cartel
  function crearEstacion(proyecto, indice, cartel) {
    const nodo = añadirAlMundo("section", "nivel-estacion", "", cartel.x, 0);
    const numero = `${dosCifras(indice + 1)} / ${dosCifras(proyectos.length)}`;
    const marco = el("figure", "nivel-cartel");
    marco.style.width = `${cartel.ancho}px`;
    marco.style.height = `${cartel.alto}px`;
    marco.style.transform = `translate3d(0, ${cartel.y}px, 0)`;
    marco.append(crearCaptura(proyecto, cartel));
    nodo.append(
      el("p", "nivel-estacion__numero", numero),
      el("h3", "nivel-estacion__nombre", proyecto.nombre),
      el("p", "nivel-estacion__ficha", `${proyecto.tipo} · ${proyecto.dato}`),
      el("p", "nivel-estacion__desc", proyecto.desc),
      marco,
    );
    return marco;
  }

  function dosCifras(numero) {
    return String(numero).padStart(2, "0");
  }

  function crearCaptura(proyecto, cartel) {
    const clase = proyecto.contener ? "nivel-cartel__img nivel-cartel__img--contener" : "nivel-cartel__img";
    const captura = el("img", clase);
    captura.src = proyecto.imagen;
    captura.alt = "";
    captura.width = cartel.ancho;
    captura.height = cartel.alto;
    captura.loading = "lazy";
    captura.decoding = "async";
    return captura;
  }

  // Contacto: la meta. Oculta hasta vencer al jefe
  function crearMeta() {
    metaFinal = añadirAlMundo("section", "nivel-meta", "", nivel.meta.x, 0);
    metaFinal.hidden = true;
    metaFinal.append(
      el("p", "nivel-estacion__numero", "Fin del nivel"),
      el("h3", "nivel-meta__titulo", "Contacto"),
      el("div", "nivel-meta__poste"),
    );
  }

  // Puntos de enganche: un círculo de 24 px centrado en el ancla, se puede pulsar con el ratón
  function crearAnclas() {
    nodosAncla = nivel.anclas.map((ancla) => añadirAlMundo("div", "nivel-ancla", "o", ancla.x - 12, ancla.y - 12));
  }

  // Jefe ASCII: el estado y las colisiones quedan en la lógica del nivel
  function crearJefe() {
    nodoJefe = añadirAlMundo("pre", "nivel-jefe", "╔═ BUG ═╗\n║  x_x  ║\n╚═══╦═══╝", nivel.jefe.x, nivel.jefe.y);
    vidaJefe = añadirAlMundo("p", "nivel-jefe__vida", "Escudo: gancho", nivel.jefe.x, nivel.jefe.y - 36);
  }

  // Enemigos: valores que rompen programas, escritos en mono. Se colocan al pintar
  function crearEnemigos() {
    nodosEnemigo = nivel.enemigos.map((enemigo) => {
      const nodo = el("p", "nivel-enemigo", enemigo.texto);
      nodo.style.width = `${enemigo.ancho}px`;
      mundo.append(nodo);
      return nodo;
    });
  }

  function crearJugador() {
    jugador = el("div", "juego-jugador");
    imagen = el("img", "juego-jugador__sprite");
    imagen.alt = "";
    imagen.width = IMAGEN.lado;
    imagen.height = IMAGEN.lado;
    imagen.src = SPRITE.quieto;
    imagen.dataset.estado = "quieto";
    // La máscara de Your Mask: caracteres sobre la cara, solo en su estación
    mascara = el("pre", "juego-jugador__mascara", "/‾‾‾‾‾\\\n| ◉ ◉ |\n \\___/");
    mascara.hidden = true;
    jugador.append(imagen, mascara);
    mundo.append(jugador);
  }

  /* Versión pixelada de la cara para la zona del Pixelizador: se reduce a
     16 x 16 en un canvas y se muestra con image-rendering: pixelated */
  function prepararSpritePixel() {
    const original = new Image();
    original.onload = () => {
      const lienzo = document.createElement("canvas");
      lienzo.width = lienzo.height = LADO_SPRITE_PIXEL;
      const contexto = lienzo.getContext("2d");
      if (!contexto) return;
      contexto.drawImage(original, 0, 0, LADO_SPRITE_PIXEL, LADO_SPRITE_PIXEL);
      spritePixel = lienzo.toDataURL();
    };
    original.src = SPRITE.quieto;
  }

  // ---------- Medidas de pantalla ----------

  // El mundo se escala para que el nivel entero quepa en alto, y el suelo quede abajo
  function medir() {
    const alto = window.innerHeight;
    const escalaQueCabe = (alto * PANTALLA.altoOcupado) / ALTO_MUNDO;
    escala = Math.min(PANTALLA.escalaMaxima, Math.max(PANTALLA.escalaMinima, escalaQueCabe));
    desplazamientoY = alto - PANTALLA.margenInferior - (nivel.suelo + PANTALLA.bajoElSuelo) * escala;
    vista = window.innerWidth / escala;
  }

  // ---------- Bucle ----------

  function fotograma(ahora) {
    idFotograma = 0;
    if (!activo || document.hidden) return;
    const dt = Math.min((ahora - instanteAnterior) / 1000, DT_MAXIMO); // segundos desde el fotograma anterior
    instanteAnterior = ahora;
    reloj += dt;

    const entrada = leerEntrada();
    const antes = moverMundo(entrada, dt);
    comprobarPeligros();
    golpe = Math.max(0, golpe - dt);
    // Después de comprobarPeligros a propósito: reaparecer tras caer también cuenta como aterrizar
    const acabaDeAterrizar = cuerpo.enSuelo && !antes.enSuelo;
    if (acabaDeAterrizar && antes.vy > CAIDA_QUE_APLASTA) aterrizaje = DURACION.aterrizaje;
    aterrizaje = Math.max(0, aterrizaje - dt);
    if (entrada.eje !== 0) mirando = entrada.eje;
    moverCamara(dt);

    recogerObjetos(dt);
    comprobarJefe();
    actualizarEstacion(nivelApi.estacionEn(nivel, cuerpo));
    actualizarEscenario(estacion ? estacion.escenario : null);
    actualizarSeccion(nivelApi.seccionEn(nivel, cuerpo));
    if (!llegado && jefe.vencido && nivelApi.haLlegado(nivel, cuerpo)) llegar();
    pintar();
    idFotograma = requestAnimationFrame(fotograma);
  }

  function leerEntrada() {
    const derecha = pulsadas.der ? 1 : 0;
    const izquierda = pulsadas.izq ? 1 : 0;
    return { eje: derecha - izquierda, salto: pulsadas.salto, bajar: pulsadas.bajar };
  }

  // Plataformas, personaje y plataformas que caen, en ese orden.
  // Devuelve el cuerpo antes de moverse, para detectar el aterrizaje
  function moverMundo(entrada, dt) {
    cuerpo = nivelApi.moverPlataformas(nivel, reloj, cuerpo);
    const antes = cuerpo;
    cuerpo = nivelApi.limitarAlNivel(moverCuerpo(entrada, dt), nivel);
    nivelApi.pasoCaidas(nivel.plataformas, cuerpo, dt);
    return antes;
  }

  // Caer por un hueco o tocar un enemigo devuelve al último punto de control.
  // Los datos recogidos se conservan
  function comprobarPeligros() {
    if (cuerpo.y > nivel.suelo + CAIDA_MORTAL) {
      perder("Has caído");
    } else if (nivel.enemigos.some((enemigo) => nivelApi.tocaEnemigo(cuerpo, enemigo, reloj))) {
      perder("Te ha tocado un bug");
    }
  }

  function moverCamara(dt) {
    camara = nivelApi.camaraLateral({
      camara,
      jugadorX: cuerpo.x + cuerpo.ancho / 2,
      direccion: mirando,
      vista,
      nivel,
      dt,
      suave: !reducido.matches,
    });
  }

  function arrancar() {
    if (idFotograma || !activo || document.hidden) return;
    instanteAnterior = performance.now();
    idFotograma = requestAnimationFrame(fotograma);
  }

  function parar() {
    if (idFotograma) cancelAnimationFrame(idFotograma);
    idFotograma = 0;
  }

  // ---------- Gancho ----------

  /* Pulsar J o Mayús (o hacer clic sobre un punto de enganche) lanza el gancho;
     mientras se mantiene, se cuelga; al soltar, se sale con la velocidad que
     se llevaba. Arriba y abajo recogen y sueltan cuerda */
  function moverCuerpo(entrada, dt) {
    const ganchoPulsado = pulsadas.gancho && !ganchoAntes;
    ganchoAntes = pulsadas.gancho;
    if (!gancho && (ganchoPulsado || clic)) lanzarGancho();
    else if (gancho && debeSoltarGancho()) soltar();

    if (!gancho) return fisica.paso(cuerpo, entrada, nivel.plataformas, dt);
    const entradaColgado = { eje: entrada.eje, subir: pulsadas.salto && !gancho.conRaton, bajar: pulsadas.bajar };
    const resultado = fisica.pasoColgado(cuerpo, gancho, entradaColgado, nivel.plataformas, dt);
    gancho = resultado.gancho;
    return resultado.cuerpo;
  }

  function lanzarGancho() {
    const ancla = fisica.buscarAncla(cuerpo, nivel.anclas, mirando, clic);
    if (ancla) {
      gancho = fisica.engancharse(cuerpo, ancla);
      // Con el ratón no hay tecla que mantener: se cuelga hasta volver a hacer clic o saltar
      gancho.conRaton = Boolean(clic);
    }
    clic = null;
  }

  function debeSoltarGancho() {
    if (clic) return true;
    if (gancho.conRaton) return pulsadas.salto;
    return !pulsadas.gancho;
  }

  function soltar() {
    gancho = null;
    clic = null;
    cuerpo = fisica.soltarGancho(cuerpo);
    // Soltar con el salto pulsado da un pequeño impulso extra hacia arriba
    if (pulsadas.salto) cuerpo = { ...cuerpo, vy: Math.min(cuerpo.vy, 0) - IMPULSO_AL_SOLTAR, saltoAntes: true };
  }

  // Clic con el ratón: se traduce a coordenadas del mundo y engancha en el punto más cercano
  function alClic(evento) {
    if (evento.button !== 0 || evento.target.closest("button, a, nav")) return;
    clic = { x: evento.clientX / escala + camara, y: (evento.clientY - desplazamientoY) / escala };
  }

  // ---------- Perder y jefe ----------

  function perder(motivo) {
    const enTramoDelJefe = cuerpo.x >= nivel.jefe.inicio && cuerpo.x < nivel.jefe.fin;
    if (enTramoDelJefe && !jefe.vencido) {
      jefe = nivelApi.reiniciarJefe();
      actualizarJefe();
      aparecer(nivel.jefe.inicio + REAPARICION_JEFE);
      anuncio.textContent = `${motivo}. El bug restablece su escudo; conservas los datos recogidos.`;
    } else {
      aparecer(nivelApi.puntoDeControl(nivel, cuerpo.x));
      anuncio.textContent = `${motivo}. Vuelves al último punto de control; conservas los datos recogidos.`;
    }
    golpe = DURACION.golpe;
  }

  function actualizarJefe() {
    if (!vidaJefe || !nodoJefe) return;
    if (jefe.vencido) {
      vidaJefe.textContent = "Bug resuelto: Contacto abierto";
      nodoJefe.hidden = true;
      metaFinal.hidden = false;
      return;
    }
    vidaJefe.textContent = `Escudo: ${jefe.siguiente}. Restan ${jefe.vida}`;
  }

  function comprobarJefe() {
    if (jefe.vencido || !tocaAlJefe()) return;
    const ataque = ataqueActual();
    if (!ataque) return;
    const vidaAntes = jefe.vida;
    jefe = nivelApi.golpearJefe(jefe, ataque);
    // golpearJefe devuelve el mismo jefe si el ataque no es el que toca
    if (jefe.vida === vidaAntes) return;
    actualizarJefe();
    if (jefe.vencido) anuncio.textContent = "Bug final resuelto. Contacto queda abierto.";
    else anuncio.textContent = `Golpe al bug. Ahora usa ${jefe.siguiente}.`;
  }

  function tocaAlJefe() {
    const caja = nivel.jefe;
    if (cuerpo.x < caja.inicio || cuerpo.x > caja.fin) return false;
    const solapaEnX = cuerpo.x + cuerpo.ancho > caja.x && cuerpo.x < caja.x + caja.ancho;
    const solapaEnY = cuerpo.y + cuerpo.alto > caja.y && cuerpo.y < caja.y + caja.alto;
    return solapaEnX && solapaEnY;
  }

  // Colgado del gancho es un ataque de gancho; subiendo con el salto pulsado, de salto
  function ataqueActual() {
    if (gancho) return "gancho";
    if (pulsadas.salto && cuerpo.vy < 0) return "salto";
    return null;
  }

  // ---------- Coleccionables, estaciones y llegada ----------

  function recogerObjetos(dt) {
    const resultado = nivelApi.recoger(objetos, cuerpo);
    objetos = resultado.objetos;
    for (const objeto of resultado.nuevos) mostrarDato(objeto);
    if (tiempoDato > 0) {
      tiempoDato -= dt;
      if (tiempoDato <= 0) rotuloDato.hidden = true;
    }
  }

  function mostrarDato(objeto) {
    nodosObjeto[objetos.indexOf(objeto)].classList.add("is-cogido");
    rotuloDato.textContent = objeto.dato.texto;
    rotuloDato.hidden = false;
    situar(rotuloDato, objeto.x - 40, objeto.y - 46);
    tiempoDato = DURACION.rotuloDato;
    const cuenta = nivelApi.contador(objetos);
    marcador.textContent = `Datos ${cuenta}`;
    anuncio.textContent = `Dato recogido: ${objeto.dato.texto}. Llevas ${cuenta.replace(" / ", " de ")}.`;
  }

  function actualizarSeccion(nueva) {
    if (nueva === seccion) return;
    seccion = nueva;
    // Con movimiento reducido el tramo oscuro se queda claro
    capa.classList.toggle("nivel--oscuro", seccion === "oscuro" && !reducido.matches);
    if (seccion && !estacion) progreso.textContent = NOMBRE_SECCION[seccion];
  }

  function actualizarEscenario(nuevo) {
    if (nuevo === escenario) return;
    escenario = nuevo;
    capa.classList.toggle("nivel--pixel", escenario === "pixel");
    mascara.hidden = escenario !== "mascara";
    imagen.classList.toggle("is-pixel", escenario === "pixel" && Boolean(spritePixel));
    // Vaciar el estado obliga a pintarSprite() a elegir otra vez la imagen
    imagen.dataset.estado = "";
  }

  function proyectoDe(estacionDelNivel) {
    if (!estacionDelNivel) return null;
    return proyectos.find((proyecto) => proyecto.id === estacionDelNivel.id);
  }

  function actualizarEstacion(nueva) {
    if (nueva === estacion) return;
    if (estacion) carteles.get(estacion.id).classList.remove("is-activo");
    estacion = nueva;
    const proyecto = proyectoDe(estacion);
    if (!proyecto) {
      aviso.hidden = true;
      progreso.textContent = llegado ? "Contacto" : "";
      return;
    }
    carteles.get(proyecto.id).classList.add("is-activo");
    const posicion = proyectos.indexOf(proyecto) + 1;
    progreso.textContent = `${proyecto.nombre} · ${posicion} de ${proyectos.length}`;
    aviso.textContent = proyecto.destino ? `${proyecto.nombre}: pulsa E para ${proyecto.destino.verbo}` : proyecto.nombre;
    aviso.hidden = false;
  }

  function llegar() {
    llegado = true;
    const cogidos = objetos.filter((objeto) => objeto.cogido);
    if (cogidos.length) {
      const textos = cogidos.map((objeto) => objeto.dato.texto).join(" · ");
      resumen.textContent = `Datos recogidos (${nivelApi.contador(objetos)}): ${textos}`;
    } else {
      resumen.textContent = `No has recogido ningún dato (0 / ${objetos.length}).`;
    }
    panelContacto.hidden = false;
    progreso.textContent = "Contacto";
    anuncio.textContent = "Has llegado al final del nivel. Los enlaces de contacto están disponibles; pulsa Tab para llegar a ellos.";
  }

  // ---------- Pintar ----------

  function pintar() {
    pintarCamara();
    pintarSprite();
    for (const { plataforma, nodo } of moviles) situar(nodo, plataforma.x, plataforma.y);
    pintarCaidas();
    pintarEnemigos();
    jugador.classList.toggle("is-golpe", golpe > 0);
    if (seccion === "oscuro") pintarLuz();
    pintarGancho();
    if (cabezal) {
      const avance = (reloj * VELOCIDAD_CABEZAL) % cabezal.largo;
      situar(cabezal.nodo, cabezal.inicio + avance, nivel.suelo - ALTURA_BUCLE);
    }
    situar(jugador, cuerpo.x + IMAGEN.x, cuerpo.y + IMAGEN.y);
    pintarGesto();
  }

  // El mundo entero se desplaza y escala; cada fondo, a su fracción de la cámara
  function pintarCamara() {
    mundo.style.transform = `translate3d(${-camara * escala}px, ${desplazamientoY}px, 0) scale(${escala})`;
    for (const fondo of fondos) {
      fondo.nodo.style.transform = `translate3d(${-camara * escala * fondo.factor}px, 0, 0)`;
    }
  }

  // Solo cambia el src cuando cambia el estado, para no recargar la imagen cada fotograma
  function pintarSprite() {
    const estado = estadoDelSprite();
    if (imagen.dataset.estado === estado) return;
    imagen.dataset.estado = estado;
    imagen.src = escenario === "pixel" && spritePixel ? spritePixel : SPRITE[estado];
  }

  function estadoDelSprite() {
    if (!cuerpo.enSuelo) return "aire";
    if (Math.abs(cuerpo.vx) > VELOCIDAD_PARA_CORRER) return "correr";
    return "quieto";
  }

  function pintarCaidas() {
    for (const { plataforma, nodo } of caidas) {
      // Al temblar, un desplazamiento de 2 px; con movimiento reducido, solo el cambio de color
      const tiembla = plataforma.cae.estado === "temblando" && !reducido.matches;
      const temblor = tiembla ? Math.sin(reloj * TEMBLOR.frecuencia) * TEMBLOR.amplitud : 0;
      situar(nodo, plataforma.x + temblor, plataforma.y);
      nodo.dataset.estado = plataforma.cae.estado;
    }
  }

  function pintarEnemigos() {
    nivel.enemigos.forEach((enemigo, i) => {
      const posicion = nivelApi.posicionEnemigo(enemigo, reloj);
      situar(nodosEnemigo[i], posicion.x, posicion.y);
    });
  }

  // La luz va en coordenadas de pantalla: la capa de oscuridad no se mueve con el mundo
  function pintarLuz() {
    const luzX = (cuerpo.x + cuerpo.ancho / 2 - camara) * escala;
    const luzY = (cuerpo.y + cuerpo.alto / 2) * escala + desplazamientoY;
    luz.style.transform = `translate3d(${luzX}px, ${luzY}px, 0)`;
  }

  // La cuerda es una línea de 2 px girada desde el ancla hasta el centro del personaje
  function pintarGancho() {
    const alAlcance = fisica.buscarAncla(cuerpo, nivel.anclas, mirando);
    nodosAncla.forEach((nodo, i) => nodo.classList.toggle("is-alcance", !gancho && nivel.anclas[i] === alAlcance));
    if (!gancho) {
      cuerda.hidden = true;
      return;
    }
    const desdeAnclaX = cuerpo.x + cuerpo.ancho / 2 - gancho.ancla.x;
    const desdeAnclaY = cuerpo.y + cuerpo.alto / 2 - gancho.ancla.y;
    cuerda.hidden = false;
    cuerda.style.width = `${Math.hypot(desdeAnclaX, desdeAnclaY)}px`;
    const giro = Math.atan2(desdeAnclaY, desdeAnclaX);
    cuerda.style.transform = `translate3d(${gancho.ancla.x}px, ${gancho.ancla.y}px, 0) rotate(${giro}rad)`;
  }

  // Un poco de vida sin sprite de cuerpo: se inclina al correr y se aplasta al caer
  function pintarGesto() {
    let escalaX = 1;
    let escalaY = 1;
    let giro = 0;
    if (!reducido.matches) {
      giro = (cuerpo.vx / fisica.CONFIG.velocidad) * GIRO_AL_CORRER;
      if (aterrizaje > 0) {
        escalaX = APLASTADO.x;
        escalaY = APLASTADO.y;
      } else if (!cuerpo.enSuelo && cuerpo.vy < 0) {
        escalaX = ESTIRADO.x;
        escalaY = ESTIRADO.y;
      }
    }
    // Multiplicar por mirando voltea el sprite al ir a la izquierda
    imagen.style.transform = `rotate(${giro}deg) scale(${escalaX * mirando}, ${escalaY})`;
  }

  // ---------- Abrir el proyecto de la estación ----------

  function abrirEstacion() {
    const proyecto = proyectoDe(estacion);
    if (!proyecto || !proyecto.destino) return;
    if (!proyecto.destino.interno) {
      window.open(proyecto.destino.href, "_blank", "noopener");
      return;
    }
    // Caso de estudio: se cierra el nivel y la web va hasta él
    cerrar();
    const objetivo = document.querySelector(proyecto.destino.href);
    if (!objetivo) return;
    objetivo.scrollIntoView({ behavior: "instant", block: "start" });
    const titulo = objetivo.querySelector("h3");
    if (titulo) {
      titulo.tabIndex = -1;
      titulo.focus({ preventScroll: true });
    }
  }

  // ---------- Teclado ----------

  function enCampo(evento) {
    const destino = evento.target;
    return destino instanceof HTMLElement && (destino.isContentEditable || CAMPOS_DE_TEXTO.includes(destino.tagName));
  }

  function alPulsar(evento) {
    if (!activo) return;
    if (evento.key === "Escape") {
      evento.preventDefault();
      cerrar();
      return;
    }
    if (evento.altKey || evento.ctrlKey || evento.metaKey || enCampo(evento)) return;
    if (evento.code === "KeyE") {
      evento.preventDefault();
      if (!evento.repeat) abrirEstacion();
      return;
    }
    if (evento.code === "Tab" && !evento.repeat) {
      evento.preventDefault();
      saltarAlFinal();
      return;
    }
    const accion = TECLAS[evento.code];
    if (!accion) return;
    // Sin esto las flechas y el espacio harían scroll, y el espacio pulsaría el botón enfocado
    evento.preventDefault();
    pulsadas[accion] = true;
  }

  // Tab lleva a Contacto sin jugar: el nivel no puede ser un muro para quien usa el teclado
  function saltarAlFinal() {
    if (!jefe.vencido) {
      jefe = { vida: 0, siguiente: null, vencido: true };
      actualizarJefe();
    }
    aparecer(nivel.meta.x + 40);
    anuncio.textContent = "Has saltado al final. Los enlaces de contacto están disponibles.";
  }

  function alSoltar(evento) {
    if (!activo) return;
    const accion = TECLAS[evento.code];
    if (!accion) return;
    if (!enCampo(evento)) evento.preventDefault();
    pulsadas[accion] = false;
  }

  // Si la ventana pierde el foco, ninguna tecla debe quedarse pulsada
  function soltarTodo() {
    for (const accion of Object.keys(pulsadas)) pulsadas[accion] = false;
  }

  function alCambiarVisibilidad() {
    if (document.hidden) {
      parar();
      soltarTodo();
    } else {
      arrancar();
    }
  }

  // La rueda sobre la capa no debe mover la web de debajo
  function bloquearRueda(evento) {
    evento.preventDefault();
  }

  function alRedimensionar() {
    medir();
  }

  // ---------- Abrir y cerrar ----------

  // Coloca al personaje de pie sobre el suelo en x
  function aparecer(x = 70) {
    gancho = null;
    cuerpo = fisica.crearCuerpo({ x, y: nivel.suelo - CAJA.alto, ...CAJA });
    cuerpo.enSuelo = true;
    cuerpo.apoyo = nivel.plataformas.find((plataforma) => {
      const cubreAlPersonaje = plataforma.x <= x && plataforma.x + plataforma.ancho >= x + CAJA.ancho;
      return plataforma.tipo === "suelo" && cubreAlPersonaje;
    });
  }

  function abrir() {
    empezarPartida();
    scrollGuardado = window.scrollY;

    crearCapa();
    medir();
    aparecer();
    pintar();

    bloquearWeb();
    capa.focus();
    escuchar();
    anuncio.textContent =
      `Modo juego abierto: un nivel con ${proyectos.length} proyectos, uno detrás de otro. Flechas o A y D para moverte, espacio o flecha arriba para saltar, J o Mayúsculas para lanzar el gancho a un punto de enganche y mantenerla para colgarte, E para abrir el proyecto en el que estás y Escape para salir.`;
    marcador.textContent = `Datos ${nivelApi.contador(objetos)}`;
    actualizarJefe();
    arrancar();
  }

  function empezarPartida() {
    proyectos = leerProyectos();
    // Semilla nueva en cada partida: el laberinto de RANDOMAZER nunca se repite
    const semilla = Math.floor(Math.random() * 1e9) + 1;
    nivel = nivelApi.construirNivel(proyectos, leerPalabras(), { semilla });
    reloj = 0;
    jefe = nivelApi.crearJefe();
    escenario = null;
    moviles = [];
    caidas = [];
    cabezal = null;
    if (!spritePixel) prepararSpritePixel();
    activo = true;
    llegado = false;
    estacion = null;
    camara = 0;
    mirando = 1;
  }

  // La web de debajo queda fuera del foco y de los lectores de pantalla
  function bloquearWeb() {
    inertes = [...document.body.children].filter((nodo) => nodo !== capa && nodo !== anuncio && !nodo.inert);
    for (const nodo of inertes) nodo.inert = true;
    document.documentElement.classList.add("modo-juego");
    boton.setAttribute("aria-pressed", "true");
  }

  function escuchar() {
    window.addEventListener("keydown", alPulsar);
    window.addEventListener("keyup", alSoltar);
    window.addEventListener("blur", soltarTodo);
    window.addEventListener("resize", alRedimensionar);
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    // passive: false, o el navegador ignora el preventDefault de la rueda
    capa.addEventListener("wheel", bloquearRueda, { passive: false });
    capa.addEventListener("pointerdown", alClic);
  }

  // Deshace todo lo que hizo abrir(): sin nodos, sin clases y sin escuchas sueltas
  function cerrar() {
    if (!activo) return;
    activo = false;
    parar();
    soltarTodo();
    dejarDeEscuchar();
    capa.remove();
    olvidarPartida();
    desbloquearWeb();
    anuncio.textContent = "Modo juego cerrado.";
  }

  // Las escuchas de la capa se van con ella al borrarla
  function dejarDeEscuchar() {
    window.removeEventListener("keydown", alPulsar);
    window.removeEventListener("keyup", alSoltar);
    window.removeEventListener("blur", soltarTodo);
    window.removeEventListener("resize", alRedimensionar);
    document.removeEventListener("visibilitychange", alCambiarVisibilidad);
  }

  // Suelta las referencias a los nodos y al nivel para que se puedan liberar
  function olvidarPartida() {
    gancho = clic = null;
    nivel = cuerpo = estacion = escenario = seccion = jefe = null;
    capa = mundo = jugador = imagen = mascara = cuerda = null;
    aviso = progreso = marcador = rotuloDato = panelContacto = resumen = metaFinal = null;
    fondoPixel = oscuridad = luz = nodoJefe = vidaJefe = cabezal = null;
    fondos = [];
    objetos = [];
    nodosObjeto = [];
    nodosAncla = [];
    nodosEnemigo = [];
    moviles = [];
    caidas = [];
    carteles.clear();
  }

  function desbloquearWeb() {
    for (const nodo of inertes) nodo.inert = false;
    inertes = [];
    document.documentElement.classList.remove("modo-juego");
    window.scrollTo({ top: scrollGuardado, behavior: "instant" });
    boton.setAttribute("aria-pressed", "false");
    boton.focus({ preventScroll: true });
  }

  boton.addEventListener("click", () => {
    if (activo) cerrar();
    else abrir();
  });

  // Solo para las pruebas automáticas (?depurar-juego): colocar al personaje y leer el estado
  if (new URLSearchParams(location.search).has("depurar-juego")) {
    window.__juego = {
      ir(x, y) {
        cuerpo = { ...fisica.crearCuerpo({ x, y, ...CAJA }) };
      },
      estado: () => ({ cuerpo, escenario, estacion: estacion && estacion.id, nivel, reloj }),
    };
  }

  // El botón empieza oculto en el HTML: sin JavaScript no hay un control que no hace nada
  boton.hidden = false;
})();
