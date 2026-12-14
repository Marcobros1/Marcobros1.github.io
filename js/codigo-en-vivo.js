(() => {
  "use strict";

  // "inicio" and "fin" are exact lines that delimit the block; "completo" takes the whole file
  const FRAGMENTOS = [
    {
      ruta: "core/src/brstm.c",
      repo: "https://github.com/Marcobros1/brloop",
      url: "https://raw.githubusercontent.com/Marcobros1/brloop/main/core/src/brstm.c",
      inicio: "static BrstmStatus parse_rstm_header(",
      fin: "}",
      pie: "Valida la cabecera de un fichero BRSTM antes de usarla: magia, orden de bytes y los límites de cada bloque. Nada del fichero se da por bueno sin comprobarlo.",
    },
    {
      ruta: "src/auth/staff.guard.ts",
      repo: "https://github.com/Marcobros1/api-fitval",
      url: "https://raw.githubusercontent.com/Marcobros1/api-fitval/main/src/auth/staff.guard.ts",
      completo: true,
      pie: "Guard de NestJS para las rutas de personal. Lee el rol desde la base de datos en cada petición, no desde el token: si el rol cambia, el efecto es inmediato.",
    },
    {
      ruta: "src/routes/listings.ts",
      repo: "https://github.com/Marcobros1/api-rastro",
      url: "https://raw.githubusercontent.com/Marcobros1/api-rastro/main/src/routes/listings.ts",
      inicio: 'router.get("/", async',
      fin: "});",
      pie: "Listado de anuncios con filtros construidos a mano. Ningún filtro viene de req.query tal cual: cada uno se valida, y un maxPrice mal formado responde 400.",
    },
    {
      ruta: "Assets/Scripts/MazeGenerator.cs",
      repo: "https://gitlab.com/marcobros70/randomazer",
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Frandomazer/repository/files/Assets%2FScripts%2FMazeGenerator.cs/raw?ref=main",
      inicio: "private void GenerateMaze(",
      fin: "    }",
      pie: "Generación del laberinto por backtracking: se recorre la cuadrícula derribando el muro entre celdas hasta visitarlas todas.",
    },
    {
      ruta: "Assets/Scripts/Weapons/Behaviours/AxeBehaviour.cs",
      repo: "https://gitlab.com/marcobros70/eternal-waves-of-realism",
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Feternal-waves-of-realism/repository/files/Assets%2FScripts%2FWeapons%2FBehaviours%2FAxeBehaviour.cs/raw?ref=main",
      completo: true,
      pie: "Trayectoria del hacha en parábola: la velocidad inicial sale del ángulo de lanzamiento, y la gravedad se multiplica por un valor del arma, definido como dato.",
    },
  ];

  const CLAVE = "codigo-fondo-v2";        // same key as the background, so fetched files are shared
  const TIEMPO_TECLEO = 22;
  const TIEMPO_PAUSA = 6000;
  const TIMEOUT_RED = 8000;
  const PAUSA_ENTRE = 300;
  const REINTENTO_MIN = 60000;
  const REINTENTO_MAX = 600000;
  const REINTENTOS_OTROS = 5;             // non-429 failures are only retried a few times

  const panel = document.querySelector(".codigo");
  if (!panel) return;

  const ruta = document.getElementById("codigo-ruta");
  const texto = document.querySelector("#codigo-texto code");
  const pie = document.getElementById("codigo-pie");
  const estado = document.getElementById("codigo-estado");
  const boton = document.querySelector(".codigo__pausa");
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");

  const listos = FRAGMENTOS.map(() => null);
  const intentos = FRAGMENTOS.map(() => 0);
  let pausado = false;
  let anterior = -1;
  let arrancado = false;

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

  function recortar(codigo, inicio, fin) {
    const lineas = codigo.replace(/\r/g, "").split("\n");
    const a = lineas.findIndex((l) => l.includes(inicio));
    if (a < 0) return null;
    const b = lineas.findIndex((l, k) => k > a && l === fin);
    if (b < 0) return null;
    return lineas.slice(a, b + 1).join("\n");
  }

  const pedidos = (window.__codigoPedidos = window.__codigoPedidos || new Map());

  function leer(url) {
    if (!pedidos.has(url)) {
      const pedido = pedir(url).catch((error) => {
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

  function desdeSesion() {
    try {
      return JSON.parse(sessionStorage.getItem(CLAVE) || "null");
    } catch {
      return null;
    }
  }

  function disponibles() {
    return listos.map((x, i) => (x ? { ...FRAGMENTOS[i], codigo: x.codigo } : null)).filter(Boolean);
  }

  function cabecera(f) {
    ruta.textContent = f.ruta;
    ruta.title = f.repo;
    pie.textContent = f.pie;
  }

  function mostrarFallo(f) {
    cabecera(f);
    texto.textContent = "";
    estado.hidden = false;
    estado.replaceChildren(
      "No se pudo leer este fichero ahora. Puedes verlo en ",
      Object.assign(document.createElement("a"), {
        href: f.repo,
        textContent: f.repo.replace("https://", ""),
        target: "_blank",
        rel: "noopener",
      }),
      ".",
    );
  }

  function escribir(codigo, alTerminar) {
    estado.hidden = true;
    if (quieto.matches) {
      texto.textContent = codigo;
      return;
    }
    let i = 0;
    const paso = () => {
      if (pausado) { setTimeout(paso, 200); return; }
      texto.textContent = codigo.slice(0, i);
      i++;
      if (i <= codigo.length) {
        setTimeout(paso, TIEMPO_TECLEO);
      } else {
        setTimeout(alTerminar, TIEMPO_PAUSA);
      }
    };
    paso();
  }

  function elegir(lista) {
    if (lista.length === 1) return 0;
    let i;
    do { i = Math.floor(Math.random() * lista.length); } while (i === anterior);
    anterior = i;
    return i;
  }

  function siguiente() {
    const lista = disponibles();
    if (!lista.length) {
      setTimeout(siguiente, 3000);
      return;
    }
    const f = lista[elegir(lista)];
    cabecera(f);
    escribir(f.codigo, siguiente);
  }

  function publicar() {
    if (!disponibles().length) return;
    if (!arrancado) {
      arrancado = true;
      if (quieto.matches) {
        const f = disponibles()[0];
        cabecera(f);
        escribir(f.codigo, () => {});
        boton.hidden = true;
        return;
      }
      siguiente();
    }
  }

  // A 429 (rate limit) takes the snippet out of rotation until the repo answers again
  async function traer(i) {
    const f = FRAGMENTOS[i];
    try {
      const bruto = await leer(f.url);
      const bloque = f.completo ? bruto : recortar(bruto, f.inicio, f.fin);
      if (!bloque) throw new Error("marcador no encontrado");
      listos[i] = { codigo: quitarComentarios(bloque) };
      intentos[i] = 0;
      guardarSesion();
    } catch (error) {
      listos[i] = null;
      intentos[i] += 1;
      if (error.status === 429 || intentos[i] <= REINTENTOS_OTROS) {
        const espera = Math.min(REINTENTO_MIN * intentos[i], REINTENTO_MAX);
        setTimeout(() => traer(i), espera);
      }
    }
    publicar();
    if (!arrancado && !disponibles().length && i === FRAGMENTOS.length - 1) {
      mostrarFallo(FRAGMENTOS[0]);
      boton.disabled = true;
    }
  }

  function guardarSesion() {
    try {
      const porFuente = listos.map((x) => (x ? x.codigo.split("\n") : null));
      sessionStorage.setItem(CLAVE, JSON.stringify(porFuente));
    } catch {
      // No session storage: the panel works the same, without a cache
    }
  }

  boton.addEventListener("click", () => {
    pausado = !pausado;
    boton.setAttribute("aria-pressed", String(pausado));
    boton.textContent = pausado ? "Reanudar" : "Pausar";
  });

  const guardadas = desdeSesion();
  if (Array.isArray(guardadas)) {
    guardadas.forEach((lineas, i) => {
      if (lineas) listos[i] = { codigo: lineas.join("\n") };
    });
  }
  if (disponibles().length) publicar();

  FRAGMENTOS.forEach((_, i) => {
    if (!listos[i]) setTimeout(() => traer(i), i * PAUSA_ENTRE);
  });
})();
