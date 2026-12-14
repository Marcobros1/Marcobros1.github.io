(function (raiz) {
  "use strict";

  // Units are px and seconds, and y grows downward. Functions return a new body instead of mutating it.

  const CONFIG = {
    gravedad: 2400,
    caidaMaxima: 1100,
    salto: 900,            // about 170 px high with the button held
    corteSalto: 0.45,      // vertical speed multiplier when released while rising
    velocidad: 340,
    aceleracion: 2600,
    aceleracionAire: 1600,
    frenado: 3000,
    coyote: 0.1,           // s after leaving an edge in which a jump still works
    buffer: 0.12,          // s that a press made before landing is remembered
    margenApoyo: 6,        // px: platforms that rise slightly with the scroll do not drop the player
    alcanceGancho: 380,
    impulsoGancho: 900,
    recogerGancho: 260,
    cuerdaMinima: 90,
  };

  const ALTURA_MINIMA_ANCLA = 10;
  const MARGEN_ANCLA_DETRAS = 60;
  // Platforms are measured with decimals, so heights closer than this are equal
  const MISMA_ALTURA = 1;

  // tiempoAire starts at Infinity, so a body spawned mid-air gets no coyote time
  function crearCuerpo({ x, y, ancho, alto }) {
    return {
      x, y, ancho, alto,
      vx: 0, vy: 0,
      enSuelo: false,
      tiempoAire: Infinity,
      buffer: 0,
      saltoAntes: false,
      cortado: false,
      apoyo: null,
      atravesarY: null,
    };
  }

  // Platforms are compared by edge height, not by reference: the browser re-measures them as new objects every frame
  function paso(cuerpo, entrada, plataformas, dt, cfg = CONFIG) {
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

  // Only on press, not hold, or it would drop through every platform at once. The ground is solid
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

  function acelerarEnHorizontal(cuerpo, eje, dt, cfg) {
    const agarre = agarreHorizontal(cuerpo, eje, cfg);
    cuerpo.vx = acercar(cuerpo.vx, eje * cfg.velocidad, agarre * dt);
  }

  function agarreHorizontal(cuerpo, eje, cfg) {
    if (eje === 0) return cfg.frenado;
    if (cuerpo.enSuelo) return cfg.aceleracion;
    return cfg.aceleracionAire;
  }

  function acercar(valor, objetivo, cantidad) {
    if (valor < objetivo) return Math.min(valor + cantidad, objetivo);
    return Math.max(valor - cantidad, objetivo);
  }

  function saltar(cuerpo, salto, dt, cfg) {
    // Jump buffer: only the press (not holding) loads the jump, and it expires after cfg.buffer seconds
    const pulsado = salto && !cuerpo.saltoAntes;
    cuerpo.saltoAntes = salto;
    cuerpo.buffer = pulsado ? cfg.buffer : Math.max(0, cuerpo.buffer - dt);

    // Coyote time. tiempoAire goes to Infinity on jump, so it cannot jump twice
    const puedeSaltar = cuerpo.enSuelo || cuerpo.tiempoAire < cfg.coyote;
    if (cuerpo.buffer > 0 && puedeSaltar) {
      cuerpo.vy = -cfg.salto;
      cuerpo.enSuelo = false;
      cuerpo.tiempoAire = Infinity;
      cuerpo.buffer = 0;
      cuerpo.cortado = false;
    }

    // Variable jump: releasing while rising cuts the speed once
    const subiendo = cuerpo.vy < 0;
    if (!salto && subiendo && !cuerpo.cortado) {
      cuerpo.vy *= cfg.corteSalto;
      cuerpo.cortado = true;
    }
  }

  function velocidadDeLaCinta(cuerpo) {
    const sobreCinta = cuerpo.enSuelo && cuerpo.apoyo && cuerpo.apoyo.cinta;
    return sobreCinta ? cuerpo.apoyo.cinta : 0;
  }

  // Compare the feet before and after the step, so a fast fall cannot tunnel through a platform. The highest one wins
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

  // Pendulum with the angle as state: 0 hangs vertically, positive is to the right.
  // Semi-implicit Euler on the angle conserves energy far better than correcting the box against the rope.

  function centroDe(cuerpo) {
    return { x: cuerpo.x + cuerpo.ancho / 2, y: cuerpo.y + cuerpo.alto / 2 };
  }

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

  // Hooking keeps only the velocity component tangent to the rope
  function engancharse(cuerpo, ancla) {
    const centro = centroDe(cuerpo);
    const desdeAnclaX = centro.x - ancla.x;
    const desdeAnclaY = centro.y - ancla.y;
    // At least 1 px: a zero length would divide by zero when computing omega
    const largo = Math.max(1, Math.hypot(desdeAnclaX, desdeAnclaY));
    const angulo = Math.atan2(desdeAnclaX, desdeAnclaY);
    const velocidadTangente = cuerpo.vx * Math.cos(angulo) - cuerpo.vy * Math.sin(angulo);
    return { ancla, largo, angulo, omega: velocidadTangente / largo };
  }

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

  // Gravity pulls towards the vertical and the input pushes along the tangent
  function balancear(gancho, eje, dt, cfg) {
    const tiraGravedad = -cfg.gravedad * Math.sin(gancho.angulo);
    const empujaJugador = eje * cfg.impulsoGancho * Math.cos(gancho.angulo);
    const aceleracionAngular = (tiraGravedad + empujaJugador) / gancho.largo;
    gancho.omega += aceleracionAngular * dt;
    gancho.angulo += gancho.omega * dt;
  }

  function colocarEnLaCuerda(cuerpo, gancho) {
    const seno = Math.sin(gancho.angulo);
    const coseno = Math.cos(gancho.angulo);
    cuerpo.x = gancho.ancla.x + gancho.largo * seno - cuerpo.ancho / 2;
    cuerpo.y = gancho.ancla.y + gancho.largo * coseno - cuerpo.alto / 2;
    cuerpo.vx = gancho.largo * gancho.omega * coseno;
    cuerpo.vy = -gancho.largo * gancho.omega * seno;
  }

  function soltarGancho(cuerpo) {
    return { ...cuerpo, enSuelo: false, apoyo: null, tiempoAire: Infinity, buffer: 0, cortado: true };
  }

  const api = { CONFIG, crearCuerpo, paso, proyectoDebajo, buscarAncla, engancharse, pasoColgado, soltarGancho };
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.ModoJuegoFisica = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
