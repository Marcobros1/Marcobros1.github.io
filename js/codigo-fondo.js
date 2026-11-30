/* ============================================================
   Código de fondo: líneas de fragmentos reales que cruzan la página,
   detrás del contenido y muy tenues. Se leen en directo de los repos
   públicos y se guardan en la sesión.
   Si un repo responde 429 (límite de peticiones), sus líneas salen del
   fondo y se vuelven a pedir más tarde; cuando responde, vuelven a entrar.
   ============================================================ */
(() => {
  "use strict";

  // Cada fuente: de dónde se lee y qué bloque se toma.
  // "inicio" y "fin" son líneas exactas que delimitan el bloque; "completo" toma el fichero entero.
  const FUENTES = [
    {
      url: "https://raw.githubusercontent.com/Marcobros1/brloop/main/core/src/brstm.c",
      inicio: "static BrstmStatus parse_rstm_header(",
      fin: "}",
    },
    {
      url: "https://raw.githubusercontent.com/Marcobros1/api-fitval/main/src/auth/staff.guard.ts",
      completo: true,
    },
    {
      url: "https://raw.githubusercontent.com/Marcobros1/api-rastro/main/src/routes/listings.ts",
      inicio: 'router.get("/", async',
      fin: "});",
    },
    {
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Frandomazer/repository/files/Assets%2FScripts%2FMazeGenerator.cs/raw?ref=main",
      inicio: "private void GenerateMaze(",
      fin: "    }",
    },
    {
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Feternal-waves-of-realism/repository/files/Assets%2FScripts%2FWeapons%2FBehaviours%2FAxeBehaviour.cs/raw?ref=main",
      completo: true,
    },
  ];

  const CLAVE = "codigo-fondo-v2";
  const LINEAS_VISIBLES = 9;
  const VELOCIDAD = 42;           // píxeles por segundo
  const TIMEOUT_RED = 8000;       // ms antes de dar una petición por fallida
  const PAUSA_ENTRE = 300;        // ms entre el arranque de un fichero y el siguiente
  const REINTENTO_MIN = 60000;    // ms antes de volver a pedir un fichero que falló
  const REINTENTO_MAX = 600000;   // tope de espera entre reintentos
  const REINTENTOS_OTROS = 5;     // fallos que no son 429 se reintentan solo unas veces

  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mezclar = (lista) =>
    lista
      .map((l) => ({ l, k: Math.random() }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.l);

  // Líneas de cada fichero, o null mientras no está disponible (429 u otro fallo)
  const porFuente = FUENTES.map(() => null);
  const intentos = FUENTES.map(() => 0);
  let montada = false;
  let actualizar = () => {};

  /* ----- Quitar comentarios respetando cadenas y plantillas ----- */
  function quitarComentarios(codigo) {
    let salida = "";
    let i = 0;
    const n = codigo.length;
    while (i < n) {
      const c = codigo[i];
      const d = codigo[i + 1];
      if (c === "/" && d === "/") {
        while (i < n && codigo[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && d === "*") {
        i += 2;
        while (i < n && !(codigo[i] === "*" && codigo[i + 1] === "/")) i++;
        i += 2;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        salida += c;
        i++;
        while (i < n && codigo[i] !== c) {
          if (codigo[i] === "\\") { salida += codigo[i]; i++; }
          salida += codigo[i];
          i++;
        }
        salida += c;
        i++;
        continue;
      }
      salida += c;
      i++;
    }
    return salida
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+$/, ""))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\n+|\n+$/g, "");
  }

  /* ----- Recortar el bloque entre el marcador de inicio y el de fin ----- */
  function recortar(codigo, inicio, fin) {
    const lineas = codigo.replace(/\r/g, "").split("\n");
    const a = lineas.findIndex((l) => l.includes(inicio));
    if (a < 0) return null;
    const b = lineas.findIndex((l, k) => k > a && l === fin);
    if (b < 0) return null;
    return lineas.slice(a, b + 1).join("\n");
  }

  /* ----- Un solo pedido por URL en la página, aunque lo usen varios scripts ----- */
  const pedidos = (window.__codigoPedidos = window.__codigoPedidos || new Map());

  function leer(url) {
    if (!pedidos.has(url)) {
      const pedido = pedir(url).catch((error) => {
        // El fallo no se queda guardado: el siguiente intento vuelve a pedirlo
        pedidos.delete(url);
        throw error;
      });
      pedidos.set(url, pedido);
    }
    return pedidos.get(url);
  }

  async function pedir(url) {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), TIMEOUT_RED);
    try {
      const respuesta = await fetch(url, { signal: control.signal, cache: "no-store" });
      if (!respuesta.ok) {
        const error = new Error(`HTTP ${respuesta.status}`);
        error.status = respuesta.status;
        throw error;
      }
      return await respuesta.text();
    } finally {
      clearTimeout(reloj);
    }
  }

  /* ----- Sesión: lo ya leído no se vuelve a pedir en la página siguiente ----- */
  function desdeSesion() {
    try {
      return JSON.parse(sessionStorage.getItem(CLAVE) || "null");
    } catch {
      return null;
    }
  }

  function guardarSesion() {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(porFuente));
    } catch {
      // Sin sesión disponible el fondo funciona igual, sin caché
    }
  }

  /* ----- Líneas disponibles ahora mismo ----- */
  function lineasDisponibles() {
    return porFuente.filter(Boolean).flat().filter((l) => l.trim().length > 6);
  }

  /* ----- Se llama cada vez que un fichero entra o sale del fondo ----- */
  function publicar() {
    const lineas = lineasDisponibles();
    if (!montada) {
      if (lineas.length) {
        montada = true;
        iniciar(lineas);
      }
    } else {
      actualizar(lineas);
    }
    guardarSesion();
  }

  /* ----- Pedir un fichero; si falla, sale del fondo y se programa otro intento ----- */
  async function traer(i) {
    const f = FUENTES[i];
    try {
      const bruto = await leer(f.url);
      const bloque = f.completo ? bruto : recortar(bruto, f.inicio, f.fin);
      if (!bloque) throw new Error("marcador no encontrado");
      porFuente[i] = quitarComentarios(bloque).split("\n");
      intentos[i] = 0;
    } catch (error) {
      porFuente[i] = null;
      programarReintento(i, error);
    }
    publicar();
  }

  // Con 429 se reintenta siempre, con esperas que crecen hasta el tope.
  // Otros fallos (red, marcador que no aparece) se reintentan unas pocas veces.
  function programarReintento(i, error) {
    intentos[i] += 1;
    if (error.status !== 429 && intentos[i] > REINTENTOS_OTROS) return;
    const espera = Math.min(REINTENTO_MIN * intentos[i], REINTENTO_MAX);
    setTimeout(() => traer(i), espera);
  }

  /* ----- Arranque: primero lo que ya está en la sesión, después lo que falta ----- */
  function arrancarFuentes() {
    const guardadas = desdeSesion();
    if (Array.isArray(guardadas)) {
      guardadas.forEach((lineas, i) => {
        if (lineas) porFuente[i] = lineas;
      });
    }
    if (lineasDisponibles().length) publicar();

    FUENTES.forEach((_, i) => {
      if (!porFuente[i]) setTimeout(() => traer(i), i * PAUSA_ENTRE);
    });
  }

  /* ----- Montar la capa de fondo ----- */
  function montarCapa() {
    const capa = document.createElement("div");
    capa.className = "codigo-fondo";
    capa.setAttribute("aria-hidden", "true");
    document.body.prepend(capa);
    return capa;
  }

  function iniciar(lineas) {
    const capa = montarCapa();
    const filas = [];

    for (let i = 0; i < LINEAS_VISIBLES; i++) {
      const fila = document.createElement("p");
      fila.className = "codigo-fondo__fila";
      fila.style.setProperty("--fila", String(i));
      capa.append(fila);
      filas.push(fila);
    }

    // Cada fila toma una línea distinta, en orden aleatorio. La lista se
    // actualiza cuando un fichero entra o sale del fondo
    let elegidas = mezclar(lineas);
    let siguiente = 0;
    const tomar = () => {
      if (!elegidas.length) return "";
      const texto = elegidas[siguiente % elegidas.length];
      siguiente++;
      return texto;
    };
    actualizar = (nuevas) => {
      elegidas = mezclar(nuevas);
    };

    filas.forEach((fila) => {
      fila.textContent = tomar();
    });

    if (quieto.matches) {
      return; // reducir movimiento: líneas estáticas, sin desplazamiento
    }

    // Desplazamiento continuo; cuando una fila sale por la izquierda,
    // vuelve a entrar por la derecha con una línea nueva
    let ultimo = performance.now();
    let activo = true;
    const posiciones = filas.map(() => 0);

    function paso(ahora) {
      if (!activo) return;
      const dt = (ahora - ultimo) / 1000;
      ultimo = ahora;
      const ancho = window.innerWidth;

      filas.forEach((fila, i) => {
        posiciones[i] -= VELOCIDAD * dt;
        const anchoFila = fila.offsetWidth || 1;
        if (posiciones[i] < -anchoFila) {
          posiciones[i] = ancho;
          fila.textContent = tomar();
        }
        fila.style.transform = `translate3d(${posiciones[i]}px, 0, 0)`;
      });

      requestAnimationFrame(paso);
    }

    // Lo que no se ve no gasta: se para si la pestaña queda oculta
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        activo = false;
      } else if (!activo) {
        activo = true;
        ultimo = performance.now();
        requestAnimationFrame(paso);
      }
    });

    // Fila inicial repartida por la pantalla para que no empiece todo junto
    filas.forEach((fila, i) => {
      posiciones[i] = window.innerWidth * (i / filas.length);
    });
    requestAnimationFrame(paso);
  }

  // En pantallas estrechas el texto ocupa todo el ancho: no se pide ni se monta nada
  if (!window.matchMedia("(max-width: 560px)").matches) {
    arrancarFuentes();
  }
})();
