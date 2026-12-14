(() => {
  "use strict";

  const fisica = window.ModoJuegoFisica;
  const nivelApi = window.ModoJuegoNivel;
  const boton = document.querySelector(".jugar");
  if (!fisica || !nivelApi || !boton) return;

  const SPRITE = {
    quieto: "assets/images/marco-cara.png?v=3",
    correr: "assets/images/marco-cara.png?v=3",
    aire: "assets/images/marco-cara.png?v=3",
  };
  // Collision box narrower than the image: the face does not fill the 256 px canvas
  const CAJA = { ancho: 40, alto: 52 };
  const IMAGEN = { lado: 56, x: -8, y: -4 };
  const LADO_SPRITE_PIXEL = 16;
  const VELOCIDAD_PARA_CORRER = 20;

  const ALTO_MUNDO = nivelApi.DISEÑO.suelo + 90;
  const PANTALLA = { escalaMinima: 0.55, escalaMaxima: 1.15, altoOcupado: 0.86, margenInferior: 40, bajoElSuelo: 60 };

  // Capped at 1/30 s: after a stall, one slow frame beats falling through the floor
  const DT_MAXIMO = 1 / 30;
  const CAIDA_MORTAL = 300;
  const DURACION = { golpe: 0.5, aterrizaje: 0.12, rotuloDato: 2.4 };
  const CAIDA_QUE_APLASTA = 500;
  const IMPULSO_AL_SOLTAR = 250;
  const REAPARICION_JEFE = 30;

  const VELOCIDAD_CABEZAL = 160;
  const ALTURA_BUCLE = 200;
  const TEMBLOR = { amplitud: 2, frecuencia: 60 };
  const GIRO_AL_CORRER = 8;
  const APLASTADO = { x: 1.18, y: 0.84 };
  const ESTIRADO = { x: 0.92, y: 1.08 };

  const PARALAJE = { lejos: 0.2, medio: 0.5, cerca: 0.75 };
  const FONDO_EXTRA = 2400;

  const TECLAS = {
    ArrowLeft: "izq", KeyA: "izq",
    ArrowRight: "der", KeyD: "der",
    ArrowUp: "salto", KeyW: "salto", Space: "salto",
    ArrowDown: "bajar", KeyS: "bajar",
    KeyJ: "gancho", ShiftLeft: "gancho", ShiftRight: "gancho",
  };
  const CAMPOS_DE_TEXTO = ["INPUT", "TEXTAREA", "SELECT"];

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
  let aterrizaje = 0;
  let golpe = 0;
  let tiempoDato = 0;

  let gancho = null;
  let ganchoAntes = false;
  let clic = null;
  const pulsadas = { izq: false, der: false, salto: false, bajar: false, gancho: false };

  let camara = 0;
  let escala = 1;
  let desplazamientoY = 0;
  let vista = 0;
  let idFotograma = 0;
  let instanteAnterior = 0;

  let scrollGuardado = 0;
  let inertes = [];
  let spritePixel = "";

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

  function limpio(texto) {
    const enUnaLinea = texto.replace(/\s+/g, " ");
    return enUnaLinea.replaceAll("↗", "").replaceAll("→", "").trim();
  }

  function leerProyectos() {
    return [...document.querySelectorAll(".indice__fila")].map((fila) => {
      const enlace = fila.querySelector(".indice__nombre");
      const id = enlace.getAttribute("href").slice(1);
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

  function leerCodigo() {
    return [...document.querySelectorAll(".codigo-fondo__fila")]
      .map((fila) => fila.textContent.trim())
      .filter((linea) => linea.length > 8);
  }

  function el(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto) nodo.textContent = texto;
    return nodo;
  }

  function situar(nodo, x, y) {
    nodo.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  function añadirAlMundo(etiqueta, clase, texto, x, y) {
    const nodo = el(etiqueta, clase, texto);
    situar(nodo, x, y);
    mundo.append(nodo);
    return nodo;
  }

  function añadirRegla(clase, plataforma) {
    const nodo = añadirAlMundo("div", clase, "", plataforma.x, plataforma.y);
    nodo.style.width = `${plataforma.ancho}px`;
    return nodo;
  }

  function crearCapa() {
    capa = el("div", "nivel tono-fijo");
    capa.setAttribute("role", "dialog");
    capa.setAttribute("aria-modal", "true");
    capa.setAttribute("aria-label", "Nivel de plataformas: los proyectos de Marco");
    capa.tabIndex = -1;
    capa.append(crearEscena(), crearBarra(), crearHud(), crearPanelContacto());
    document.body.append(capa);
  }

  function crearEscena() {
    const escena = el("div", "nivel-escena");
    escena.setAttribute("aria-hidden", "true");
    fondos = crearFondos(nivel.ancho);
    for (const fondo of fondos) escena.append(fondo.nodo);
    fondoPixel = el("div", "nivel-fondo-pixel");
    escena.append(fondoPixel);
    crearMundo();
    escena.append(mundo);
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

  function crearEnlaceContacto({ href, texto }) {
    const enlace = el("a", "nivel-contacto__enlace", texto);
    enlace.href = href;
    if (!href.startsWith("mailto:")) {
      enlace.target = "_blank";
      enlace.rel = "noopener";
    }
    return enlace;
  }

  function crearFondos(ancho) {
    return [
      { nodo: crearFondoGlifos(ancho), factor: PARALAJE.lejos },
      { nodo: crearFondoCodigo(ancho), factor: PARALAJE.medio },
      { nodo: crearFondoReglas(ancho), factor: PARALAJE.cerca },
    ].filter((fondo) => fondo.nodo.textContent);
  }

  const GLIFOS = " .:-=+*#%";
  const FILAS_DE_GLIFOS = 34;
  const ANCHO_GLIFO = 9;

  function crearFondoGlifos(ancho) {
    const nodo = el("div", "nivel-fondo nivel-fondo--glifos");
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

  function glifoEn(fila, columna, aleatorio) {
    const relieve = Math.sin(columna / 23 + fila / 5) + Math.sin(columna / 61 - fila / 9) + aleatorio() * 0.8;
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

  function crearFondoReglas(ancho) {
    const nodo = el("div", "nivel-fondo nivel-fondo--reglas");
    const largo = Math.ceil((ancho * PARALAJE.cerca + FONDO_EXTRA) / ANCHO_CARACTER_REGLA);
    nodo.textContent = ["=".repeat(largo), "", "", "", "", "", "-".repeat(largo)].join("\n");
    return nodo;
  }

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
        nodo.classList.add("nivel-peldaño--cae");
        caidas.push({ plataforma, nodo });
      }
    }
  }

  function crearNodoPlataforma(plataforma, esUltimaPalabra) {
    if (plataforma.tipo === "intro") {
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

  function crearRotulos() {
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

  function crearBucle(bucle) {
    const inicio = bucle.inicio - 20;
    añadirAlMundo("p", "nivel-rotulo nivel-rotulo--bucle", "loop_start", inicio, nivel.suelo - 230);
    añadirAlMundo("p", "nivel-rotulo nivel-rotulo--bucle", "loop_end", inicio + bucle.largo, nivel.suelo - 230);
    const regla = añadirAlMundo("div", "nivel-bucle", "", inicio, nivel.suelo - ALTURA_BUCLE);
    regla.style.width = `${bucle.largo * bucle.vueltas}px`;
    const nodo = añadirAlMundo("div", "nivel-bucle__cabezal", "", inicio, nivel.suelo - ALTURA_BUCLE);
    cabezal = { nodo, inicio, largo: bucle.largo };
  }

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

  function crearMeta() {
    metaFinal = añadirAlMundo("section", "nivel-meta", "", nivel.meta.x, 0);
    metaFinal.hidden = true;
    metaFinal.append(
      el("p", "nivel-estacion__numero", "Fin del nivel"),
      el("h3", "nivel-meta__titulo", "Contacto"),
      el("div", "nivel-meta__poste"),
    );
  }

  function crearAnclas() {
    nodosAncla = nivel.anclas.map((ancla) => añadirAlMundo("div", "nivel-ancla", "o", ancla.x - 12, ancla.y - 12));
  }

  function crearJefe() {
    nodoJefe = añadirAlMundo("pre", "nivel-jefe", "╔═ BUG ═╗\n║  x_x  ║\n╚═══╦═══╝", nivel.jefe.x, nivel.jefe.y);
    vidaJefe = añadirAlMundo("p", "nivel-jefe__vida", "Escudo: gancho", nivel.jefe.x, nivel.jefe.y - 36);
  }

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
    mascara = el("pre", "juego-jugador__mascara", "/‾‾‾‾‾\\\n| ◉ ◉ |\n \\___/");
    mascara.hidden = true;
    jugador.append(imagen, mascara);
    mundo.append(jugador);
  }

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

  function medir() {
    const alto = window.innerHeight;
    const escalaQueCabe = (alto * PANTALLA.altoOcupado) / ALTO_MUNDO;
    escala = Math.min(PANTALLA.escalaMaxima, Math.max(PANTALLA.escalaMinima, escalaQueCabe));
    desplazamientoY = alto - PANTALLA.margenInferior - (nivel.suelo + PANTALLA.bajoElSuelo) * escala;
    vista = window.innerWidth / escala;
  }

  function fotograma(ahora) {
    idFotograma = 0;
    if (!activo || document.hidden) return;
    const dt = Math.min((ahora - instanteAnterior) / 1000, DT_MAXIMO);
    instanteAnterior = ahora;
    reloj += dt;

    const entrada = leerEntrada();
    const antes = moverMundo(entrada, dt);
    comprobarPeligros();
    golpe = Math.max(0, golpe - dt);
    // After comprobarPeligros on purpose: respawning after a fall also counts as landing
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

  function moverMundo(entrada, dt) {
    cuerpo = nivelApi.moverPlataformas(nivel, reloj, cuerpo);
    const antes = cuerpo;
    cuerpo = nivelApi.limitarAlNivel(moverCuerpo(entrada, dt), nivel);
    nivelApi.pasoCaidas(nivel.plataformas, cuerpo, dt);
    return antes;
  }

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
    if (pulsadas.salto) cuerpo = { ...cuerpo, vy: Math.min(cuerpo.vy, 0) - IMPULSO_AL_SOLTAR, saltoAntes: true };
  }

  function alClic(evento) {
    if (evento.button !== 0 || evento.target.closest("button, a, nav")) return;
    clic = { x: evento.clientX / escala + camara, y: (evento.clientY - desplazamientoY) / escala };
  }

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

  function ataqueActual() {
    if (gancho) return "gancho";
    if (pulsadas.salto && cuerpo.vy < 0) return "salto";
    return null;
  }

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
    capa.classList.toggle("nivel--oscuro", seccion === "oscuro" && !reducido.matches);
    if (seccion && !estacion) progreso.textContent = NOMBRE_SECCION[seccion];
  }

  function actualizarEscenario(nuevo) {
    if (nuevo === escenario) return;
    escenario = nuevo;
    capa.classList.toggle("nivel--pixel", escenario === "pixel");
    mascara.hidden = escenario !== "mascara";
    imagen.classList.toggle("is-pixel", escenario === "pixel" && Boolean(spritePixel));
    // Clearing the state forces pintarSprite() to pick the image again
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

  function pintarCamara() {
    mundo.style.transform = `translate3d(${-camara * escala}px, ${desplazamientoY}px, 0) scale(${escala})`;
    for (const fondo of fondos) {
      fondo.nodo.style.transform = `translate3d(${-camara * escala * fondo.factor}px, 0, 0)`;
    }
  }

  // Only change src when the state changes, so the image is not reloaded every frame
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

  // The light is in screen coordinates: the darkness layer does not move with the world
  function pintarLuz() {
    const luzX = (cuerpo.x + cuerpo.ancho / 2 - camara) * escala;
    const luzY = (cuerpo.y + cuerpo.alto / 2) * escala + desplazamientoY;
    luz.style.transform = `translate3d(${luzX}px, ${luzY}px, 0)`;
  }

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
    imagen.style.transform = `rotate(${giro}deg) scale(${escalaX * mirando}, ${escalaY})`;
  }

  function abrirEstacion() {
    const proyecto = proyectoDe(estacion);
    if (!proyecto || !proyecto.destino) return;
    if (!proyecto.destino.interno) {
      window.open(proyecto.destino.href, "_blank", "noopener");
      return;
    }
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
    // Without this, arrows and space would scroll the page and space would press the focused button
    evento.preventDefault();
    pulsadas[accion] = true;
  }

  // Tab goes to Contacto without playing: the level must not trap keyboard users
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

  // If the window loses focus, no key may stay pressed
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

  function bloquearRueda(evento) {
    evento.preventDefault();
  }

  function alRedimensionar() {
    medir();
  }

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

  // The page underneath leaves the focus order and the accessibility tree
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
    // passive: false, or the browser ignores preventDefault on wheel
    capa.addEventListener("wheel", bloquearRueda, { passive: false });
    capa.addEventListener("pointerdown", alClic);
  }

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

  function dejarDeEscuchar() {
    window.removeEventListener("keydown", alPulsar);
    window.removeEventListener("keyup", alSoltar);
    window.removeEventListener("blur", soltarTodo);
    window.removeEventListener("resize", alRedimensionar);
    document.removeEventListener("visibilitychange", alCambiarVisibilidad);
  }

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

  // Test hook only (?depurar-juego): place the player and read the state
  if (new URLSearchParams(location.search).has("depurar-juego")) {
    window.__juego = {
      ir(x, y) {
        cuerpo = { ...fisica.crearCuerpo({ x, y, ...CAJA }) };
      },
      estado: () => ({ cuerpo, escenario, estacion: estacion && estacion.id, nivel, reloj }),
    };
  }

  boton.hidden = false;
})();
