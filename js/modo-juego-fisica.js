// ============================================
// Modo juego: física pura, sin DOM.
//
// Script clásico: en el navegador queda en window.ModoJuegoFisica y en Node
// en module.exports, así se prueba con node --test sin bundler.
// Unidades: píxeles y segundos. El eje y crece hacia abajo, como en la página.
// Ninguna función modifica el cuerpo que recibe: devuelven uno nuevo.
//
// Orden de lectura:
//   1. CONFIG: los números que dan el tacto al salto.
//   2. paso(): un fotograma corriendo y saltando, una regla por función.
//   3. buscarApoyo(): cuándo una plataforma sostiene al personaje.
//   4. El gancho: buscarAncla, engancharse, pasoColgado y soltarGancho.
// ============================================
(function (raiz) {
  "use strict";

  // ---------- Reglas ----------

  // Valores afinados jugando: salto alto y corto, caída algo más rápida que la subida.
  // vx y vy son la velocidad horizontal y vertical del cuerpo, en px/s.
  const CONFIG = {
    gravedad: 2400,        // px/s²
    caidaMaxima: 1100,     // px/s, velocidad terminal
    salto: 900,            // px/s de impulso inicial: unos 170 px de altura con el botón mantenido
    corteSalto: 0.45,      // al soltar subiendo, la velocidad vertical se multiplica por esto
    velocidad: 340,        // px/s en horizontal
    aceleracion: 2600,     // px/s² en el suelo
    aceleracionAire: 1600, // px/s² en el aire: menos control, sin quitarlo del todo
    frenado: 3000,         // px/s² al soltar la dirección
    coyote: 0.1,           // s en los que aún se puede saltar tras dejar un borde
    buffer: 0.12,          // s que se recuerda una pulsación hecha antes de tocar suelo
    margenApoyo: 6,        // px: las plataformas que suben un poco con el scroll no tiran al personaje
    alcanceGancho: 380,    // px desde el centro del personaje hasta el punto de enganche
    impulsoGancho: 900,    // px/s² que da la dirección pulsada mientras se cuelga
    recogerGancho: 260,    // px/s al recoger o soltar cuerda con arriba y abajo
    cuerdaMinima: 90,
  };

  // Un ancla tiene que estar al menos esto por encima del centro del personaje
  const ALTURA_MINIMA_ANCLA = 10;
  // Sin ratón, se acepta un ancla un poco por detrás de la mirada: las que quedan casi encima
  const MARGEN_ANCLA_DETRAS = 60;
  // Dos alturas que difieren menos de esto son la misma (las plataformas se miden con decimales)
  const MISMA_ALTURA = 1;

  // tiempoAire empieza en infinito: un cuerpo que nace en el aire no tiene coyote time
  function crearCuerpo({ x, y, ancho, alto }) {
    return {
      x, y, ancho, alto,
      vx: 0, vy: 0,
      enSuelo: false,
      tiempoAire: Infinity,
      buffer: 0,
      saltoAntes: false, // estado del botón en el paso anterior, para detectar la pulsación
      cortado: false,
      apoyo: null,
      atravesarY: null, // borde de la plataforma que se está atravesando hacia abajo
    };
  }

  // ---------- Correr y saltar ----------

  /* Un paso de dt segundos.
     entrada: { eje: -1 | 0 | 1, salto: botón de salto pulsado, bajar: abajo pulsado }
     plataformas: [{ x, y, ancho, tipo }] en coordenadas de página.
     Se compara por la altura del borde y no por referencia: en el navegador las
     plataformas se vuelven a medir y son objetos nuevos en cada fotograma */
  function paso(cuerpo, entrada, plataformas, dt, cfg = CONFIG) {
    // Las funciones de abajo modifican esta copia, nunca el cuerpo recibido
    const nuevo = { atravesarY: null, ...cuerpo };
    if (nuevo.enSuelo) nuevo.tiempoAire = 0;

    bajarAtraves(nuevo, entrada.bajar, cfg);
    acelerarEnHorizontal(nuevo, entrada.eje, dt, cfg);
    saltar(nuevo, entrada.salto, dt, cfg);
    nuevo.vy = Math.min(nuevo.vy + cfg.gravedad * dt, cfg.caidaMaxima);

    const piesAntes = nuevo.y + nuevo.alto;
    const empujeCinta = velocidadDeLaCinta(nuevo);
    nuevo.x += (nuevo.vx + empujeCinta) * dt;
    nuevo.y += nuevo.vy * dt;

    const apoyo = nuevo.vy >= 0 ? buscarApoyo(nuevo, piesAntes, plataformas, cfg) : null;
    if (apoyo) {
      nuevo.y = apoyo.y - nuevo.alto;
      nuevo.vy = 0;
      nuevo.tiempoAire = 0;
      nuevo.cortado = false;
    } else {
      nuevo.tiempoAire += dt;
    }
    nuevo.enSuelo = Boolean(apoyo);
    nuevo.apoyo = apoyo;
    return nuevo;
  }

  /* Al pulsar abajo (no al mantenerlo, o bajaría todas de golpe) la plataforma
     pisada deja de contar hasta que los pies la pasan. El suelo es sólido y no se atraviesa */
  function bajarAtraves(cuerpo, bajar, cfg) {
    const bajarPulsado = Boolean(bajar) && !cuerpo.bajarAntes;
    cuerpo.bajarAntes = Boolean(bajar);
    if (bajarPulsado && cuerpo.enSuelo && cuerpo.apoyo && !cuerpo.apoyo.solida) {
      cuerpo.atravesarY = cuerpo.apoyo.y;
      cuerpo.enSuelo = false;
    }
    if (cuerpo.atravesarY === null) return;
    const piesPorDebajo = cuerpo.y + cuerpo.alto > cuerpo.atravesarY + cfg.margenApoyo;
    if (piesPorDebajo) cuerpo.atravesarY = null;
  }

  // Acelera hacia la velocidad pedida, con menos agarre en el aire
  function acelerarEnHorizontal(cuerpo, eje, dt, cfg) {
    const agarre = agarreHorizontal(cuerpo, eje, cfg);
    cuerpo.vx = acercar(cuerpo.vx, eje * cfg.velocidad, agarre * dt);
  }

  function agarreHorizontal(cuerpo, eje, cfg) {
    if (eje === 0) return cfg.frenado;
    if (cuerpo.enSuelo) return cfg.aceleracion;
    return cfg.aceleracionAire;
  }

  // Acerca un valor a otro sin pasarse
  function acercar(valor, objetivo, cantidad) {
    if (valor < objetivo) return Math.min(valor + cantidad, objetivo);
    return Math.max(valor - cantidad, objetivo);
  }

  function saltar(cuerpo, salto, dt, cfg) {
    // Jump buffer: solo la pulsación (no mantener) carga el salto, y caduca a los cfg.buffer segundos
    const pulsado = salto && !cuerpo.saltoAntes;
    cuerpo.saltoAntes = salto;
    cuerpo.buffer = pulsado ? cfg.buffer : Math.max(0, cuerpo.buffer - dt);

    // Coyote time: unos milisegundos de margen para saltar tras dejar el borde, como
    // en los plataformas clásicos. tiempoAire pasa a infinito al saltar: así no se salta dos veces
    const puedeSaltar = cuerpo.enSuelo || cuerpo.tiempoAire < cfg.coyote;
    if (cuerpo.buffer > 0 && puedeSaltar) {
      cuerpo.vy = -cfg.salto;
      cuerpo.enSuelo = false;
      cuerpo.tiempoAire = Infinity;
      cuerpo.buffer = 0;
      cuerpo.cortado = false;
    }

    // Salto variable: soltar mientras sube recorta la velocidad una sola vez
    const subiendo = cuerpo.vy < 0;
    if (!salto && subiendo && !cuerpo.cortado) {
      cuerpo.vy *= cfg.corteSalto;
      cuerpo.cortado = true;
    }
  }

  // Una cinta transportadora suma su velocidad mientras se está encima
  function velocidadDeLaCinta(cuerpo) {
    const sobreCinta = cuerpo.enSuelo && cuerpo.apoyo && cuerpo.apoyo.cinta;
    return sobreCinta ? cuerpo.apoyo.cinta : 0;
  }

  // ---------- Apoyo ----------

  /* Plataformas de una dirección: solo cuenta su borde superior y solo bajando.
     Se compara dónde estaban los pies antes y después del paso, así una caída
     rápida no atraviesa una plataforma entre dos fotogramas. Si varias se
     cruzan en el mismo paso, gana la más alta */
  function buscarApoyo(cuerpo, piesAntes, plataformas, cfg) {
    const piesDespues = cuerpo.y + cuerpo.alto;
    let mejor = null;
    for (const plataforma of plataformas) {
      if (!solapaEnX(cuerpo, plataforma)) continue;
      if (seEstaAtravesando(cuerpo, plataforma)) continue;
      const pisaElBorde = piesAntes <= plataforma.y + cfg.margenApoyo && piesDespues >= plataforma.y;
      const esMasAlta = !mejor || plataforma.y < mejor.y;
      if (pisaElBorde && esMasAlta) mejor = plataforma;
    }
    return mejor;
  }

  function solapaEnX(cuerpo, plataforma) {
    return cuerpo.x + cuerpo.ancho > plataforma.x && cuerpo.x < plataforma.x + plataforma.ancho;
  }

  function seEstaAtravesando(cuerpo, plataforma) {
    return cuerpo.atravesarY !== null && Math.abs(plataforma.y - cuerpo.atravesarY) < MISMA_ALTURA;
  }

  /* La tarjeta de proyecto que el cuerpo pisa ahora mismo, o null.
     Decide el centro del cuerpo: con un pie en cada tarjeta, la del centro */
  function proyectoDebajo(cuerpo, plataformas) {
    if (!cuerpo.enSuelo) return null;
    const pies = cuerpo.y + cuerpo.alto;
    const centro = cuerpo.x + cuerpo.ancho / 2;
    for (const plataforma of plataformas) {
      if (plataforma.tipo !== "proyecto") continue;
      const centroEncima = centro >= plataforma.x && centro <= plataforma.x + plataforma.ancho;
      if (centroEncima && Math.abs(plataforma.y - pies) < MISMA_ALTURA) return plataforma;
    }
    return null;
  }

  // ---------- Gancho ----------

  /* Péndulo con el ángulo como estado: ángulo 0 es colgar en vertical, positivo
     hacia la derecha. Integrar el ángulo (Euler semiimplícito) conserva la
     energía mucho mejor que mover la caja y corregirla contra la cuerda.
     gancho: { ancla, largo, angulo, omega }; omega es la velocidad angular en rad/s */

  function centroDe(cuerpo) {
    return { x: cuerpo.x + cuerpo.ancho / 2, y: cuerpo.y + cuerpo.alto / 2 };
  }

  /* El punto de enganche al que va el gancho. Solo por encima del centro y al
     alcance. Con `punto` (clic del ratón), el más cercano a ese punto; sin él,
     el más cercano por delante (o casi encima) en la dirección de la mirada */
  function buscarAncla(cuerpo, anclas, mirando, punto, cfg = CONFIG) {
    const centro = centroDe(cuerpo);
    let mejor = null;
    let mejorDistancia = Infinity;
    for (const ancla of anclas) {
      const haciaAnclaX = ancla.x - centro.x;
      const haciaAnclaY = ancla.y - centro.y;
      const estaEncima = haciaAnclaY <= -ALTURA_MINIMA_ANCLA;
      const distancia = Math.hypot(haciaAnclaX, haciaAnclaY);
      if (!estaEncima || distancia > cfg.alcanceGancho) continue;
      const quedaDetras = haciaAnclaX * mirando < -MARGEN_ANCLA_DETRAS;
      if (!punto && quedaDetras) continue;
      const criterio = punto ? Math.hypot(ancla.x - punto.x, ancla.y - punto.y) : distancia;
      if (criterio < mejorDistancia) {
        mejor = ancla;
        mejorDistancia = criterio;
      }
    }
    return mejor;
  }

  // Engancharse conserva la parte de la velocidad que es tangente a la cuerda
  function engancharse(cuerpo, ancla) {
    const centro = centroDe(cuerpo);
    const desdeAnclaX = centro.x - ancla.x;
    const desdeAnclaY = centro.y - ancla.y;
    // Mínimo de 1 px: un largo 0 dividiría por cero al calcular omega
    const largo = Math.max(1, Math.hypot(desdeAnclaX, desdeAnclaY));
    const angulo = Math.atan2(desdeAnclaX, desdeAnclaY);
    const velocidadTangente = cuerpo.vx * Math.cos(angulo) - cuerpo.vy * Math.sin(angulo);
    return { ancla, largo, angulo, omega: velocidadTangente / largo };
  }

  /* Un paso colgado. entrada: { eje, subir, bajar }. Devuelve el cuerpo y el
     gancho; el gancho es null si al balancearse se aterriza en una plataforma */
  function pasoColgado(cuerpo, gancho, entrada, plataformas, dt, cfg = CONFIG) {
    const nuevoGancho = { ...gancho };
    recogerOSoltarCuerda(nuevoGancho, entrada, dt, cfg);
    balancear(nuevoGancho, entrada.eje || 0, dt, cfg);

    const nuevo = { ...cuerpo, enSuelo: false, apoyo: null, tiempoAire: Infinity };
    const piesAntes = nuevo.y + nuevo.alto;
    colocarEnLaCuerda(nuevo, nuevoGancho);
    if (entrada.eje) nuevo.mirando = entrada.eje;

    const apoyo = nuevo.vy >= 0 ? buscarApoyo(nuevo, piesAntes, plataformas, cfg) : null;
    if (apoyo) {
      nuevo.y = apoyo.y - nuevo.alto;
      nuevo.vy = 0;
      nuevo.enSuelo = true;
      nuevo.apoyo = apoyo;
      nuevo.tiempoAire = 0;
      return { cuerpo: nuevo, gancho: null };
    }
    return { cuerpo: nuevo, gancho: nuevoGancho };
  }

  function recogerOSoltarCuerda(gancho, entrada, dt, cfg) {
    const cambio = cfg.recogerGancho * dt;
    if (entrada.subir) gancho.largo = Math.max(cfg.cuerdaMinima, gancho.largo - cambio);
    if (entrada.bajar) gancho.largo = Math.min(cfg.alcanceGancho, gancho.largo + cambio);
  }

  // La gravedad tira hacia la vertical y la dirección pulsada empuja en la tangente
  function balancear(gancho, eje, dt, cfg) {
    const tiraGravedad = -cfg.gravedad * Math.sin(gancho.angulo);
    const empujaJugador = eje * cfg.impulsoGancho * Math.cos(gancho.angulo);
    const aceleracionAngular = (tiraGravedad + empujaJugador) / gancho.largo;
    gancho.omega += aceleracionAngular * dt;
    gancho.angulo += gancho.omega * dt;
  }

  // Pone el centro del cuerpo en el extremo de la cuerda, con la velocidad tangente
  function colocarEnLaCuerda(cuerpo, gancho) {
    const seno = Math.sin(gancho.angulo);
    const coseno = Math.cos(gancho.angulo);
    cuerpo.x = gancho.ancla.x + gancho.largo * seno - cuerpo.ancho / 2;
    cuerpo.y = gancho.ancla.y + gancho.largo * coseno - cuerpo.alto / 2;
    cuerpo.vx = gancho.largo * gancho.omega * coseno;
    cuerpo.vy = -gancho.largo * gancho.omega * seno;
  }

  // Al soltar, el cuerpo sigue con la velocidad que llevaba: sin coyote ni salto guardado
  function soltarGancho(cuerpo) {
    return { ...cuerpo, enSuelo: false, apoyo: null, tiempoAire: Infinity, buffer: 0, cortado: true };
  }

  const api = { CONFIG, crearCuerpo, paso, proyectoDebajo, buscarAncla, engancharse, pasoColgado, soltarGancho };
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.ModoJuegoFisica = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
