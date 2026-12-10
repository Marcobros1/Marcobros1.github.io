// ============================================
// Modo juego: nivel de scroll lateral, sin DOM.
//
// Construye el nivel a partir de una lista de proyectos y resuelve la cámara,
// la estación en la que está el personaje y la llegada a Contacto.
// Script clásico: window.ModoJuegoNivel en el navegador, module.exports en Node.
// Coordenadas del nivel: x hacia la derecha desde 0, y hacia abajo; el suelo
// está en y = DISEÑO.suelo y todo lo demás se coloca respecto a él.
//
// Orden de lectura:
//   1. construirNivel(): intro, estaciones, jefe y suelo, de izquierda a derecha.
//   2. Las tablas que lo alimentan: secciones de ritmo, escenarios y peligros.
//   3. Lo que cambia con el tiempo: plataformas móviles, enemigos y caídas.
//   4. Cámara, estación actual y llegada.
//   5. alcanzables(): comprueba con la física real que el nivel se puede pasar.
//   6. El laberinto de RANDOMAZER y los coleccionables.
// ============================================
(function (raiz) {
  "use strict";

  // ---------- Medidas ----------

  const DISEÑO = {
    suelo: 560,            // y del suelo del nivel
    inicioIntro: 260,      // hueco para aparecer antes de la primera palabra
    huecoPalabra: 40,      // separación entre las palabras del nombre
    letra: 25,             // px de ancho por letra en las plataformas del nombre (serif a 46 px)
    anchoEstacion: 900,    // cada proyecto ocupa este tramo
    separacion: 240,       // hueco entre estaciones
    anchoContacto: 1100,   // zona final
    adelanto: 160,         // look-ahead de la cámara en la dirección de la marcha
    suavizado: 6,          // cuanto mayor, antes alcanza la cámara su destino (1/s)
  };

  /* Alturas de las palabras de la intro, de abajo arriba. Escalonadas para que
     cada salto se pueda hacer con el salto completo (unos 170 px) */
  const ESCALONES_INTRO = [80, 150, 220, 290];
  // Las palabras son estrechas: un salto completo avanza unos 250 px y así
  // siempre se cae encima de la siguiente, no por detrás
  const PALABRA_MAS_ESTRECHA = 90;
  const PALABRA_MAS_ANCHA = 170;
  // La última palabra es la cima: ancha, para que haga de rellano
  const ANCHO_CIMA_INTRO = 360;
  const ESPACIO_TRAS_INTRO = 200;

  // El cartel de cada proyecto: la captura, con su borde superior como plataforma
  const CARTEL = { distanciaDesdeBase: 340, altura: 330, ancho: 540, alto: 304 };

  // Donde aparece el personaje al empezar, y cuánto antes de una estación se reaparece
  const SALIDA_X = 70;
  const MARGEN_PUNTO_DE_CONTROL = 120;

  // ---------- Construcción ----------

  function construirNivel(proyectos, palabras, opciones = {}) {
    // Las piezas se van llenando de izquierda a derecha; cada constructor añade las suyas
    const piezas = { plataformas: [], huecos: [], bucles: [], laberintos: [], anclas: [], enemigos: [], secciones: [] };

    const intro = colocarIntro(palabras, piezas.plataformas);
    const tramo = colocarEstaciones(proyectos, intro.fin, piezas, opciones.semilla || 1);
    /* Jefe final: una pared corta antes de Contacto. Las tres plataformas
       permiten alternar gancho, salto y gancho sin convertir el final en un
       combate largo; las anclas son las mismas que ya usa la física real */
    const jefe = construirJefe({ ...piezas, x: tramo.fin, suelo: DISEÑO.suelo });
    const meta = { x: jefe.fin + DISEÑO.separacion };
    const ancho = meta.x + DISEÑO.anchoContacto;
    colocarSuelo(piezas.plataformas, piezas.huecos, ancho);

    return { ancho, suelo: DISEÑO.suelo, intro, estaciones: tramo.estaciones, meta, jefe, ...piezas };
  }

  // Introducción: el nombre de Marco, una palabra por escalón
  function colocarIntro(palabras, plataformas) {
    let x = DISEÑO.inicioIntro;
    palabras.forEach((texto, i) => {
      const esLaCima = i === palabras.length - 1;
      const ancho = esLaCima ? ANCHO_CIMA_INTRO : anchoDePalabra(texto);
      const altura = ESCALONES_INTRO[i % ESCALONES_INTRO.length];
      plataformas.push({ tipo: "intro", texto, x, y: DISEÑO.suelo - altura, ancho });
      x += ancho + DISEÑO.huecoPalabra;
    });
    x += ESPACIO_TRAS_INTRO;
    return { inicio: 0, fin: x + DISEÑO.separacion };
  }

  function anchoDePalabra(texto) {
    return limitar(texto.length * DISEÑO.letra, PALABRA_MAS_ESTRECHA, PALABRA_MAS_ANCHA);
  }

  // Una estación por proyecto, cada una con su sección de ritmo delante si la tiene
  function colocarEstaciones(proyectos, desde, piezas, semilla) {
    const azarDeEscenarios = azar(semilla);
    const estaciones = [];
    let x = desde;
    proyectos.forEach((proyecto, i) => {
      x = colocarSeccionAntesDe(proyecto, x, piezas);
      const semillaEscenario = Math.floor(azarDeEscenarios() * 1e9) + 1;
      const estacion = colocarEstacion(proyecto, i, x, semillaEscenario, piezas);
      estaciones.push(estacion);
      x = estacion.fin + DISEÑO.separacion;
    });
    return { estaciones, fin: x };
  }

  // Devuelve dónde empieza la estación: después de la sección, o en x si no hay
  function colocarSeccionAntesDe(proyecto, x, piezas) {
    const tipo = SECCION_ANTES_DE[proyecto.id];
    if (!tipo) return x;
    const largo = CONSTRUIR_SECCION[tipo]({ ...piezas, x, suelo: DISEÑO.suelo });
    piezas.secciones.push({ tipo, inicio: x, fin: x + largo });
    return x + largo + DISEÑO.separacion;
  }

  /* Primero el escenario propio del proyecto (si lo tiene) y después el tramo
     clásico: peldaños que suben al cartel. `base` es donde empieza ese tramo clásico */
  function colocarEstacion(proyecto, indice, inicio, semilla, piezas) {
    const escenario = ESCENARIO_DE[proyecto.id] || null;
    const construirEscenario = escenario && CONSTRUIR_ESCENARIO[escenario];
    const contexto = { ...piezas, x: inicio, suelo: DISEÑO.suelo, id: proyecto.id, semilla };
    const anchoEscenario = construirEscenario ? construirEscenario(contexto) : 0;
    const base = inicio + anchoEscenario;

    const peligro = PELIGROS[proyecto.id] || {};
    colocarPeldaños(PELDAÑOS[indice % PELDAÑOS.length], base, peligro, piezas.plataformas);
    const cartel = { tipo: "proyecto", id: proyecto.id, x: base + CARTEL.distanciaDesdeBase, y: DISEÑO.suelo - CARTEL.altura, ancho: CARTEL.ancho, alto: CARTEL.alto };
    piezas.plataformas.push(cartel);
    colocarPeligros(peligro, cartel, base, piezas);

    return { ...proyecto, inicio, fin: base + DISEÑO.anchoEstacion, base, escenario };
  }

  function colocarPeldaños(peldaños, base, peligro, plataformas) {
    peldaños.forEach((peldaño, i) => {
      const y = DISEÑO.suelo - peldaño.alto;
      const plataforma = { tipo: "peldaño", x: base + peldaño.x, y, ancho: peldaño.ancho };
      // El peldaño del medio se cae al pisarlo: hay que seguir subiendo sin pararse
      if (peligro.cae && i === 1) plataforma.cae = { y0: y, estado: "quieta", t: 0 };
      plataformas.push(plataforma);
    });
  }

  function colocarPeligros(peligro, cartel, base, piezas) {
    // Un bicho de código patrulla la mitad derecha del cartel
    if (peligro.enemigo) {
      piezas.enemigos.push({ texto: peligro.enemigo, desde: cartel.x + 260, hasta: cartel.x + cartel.ancho, y: cartel.y - 22, ancho: 56, alto: 22, velocidad: 90 });
    }
    // Hueco bajo el cartel: por el suelo no se pasa, hay que ir por arriba
    if (peligro.hueco) piezas.huecos.push({ x: base + 430, ancho: 260 });
  }

  // Tres repisas y dos anclas; devuelve el tramo del jefe y la caja del propio bug
  function construirJefe(contexto) {
    const inicio = contexto.x;
    const suelo = contexto.suelo;
    contexto.plataformas.push(
      { tipo: "jefe", jefe: true, x: inicio + 110, y: suelo - 110, ancho: 180 },
      { tipo: "jefe", jefe: true, x: inicio + 410, y: suelo - 260, ancho: 170 },
      { tipo: "jefe", jefe: true, x: inicio + 720, y: suelo - 390, ancho: 220 },
    );
    contexto.anclas.push(
      { x: inicio + 330, y: suelo - 410, jefe: true },
      { x: inicio + 730, y: suelo - 560, jefe: true },
    );
    return { inicio, fin: inicio + 1050, x: inicio + 840, y: suelo - 500, ancho: 190, alto: 120 };
  }

  // El suelo es sólido y se corta en cada hueco
  function colocarSuelo(plataformas, huecos, ancho) {
    const huecosEnOrden = [...huecos].sort((primero, segundo) => primero.x - segundo.x);
    let desde = 0;
    for (const hueco of huecosEnOrden) {
      plataformas.push(tramoDeSuelo(desde, hueco.x));
      desde = hueco.x + hueco.ancho;
    }
    plataformas.push(tramoDeSuelo(desde, ancho));
  }

  function tramoDeSuelo(desde, hasta) {
    return { tipo: "suelo", solida: true, x: desde, y: DISEÑO.suelo, ancho: hasta - desde };
  }

  // ---------- Tablas del tramo clásico ----------

  /* Variaciones de los peldaños que suben al cartel (en y = suelo - 330):
     x desde la base, altura sobre el suelo y ancho. Todas comprobadas con nivelRecorrible */
  const PELDAÑOS = [
    [{ x: 0, alto: 115, ancho: 220 }, { x: 180, alto: 225, ancho: 220 }],
    [{ x: 0, alto: 80, ancho: 160 }, { x: 130, alto: 160, ancho: 150 }, { x: 250, alto: 245, ancho: 140 }],
    [{ x: 30, alto: 140, ancho: 180 }, { x: 200, alto: 240, ancho: 170 }],
    [{ x: 0, alto: 70, ancho: 200 }, { x: 150, alto: 150, ancho: 120 }, { x: 240, alto: 235, ancho: 150 }],
  ];

  /* Peligros de las estaciones sin escenario propio. Los enemigos son
     valores que rompen programas: null, NaN, undefined y un objeto vacío */
  const PELIGROS = {
    "hugos-smoke-sauna": { enemigo: "null", hueco: true },
    "game-gallery": { enemigo: "{ }", cae: true },
    "eternal-waves": { enemigo: "NaN", hueco: true },
    rastro: { enemigo: "undefined", cae: true },
    "fitval-web": { enemigo: "null", cae: true },
  };

  // ---------- Ritmo: secciones entre estaciones ----------

  // Antes de la estación de cada uno de estos proyectos va un tramo con forma propia
  const SECCION_ANTES_DE = {
    "hugos-smoke-sauna": "subida",
    randomazer: "bajada",
    "eternal-waves": "rapido",
    rastro: "oscuro",
  };

  // Cada constructor coloca su tramo a partir de contexto.x y devuelve su largo
  const CONSTRUIR_SECCION = {
    // Escalera de cinco escalones sobre un hueco, cada uno 70 px más alto
    subida(contexto) {
      for (let i = 0; i < 5; i++) {
        contexto.plataformas.push({ tipo: "escalon", x: contexto.x + 60 + i * 200, y: contexto.suelo - 80 - i * 70, ancho: 150 });
      }
      contexto.huecos.push({ x: contexto.x + 20, ancho: 1000 });
      return 1100;
    },
    // Al revés: se empieza arriba y se baja dejándose caer. Del suelo al
    // primer escalón hay una rampa corta de dos peldaños
    bajada(contexto) {
      contexto.plataformas.push({ tipo: "escalon", acceso: true, x: contexto.x + 40, y: contexto.suelo - 120, ancho: 160 });
      contexto.plataformas.push({ tipo: "escalon", acceso: true, x: contexto.x + 200, y: contexto.suelo - 250, ancho: 140 });
      for (let i = 0; i < 5; i++) {
        contexto.plataformas.push({ tipo: "escalon", x: contexto.x + 420 + i * 190, y: contexto.suelo - 330 + i * 60, ancho: 140 });
      }
      contexto.huecos.push({ x: contexto.x + 380, ancho: 900 });
      return 1380;
    },
    // Cintas que empujan: el tramo se cruza mucho más deprisa. Alternan dos alturas
    rapido(contexto) {
      for (let i = 0; i < 4; i++) {
        const alturaExtra = (i % 2) * 40;
        contexto.plataformas.push({ tipo: "cinta", cinta: 260, x: contexto.x + 60 + i * 420, y: contexto.suelo - 90 - alturaExtra, ancho: 330 });
      }
      contexto.huecos.push({ x: contexto.x + 40, ancho: 1660 });
      return 1800;
    },
    // Oscuro: solo se ve alrededor del personaje. El terreno es sencillo y
    // tiene un enemigo, para que la luz importe
    oscuro(contexto) {
      for (let i = 0; i < 4; i++) {
        const alturaExtra = (i % 2) * 60;
        contexto.plataformas.push({ tipo: "escalon", x: contexto.x + 80 + i * 260, y: contexto.suelo - 90 - alturaExtra, ancho: 170 });
      }
      contexto.enemigos.push({ texto: "undefined", desde: contexto.x + 300, hasta: contexto.x + 760, y: contexto.suelo - 22, ancho: 80, alto: 22, velocidad: 80 });
      return 1200;
    },
  };

  function seccionEn(nivel, cuerpo) {
    const x = centro(cuerpo);
    const seccion = nivel.secciones.find((candidata) => x >= candidata.inicio && x < candidata.fin);
    return seccion ? seccion.tipo : null;
  }

  // ---------- Escenarios propios de cada proyecto ----------

  const ESCENARIO_DE = {
    "your-mask": "mascara",
    randomazer: "laberinto",
    "hooking-to-top": "pared",
    "pied-piper-vr": "flotantes",
    pixelizador: "pixel",
    brloop: "onda",
  };

  /* Cada constructor añade sus plataformas y huecos a partir de contexto.x y
     devuelve el ancho que ocupa antes del tramo clásico */
  const CONSTRUIR_ESCENARIO = {
    /* Hooking to Top: una pared con tres repisas. La primera se alcanza
       saltando; entre las demás hay 180 px, más que un salto (unos 165),
       así que solo se sube con el gancho. Barrido de tiempos de enganche y
       suelta: dos de cada tres combinaciones llegan arriba */
    pared(contexto) {
      const suelo = contexto.suelo;
      const repisas = [
        { x: contexto.x + 200, y: suelo - 150, ancho: 200 },
        { x: contexto.x + 460, y: suelo - 330, ancho: 240 },
        { x: contexto.x + 760, y: suelo - 510, ancho: 280 },
      ];
      for (const repisa of repisas) contexto.plataformas.push({ tipo: "repisa", id: contexto.id, ...repisa });
      // Las anclas quedan un poco por detrás del borde de la repisa siguiente:
      // el balanceo deja caer encima en lugar de pasar de largo
      contexto.anclas.push(
        { x: contexto.x + 540, y: suelo - 520, id: contexto.id },
        { x: contexto.x + 840, y: suelo - 700, id: contexto.id },
      );
      return 1150;
    },
    // RANDOMAZER: generación procedimental, un laberinto distinto en cada partida
    laberinto(contexto) {
      const laberinto = laberintoConSalida(contexto.x + 120, contexto.suelo, contexto.semilla);
      contexto.plataformas.push(...laberinto.celdas, laberinto.salida);
      contexto.huecos.push(laberinto.hueco);
      contexto.laberintos.push({ id: contexto.id, ...laberinto });
      return laberinto.fin - contexto.x + 160;
    },
    // Pied Piper VR: plataformas que flotan y oscilan sobre un hueco
    flotantes(contexto) {
      const cantidad = 4;
      const separacion = 210;
      const inicio = contexto.x + 160;
      for (let i = 0; i < cantidad; i++) {
        const alturaExtra = (i % 2) * 30;
        contexto.plataformas.push(movil({
          tipo: "flotante", x: inicio + i * separacion, y: contexto.suelo - 110 - alturaExtra, ancho: 120,
          // Cada una va un cuarto de vuelta por detrás de la anterior
          movil: { amplitud: 34, periodo: 2.6, fase: (i * Math.PI) / 2 },
        }));
      }
      contexto.huecos.push({ x: inicio - 40, ancho: cantidad * separacion + 10 });
      return 160 + cantidad * separacion + 140;
    },
    // BRLoop: la onda de un bucle de audio. Las plataformas siguen una onda que
    // avanza; entre loop_start y loop_end se repite el mismo dibujo dos veces
    onda(contexto) {
      const porBucle = 4;
      const separacion = 170;
      const vueltas = 2;
      const largo = porBucle * separacion;
      const inicio = contexto.x + 160;
      for (let vuelta = 0; vuelta < vueltas; vuelta++) {
        for (let i = 0; i < porBucle; i++) {
          contexto.plataformas.push(movil({
            tipo: "onda", onda: contexto.id, x: inicio + vuelta * largo + i * separacion, y: contexto.suelo - 100, ancho: 100,
            movil: { amplitud: 40, periodo: 2, fase: (-2 * Math.PI * i) / porBucle },
          }));
        }
      }
      contexto.bucles.push({ id: contexto.id, inicio, largo, vueltas });
      contexto.huecos.push({ x: inicio - 40, ancho: vueltas * largo - separacion + 100 + 60 });
      return 160 + vueltas * largo + 140;
    },
    // Your Mask y Pixelizador no cambian el terreno: cambian al personaje y al
    // fondo mientras se está en su estación (lo pinta js/modo-juego.js)
    mascara: () => 0,
    // Bloques sueltos, como píxeles grandes: el suelo sigue debajo
    pixel(contexto) {
      const bloques = [{ x: 0, alto: 60 }, { x: 90, alto: 120 }, { x: 180, alto: 60 }];
      for (const bloque of bloques) {
        contexto.plataformas.push({ tipo: "bloque", x: contexto.x + 120 + bloque.x, y: contexto.suelo - bloque.alto, ancho: 60 });
      }
      return 520;
    },
  };

  // Guarda la posición de reposo: la oscilación se calcula siempre desde ahí
  function movil(plataforma) {
    return { ...plataforma, movil: { ...plataforma.movil, x0: plataforma.x, y0: plataforma.y } };
  }

  // ---------- Jefe ----------

  /* El escudo solo acepta la siguiente mecánica de la secuencia. Es un estado
     puro de tres golpes, por lo que perder siempre puede reiniciarlo sin
     afectar a los datos recogidos fuera de este objeto */
  const ATAQUES_JEFE = ["gancho", "salto", "gancho"];

  function crearJefe() {
    return { vida: ATAQUES_JEFE.length, siguiente: ATAQUES_JEFE[0], vencido: false };
  }

  function golpearJefe(jefe, ataque) {
    if (jefe.vencido || ataque !== jefe.siguiente) return jefe;
    const vida = jefe.vida - 1;
    if (vida === 0) return { vida: 0, siguiente: null, vencido: true };
    const golpesDados = ATAQUES_JEFE.length - vida;
    return { vida, siguiente: ATAQUES_JEFE[golpesDados], vencido: false };
  }

  function reiniciarJefe() {
    return crearJefe();
  }

  // ---------- Plataformas que se mueven ----------

  /* La posición depende solo del tiempo: sin estado, se repite exactamente
     cada `periodo` segundos */
  function posicionPlataforma(plataforma, tiempo) {
    const oscilacion = plataforma.movil;
    const angulo = (2 * Math.PI * tiempo) / oscilacion.periodo + oscilacion.fase;
    const y = oscilacion.y0 + oscilacion.amplitud * Math.sin(angulo);
    // Redondeo a centésimas: sin él, tras un periodo la y difiere en el último decimal
    return { x: oscilacion.x0, y: Math.round(y * 100) / 100 };
  }

  /* Coloca las plataformas móviles en el instante `tiempo` y arrastra al cuerpo
     que está encima de una. Las plataformas se modifican en su sitio porque la
     física compara el apoyo por referencia. Devuelve el cuerpo movido */
  function moverPlataformas(nivel, tiempo, cuerpo) {
    let arrastrado = cuerpo;
    for (const plataforma of nivel.plataformas) {
      if (!plataforma.movil) continue;
      const posicion = posicionPlataforma(plataforma, tiempo);
      const vaEncima = arrastrado && arrastrado.enSuelo && arrastrado.apoyo === plataforma;
      if (vaEncima) {
        arrastrado = { ...arrastrado, x: arrastrado.x + posicion.x - plataforma.x, y: arrastrado.y + posicion.y - plataforma.y };
      }
      plataforma.x = posicion.x;
      plataforma.y = posicion.y;
    }
    return arrastrado;
  }

  // ---------- Enemigos ----------

  // Va y vuelve entre desde y hasta - ancho a velocidad constante: solo depende del tiempo
  function posicionEnemigo(enemigo, tiempo) {
    const recorrido = Math.max(1, enemigo.hasta - enemigo.ancho - enemigo.desde);
    // Distancia andada dentro de la vuelta actual (ida más vuelta = 2 recorridos)
    const avance = (tiempo * enemigo.velocidad) % (2 * recorrido);
    const deIda = avance <= recorrido;
    const desplazamiento = deIda ? avance : 2 * recorrido - avance;
    return { x: enemigo.desde + desplazamiento, y: enemigo.y, sentido: deIda ? 1 : -1 };
  }

  // Un margen de 4 px por lado: rozar el borde del texto no cuenta
  const MARGEN_CHOQUE_ENEMIGO = 4;

  function tocaEnemigo(cuerpo, enemigo, tiempo) {
    const posicion = posicionEnemigo(enemigo, tiempo);
    const margen = MARGEN_CHOQUE_ENEMIGO;
    const solapaEnX = cuerpo.x + margen < posicion.x + enemigo.ancho && cuerpo.x + cuerpo.ancho - margen > posicion.x;
    const solapaEnY = cuerpo.y + margen < posicion.y + enemigo.alto && cuerpo.y + cuerpo.alto - margen > posicion.y;
    return solapaEnX && solapaEnY;
  }

  // ---------- Plataformas que caen ----------

  // Segundos temblando antes de caer, gravedad de la caída y segundos hasta volver a su sitio
  const CAIDA = { aviso: 0.5, gravedad: 1400, fuera: 2.5 };

  /* Estado de las plataformas que caen: quieta, temblando (al pisarla),
     cayendo y, pasado un rato, de vuelta en su sitio. Se modifican en su
     sitio porque la física compara el apoyo por referencia.
     plataforma.cae: { y0: altura de reposo, estado, t: segundos en ese estado } */
  function pasoCaidas(plataformas, cuerpo, dt) {
    for (const plataforma of plataformas) {
      if (plataforma.cae) avanzarCaida(plataforma, cuerpo, dt);
    }
  }

  function avanzarCaida(plataforma, cuerpo, dt) {
    const caida = plataforma.cae;
    if (caida.estado === "quieta") {
      const laPisan = cuerpo && cuerpo.enSuelo && cuerpo.apoyo === plataforma;
      if (laPisan) cambiarEstado(caida, "temblando");
      return;
    }
    caida.t += dt;
    if (caida.estado === "temblando" && caida.t >= CAIDA.aviso) {
      cambiarEstado(caida, "cayendo");
    } else if (caida.estado === "cayendo") {
      plataforma.y = caida.y0 + 0.5 * CAIDA.gravedad * caida.t * caida.t;
      if (caida.t >= CAIDA.fuera) {
        cambiarEstado(caida, "quieta");
        plataforma.y = caida.y0;
      }
    }
  }

  function cambiarEstado(caida, estado) {
    caida.estado = estado;
    caida.t = 0;
  }

  // ---------- Cámara, estaciones y llegada ----------

  function limitar(valor, minimo, maximo) {
    return Math.max(minimo, Math.min(valor, maximo));
  }

  function centro(cuerpo) {
    return cuerpo.x + cuerpo.ancho / 2;
  }

  /* Posición x de la cámara (borde izquierdo de la vista).
     Destino: el personaje en el centro, adelantado en la dirección de la marcha.
     Con suave, se acerca de forma exponencial e independiente de los fps */
  function camaraLateral({ camara, jugadorX, direccion, vista, nivel, dt, suave }) {
    const maximo = Math.max(0, nivel.ancho - vista);
    const destino = limitar(jugadorX + direccion * DISEÑO.adelanto - vista / 2, 0, maximo);
    if (!suave) return destino;
    const fraccionDelCamino = 1 - Math.exp(-DISEÑO.suavizado * dt);
    const siguiente = camara + (destino - camara) * fraccionDelCamino;
    return limitar(siguiente, 0, maximo);
  }

  function estacionEn(nivel, cuerpo) {
    const x = centro(cuerpo);
    return nivel.estaciones.find((estacion) => x >= estacion.inicio && x < estacion.fin) || null;
  }

  // La estación con su escenario en la que está el personaje, o null
  function escenarioEn(nivel, cuerpo) {
    const estacion = estacionEn(nivel, cuerpo);
    return estacion ? estacion.escenario : null;
  }

  // Punto de control: un poco antes de la última estación alcanzada
  function puntoDeControl(nivel, x) {
    let punto = SALIDA_X;
    for (const estacion of nivel.estaciones) {
      if (x >= estacion.inicio) punto = estacion.inicio - MARGEN_PUNTO_DE_CONTROL;
    }
    return punto;
  }

  function haLlegado(nivel, cuerpo) {
    return centro(cuerpo) >= nivel.meta.x;
  }

  // Paredes invisibles en los dos extremos del nivel
  function limitarAlNivel(cuerpo, nivel) {
    const maximo = nivel.ancho - cuerpo.ancho;
    if (cuerpo.x >= 0 && cuerpo.x <= maximo) return cuerpo;
    return { ...cuerpo, x: limitar(cuerpo.x, 0, maximo), vx: 0 };
  }

  // ---------- Alcance: lo decide la física de verdad ----------

  /* Simula saltos completos desde varios puntos de la plataforma de salida,
     corriendo hacia el destino y frenando encima de él. Si alguno aterriza,
     el destino es alcanzable. Así la regla nunca se separa de la física */
  const fisicaApi = () => raiz.ModoJuegoFisica || (typeof require === "function" ? require("./modo-juego-fisica.js") : null);
  const CAJA = { ancho: 40, alto: 52 };
  const DT_SIMULACION = 1 / 60;
  // Fotogramas con el botón de salto mantenido: medio segundo da el salto completo
  const FOTOGRAMAS_BOTON_SALTO = 30;
  const FOTOGRAMAS_DE_SALTO = 150;
  const FOTOGRAMAS_CON_GANCHO = 260;
  // Por encima o más lejos de esto, ni se simula: ningún salto llega
  const ALTURA_MAXIMA_SALTO = 165;
  const DISTANCIA_MAXIMA_SALTO = 330;
  // Caer tanto por debajo de las dos plataformas es haber fallado el salto
  const CAIDA_SIN_VUELTA = 200;
  // Con una plataforma así de ancha se puede coger carrerilla antes de saltar
  const ANCHO_PARA_CARRERILLA = 120;

  function alcanzable(desde, hasta) {
    if (hasta.y < desde.y - ALTURA_MAXIMA_SALTO) return false;
    const muyALaDerecha = hasta.x > desde.x + desde.ancho + DISTANCIA_MAXIMA_SALTO;
    const muyALaIzquierda = hasta.x + hasta.ancho < desde.x - DISTANCIA_MAXIMA_SALTO;
    if (muyALaDerecha || muyALaIzquierda) return false;

    const fisica = fisicaApi();
    for (const salidaX of puntosDeSalida(desde, hasta)) {
      for (const rumbo of [1, -1]) {
        if (saltoLlega(fisica, desde, hasta, salidaX, rumbo)) return true;
      }
    }
    return false;
  }

  // Los dos bordes de la plataforma y varios puntos frente al destino, sin salirse de ella
  function puntosDeSalida(desde, hasta) {
    const { izquierda, derecha } = bordesDeSalida(desde);
    const finDestino = hasta.x + hasta.ancho;
    const candidatos = [izquierda, derecha, hasta.x - 70, hasta.x - 20, finDestino - 20, finDestino + 30];
    return new Set(candidatos.map((x) => limitar(x, izquierda, derecha)));
  }

  // x mínima y máxima del personaje con los pies sobre la plataforma (a 2 px del borde)
  function bordesDeSalida(plataforma) {
    return {
      izquierda: plataforma.x + 2 - CAJA.ancho / 2,
      derecha: plataforma.x + plataforma.ancho - 2 - CAJA.ancho / 2,
    };
  }

  function cuerpoApoyadoEn(fisica, plataforma, x) {
    const cuerpo = fisica.crearCuerpo({ x, y: plataforma.y - CAJA.alto, ...CAJA });
    return { ...cuerpo, enSuelo: true, apoyo: plataforma };
  }

  // Hacia el destino; sobre él y ya por encima, se suelta la dirección y se cae encima
  function ejeHacia(cuerpo, destino, rumbo) {
    const centroX = cuerpo.x + CAJA.ancho / 2;
    const encima = centroX > destino.x + 6 && centroX < destino.x + destino.ancho - 6;
    const porEncima = cuerpo.y + CAJA.alto < destino.y;
    return encima && porEncima ? 0 : rumbo;
  }

  function seHaCaido(cuerpo, desde, hasta) {
    return cuerpo.y > Math.max(desde.y, hasta.y) + CAIDA_SIN_VUELTA;
  }

  // Un salto completo desde salidaX en dirección rumbo
  function saltoLlega(fisica, desde, hasta, salidaX, rumbo) {
    const carrerilla = desde.ancho >= ANCHO_PARA_CARRERILLA;
    let cuerpo = cuerpoApoyadoEn(fisica, desde, salidaX);
    cuerpo.vx = carrerilla ? rumbo * fisica.CONFIG.velocidad : 0;
    for (let fotograma = 0; fotograma < FOTOGRAMAS_DE_SALTO; fotograma++) {
      const entrada = { eje: ejeHacia(cuerpo, hasta, rumbo), salto: fotograma < FOTOGRAMAS_BOTON_SALTO };
      cuerpo = fisica.paso(cuerpo, entrada, [desde, hasta], DT_SIMULACION);
      if (cuerpo.enSuelo && cuerpo.apoyo === hasta) return true;
      const volvioAlPuntoDePartida = fotograma > 2 && cuerpo.enSuelo && cuerpo.apoyo === desde;
      if (volvioAlPuntoDePartida || seHaCaido(cuerpo, desde, hasta)) return false;
    }
    return false;
  }

  /* Con gancho: salta, se engancha en la cima del salto, recoge cuerda
     balanceándose hacia el destino y suelta en algún momento. Se prueban
     varios instantes de enganche y de suelta; basta con que uno funcione */
  function alcanzableConGancho(desde, hasta, anclas) {
    const fisica = fisicaApi();
    const { izquierda, derecha } = bordesDeSalida(desde);
    const rumbo = hasta.x + hasta.ancho / 2 > desde.x + desde.ancho / 2 ? 1 : -1;
    for (const salidaX of new Set([izquierda, derecha, (izquierda + derecha) / 2])) {
      for (const enganche of [10, 18, 26]) {
        for (let suelta = 4; suelta < 120; suelta += 4) {
          const intento = { salidaX, rumbo, enganche, suelta };
          const resultado = simularBalanceo(fisica, desde, hasta, anclas, intento);
          if (resultado === "llega") return true;
          // Si ni siquiera se enganchó, soltar más tarde no cambia nada
          if (resultado === "sin-enganchar") break;
        }
      }
    }
    return false;
  }

  // Devuelve "llega", "falla" o "sin-enganchar". enganche y suelta van en fotogramas
  function simularBalanceo(fisica, desde, hasta, anclas, { salidaX, rumbo, enganche, suelta }) {
    let cuerpo = cuerpoApoyadoEn(fisica, desde, salidaX);
    let gancho = null;
    let enganchado = false;
    for (let fotograma = 0; fotograma < FOTOGRAMAS_CON_GANCHO; fotograma++) {
      if (!enganchado && fotograma === enganche) {
        const ancla = fisica.buscarAncla(cuerpo, anclas, rumbo);
        if (!ancla) break;
        gancho = fisica.engancharse(cuerpo, ancla);
        enganchado = true;
      }
      if (gancho && fotograma >= enganche + suelta) {
        cuerpo = fisica.soltarGancho(cuerpo);
        gancho = null;
      }
      if (gancho) {
        ({ cuerpo, gancho } = fisica.pasoColgado(cuerpo, gancho, { eje: rumbo, subir: true }, [desde, hasta], DT_SIMULACION));
      } else {
        const entrada = { eje: ejeHacia(cuerpo, hasta, rumbo), salto: fotograma < FOTOGRAMAS_BOTON_SALTO };
        cuerpo = fisica.paso(cuerpo, entrada, [desde, hasta], DT_SIMULACION);
      }
      if (cuerpo.enSuelo && cuerpo.apoyo === hasta) return "llega";
      const aterrizoTrasSoltar = enganchado && !gancho && cuerpo.enSuelo;
      if (aterrizoTrasSoltar || seHaCaido(cuerpo, desde, hasta)) break;
    }
    return enganchado ? "falla" : "sin-enganchar";
  }

  // Solo se prueba el gancho entre plataformas a menos de esto en horizontal
  const DISTANCIA_MAXIMA_GANCHO = 600;

  /* Recorrido en anchura sobre las plataformas: devuelve el conjunto de las que
     se pueden pisar empezando por `inicio`. Las móviles cuentan en su posición
     central: se puede esperar a que la plataforma pase por ahí */
  function alcanzables(plataformas, inicio, anclas = []) {
    const quietas = plataformas.map(enReposo);
    const primera = quietas[plataformas.indexOf(inicio)];
    const vistas = new Set([primera]);
    const pendientes = [primera];
    while (pendientes.length) {
      const actual = pendientes.shift();
      for (const candidata of quietas) {
        if (vistas.has(candidata) || !seLlegaDeUnaAOtra(actual, candidata, anclas)) continue;
        vistas.add(candidata);
        pendientes.push(candidata);
      }
    }
    // Se devuelven las plataformas originales, no las copias en reposo
    return new Set([...vistas].map((plataforma) => plataforma.original || plataforma));
  }

  function enReposo(plataforma) {
    if (!plataforma.movil) return plataforma;
    return { ...plataforma, x: plataforma.movil.x0, y: plataforma.movil.y0, original: plataforma };
  }

  // Saltando, o con el gancho si hay anclas cerca (la simulación del gancho es cara)
  function seLlegaDeUnaAOtra(desde, hasta, anclas) {
    if (alcanzable(desde, hasta)) return true;
    const cerca = hasta.x < desde.x + desde.ancho + DISTANCIA_MAXIMA_GANCHO && hasta.x + hasta.ancho > desde.x - DISTANCIA_MAXIMA_GANCHO;
    return cerca && anclas.length > 0 && hayAnclaCerca(desde, anclas) && alcanzableConGancho(desde, hasta, anclas);
  }

  // Un ancla por encima de la plataforma y a menos de 400 px de sus bordes
  function hayAnclaCerca(plataforma, anclas) {
    return anclas.some((ancla) => {
      const cercaEnX = ancla.x > plataforma.x - 400 && ancla.x < plataforma.x + plataforma.ancho + 400;
      const encima = ancla.y < plataforma.y && ancla.y > plataforma.y - 450;
      return cercaEnX && encima;
    });
  }

  /* Todo el nivel se puede recorrer: desde el suelo del principio se llega a
     cada cartel y al suelo de Contacto */
  function nivelRecorrible(nivel) {
    const suelos = nivel.plataformas.filter((plataforma) => plataforma.tipo === "suelo");
    const inicio = suelos.find((suelo) => suelo.x === 0);
    const final = suelos.find((suelo) => suelo.x + suelo.ancho >= nivel.ancho);
    const vistas = alcanzables(nivel.plataformas, inicio, nivel.anclas || []);
    const carteles = nivel.plataformas.filter((plataforma) => plataforma.tipo === "proyecto");
    return vistas.has(final) && carteles.every((cartel) => vistas.has(cartel));
  }

  // ---------- RANDOMAZER: un laberinto nuevo en cada partida ----------

  /* Una rejilla de celdas en filas; un camino garantizado sube desde el suelo
     hasta la salida, y el resto de celdas son callejones al azar.
     paso: distancia entre columnas; celda: ancho de cada plataforma; alto: altura de cada fila */
  const LABERINTO = { columnas: 7, filas: 4, paso: 140, celda: 100, alto: 105 };
  const PROBABILIDAD_DE_SUBIR = 0.45;
  const PROBABILIDAD_DE_CALLEJON = 0.3;
  const INTENTOS_DE_LABERINTO = 20;

  // Los tests prueban cientos de semillas; aun así, si una saliera sin
  // salida se prueba la siguiente en lugar de dejar un tramo imposible
  function laberintoConSalida(x, suelo, semillaInicial) {
    let semilla = semillaInicial;
    let laberinto = generarLaberinto({ x, suelo, semilla });
    for (let intento = 0; intento < INTENTOS_DE_LABERINTO && !laberintoTieneSalida(laberinto); intento++) {
      semilla += 1;
      laberinto = generarLaberinto({ x, suelo, semilla });
    }
    return laberinto;
  }

  function generarLaberinto({ x, suelo, semilla }) {
    const aleatorio = azar(semilla);
    const ocupadas = trazarCamino(aleatorio);
    añadirCallejones(ocupadas, aleatorio);

    const celdas = [...ocupadas].map((clave) => {
      const [fila, columna] = clave.split(",").map(Number);
      return { tipo: "laberinto", fila, col: columna, x: x + columna * LABERINTO.paso, y: suelo - fila * LABERINTO.alto, ancho: LABERINTO.celda };
    });
    const salida = { tipo: "laberinto", salida: true, x: x + LABERINTO.columnas * LABERINTO.paso, y: suelo - LABERINTO.filas * LABERINTO.alto, ancho: 160 };
    const fin = salida.x + salida.ancho;
    // Un hueco debajo de todo el laberinto: por el suelo no se pasa
    const hueco = { x: x - 20, ancho: salida.x + 20 - x };
    const entrada = { tipo: "suelo", solida: true, x: x - 320, y: suelo, ancho: 300 };
    return { semilla, inicio: x, fin, celdas, salida, hueco, entrada };
  }

  /* El camino garantizado, como claves "fila,columna": empieza abajo a la
     izquierda y en cada paso sube (desviándose una columna como mucho) o avanza
     a la derecha, hasta la esquina de arriba a la derecha */
  function trazarCamino(aleatorio) {
    const ultimaColumna = LABERINTO.columnas - 1;
    const ocupadas = new Set();
    let fila = 1;
    let columna = 0;
    ocupadas.add(`${fila},${columna}`);
    while (fila < LABERINTO.filas || columna < ultimaColumna) {
      // En la última columna solo queda subir. El orden de las llamadas a aleatorio()
      // importa: la misma semilla tiene que dar siempre el mismo laberinto
      const subir = fila < LABERINTO.filas && (columna === ultimaColumna || aleatorio() < PROBABILIDAD_DE_SUBIR);
      if (subir) {
        fila++;
        const desvio = Math.floor(aleatorio() * 3) - 1; // -1, 0 o 1
        columna = limitar(columna + desvio, 0, ultimaColumna);
      } else {
        columna++;
      }
      ocupadas.add(`${fila},${columna}`);
    }
    return ocupadas;
  }

  // Callejones: celdas sueltas que no llevan a ninguna parte
  function añadirCallejones(ocupadas, aleatorio) {
    for (let fila = 1; fila <= LABERINTO.filas; fila++) {
      for (let columna = 0; columna < LABERINTO.columnas; columna++) {
        if (aleatorio() < PROBABILIDAD_DE_CALLEJON) ocupadas.add(`${fila},${columna}`);
      }
    }
  }

  function laberintoTieneSalida(laberinto) {
    const plataformas = [laberinto.entrada, ...laberinto.celdas, laberinto.salida];
    return alcanzables(plataformas, laberinto.entrada).has(laberinto.salida);
  }

  // Generador congruencial lineal con semilla: misma semilla, misma secuencia (entre 0 y 1)
  const MODULO_AZAR = 4294967296; // 2^32
  function azar(semilla) {
    let estado = Math.floor(semilla) % MODULO_AZAR;
    return () => {
      estado = (estado * 1664525 + 1013904223) % MODULO_AZAR;
      return estado / MODULO_AZAR;
    };
  }

  // ---------- Coleccionables: datos reales ----------

  /* Cada dato sale de index.html o de AGENTS.md y va en la estación de su
     proyecto. "intro" es la introducción (no es un proyecto) */
  const DATOS = [
    { id: "intro", texto: "Profesor de Unity desde 2024" },
    { id: "your-mask", texto: "Nota 10" },
    { id: "hooking-to-top", texto: "Team Lead de un equipo de 7" },
    { id: "hugos-smoke-sauna", texto: "35 iteraciones, entregado en plazo" },
    { id: "pied-piper-vr", texto: "60 FPS en Meta Quest 3" },
    { id: "game-gallery", texto: "Cinco juegos publicados en itch.io" },
    { id: "pixelizador", texto: "~60 FPS en una RX 6800M" },
    { id: "brloop", texto: "180 pruebas" },
    { id: "rastro", texto: "API REST con 8 endpoints" },
  ];
  const LADO_OBJETO = 24;
  // Si no hay palabras en la intro, los datos sin estación van aquí
  const CIMA_DE_RESERVA = { x: 200, ancho: 100 };

  /* Encima del cartel de su proyecto, a la altura de la cabeza: se coge al
     pasar por encima. Sin estación, en la cima de la introducción */
  function colocarColeccionables(nivel, datos) {
    const palabras = nivel.plataformas.filter((plataforma) => plataforma.tipo === "intro");
    const cima = palabras.at(-1) || { ...CIMA_DE_RESERVA, y: nivel.suelo };
    return datos.map((dato, i) => {
      const cartel = nivel.plataformas.find((plataforma) => plataforma.tipo === "proyecto" && plataforma.id === dato.id);
      const base = cartel || cima;
      return { x: xDelColeccionable(base, Boolean(cartel), i), y: base.y - 40, dato, cogido: false };
    });
  }

  // Tres posiciones que se van alternando, para que dos datos seguidos no se tapen
  function xDelColeccionable(base, esCartel, indice) {
    const hueco = indice % 3;
    if (esCartel) return base.x + 120 + hueco * 140;
    return base.x + base.ancho / 2 - 30 + hueco * 20;
  }

  // Devuelve la lista nueva y los objetos que se acaban de coger; no modifica la recibida
  function recoger(objetos, cuerpo) {
    const nuevos = [];
    const lista = objetos.map((objeto) => {
      if (objeto.cogido || !tocaObjeto(cuerpo, objeto)) return objeto;
      const cogido = { ...objeto, cogido: true };
      nuevos.push(cogido);
      return cogido;
    });
    return { objetos: lista, nuevos };
  }

  function tocaObjeto(cuerpo, objeto) {
    const solapaEnX = cuerpo.x < objeto.x + LADO_OBJETO && cuerpo.x + cuerpo.ancho > objeto.x;
    const solapaEnY = cuerpo.y < objeto.y + LADO_OBJETO && cuerpo.y + cuerpo.alto > objeto.y;
    return solapaEnX && solapaEnY;
  }

  function contador(objetos) {
    const cogidos = objetos.filter((objeto) => objeto.cogido).length;
    return `${cogidos} / ${objetos.length}`;
  }

  const api = {
    DISEÑO, construirNivel, camaraLateral, estacionEn, haLlegado, limitarAlNivel,
    alcanzable, alcanzables, nivelRecorrible, generarLaberinto, laberintoTieneSalida,
    posicionPlataforma, moverPlataformas, escenarioEn, puntoDeControl,
    DATOS, colocarColeccionables, recoger, contador,
    posicionEnemigo, tocaEnemigo, pasoCaidas, seccionEn,
    crearJefe, golpearJefe, reiniciarJefe, azar,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.ModoJuegoNivel = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
