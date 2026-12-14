(() => {
  "use strict";

  // "start" and "end" are exact lines that delimit the block; "whole" takes the whole file
  const SNIPPETS = [
    {
      path: "core/src/brstm.c",
      repo: "https://github.com/Marcobros1/brloop",
      url: "https://raw.githubusercontent.com/Marcobros1/brloop/main/core/src/brstm.c",
      start: "static BrstmStatus parse_rstm_header(",
      end: "}",
      caption: "Valida la cabecera de un fichero BRSTM antes de usarla: magia, orden de bytes y los límites de cada bloque. Nada del fichero se da por bueno sin comprobarlo.",
    },
    {
      path: "src/auth/staff.guard.ts",
      repo: "https://github.com/Marcobros1/api-fitval",
      url: "https://raw.githubusercontent.com/Marcobros1/api-fitval/main/src/auth/staff.guard.ts",
      whole: true,
      caption: "Guard de NestJS para las rutas de personal. Lee el rol desde la base de datos en cada petición, no desde el token: si el rol cambia, el efecto es inmediato.",
    },
    {
      path: "src/routes/listings.ts",
      repo: "https://github.com/Marcobros1/api-rastro",
      url: "https://raw.githubusercontent.com/Marcobros1/api-rastro/main/src/routes/listings.ts",
      start: 'router.get("/", async',
      end: "});",
      caption: "Listado de anuncios con filtros construidos a mano. Ningún filtro viene de req.query tal cual: cada uno se valida, y un maxPrice mal formado responde 400.",
    },
    {
      path: "Assets/Scripts/MazeGenerator.cs",
      repo: "https://gitlab.com/marcobros70/randomazer",
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Frandomazer/repository/files/Assets%2FScripts%2FMazeGenerator.cs/raw?ref=main",
      start: "private void GenerateMaze(",
      end: "    }",
      caption: "Generación del laberinto por backtracking: se recorre la cuadrícula derribando el muro entre celdas hasta visitarlas todas.",
    },
    {
      path: "Assets/Scripts/Weapons/Behaviours/AxeBehaviour.cs",
      repo: "https://gitlab.com/marcobros70/eternal-waves-of-realism",
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Feternal-waves-of-realism/repository/files/Assets%2FScripts%2FWeapons%2FBehaviours%2FAxeBehaviour.cs/raw?ref=main",
      whole: true,
      caption: "Trayectoria del hacha en parábola: la velocidad inicial sale del ángulo de lanzamiento, y la gravedad se multiplica por un valor del arma, definido como dato.",
    },
  ];

  const CACHE_KEY = "code-background-v2";   // same key as the background, so fetched files are shared
  const TYPING_DELAY = 22;
  const PAUSE_AFTER = 6000;
  const NETWORK_TIMEOUT = 8000;
  const STAGGER = 300;
  const RETRY_MIN = 60000;
  const RETRY_MAX = 600000;
  const OTHER_RETRIES = 5;                  // non-429 failures are only retried a few times

  const panel = document.querySelector(".live-code");
  if (!panel) return;

  const pathLabel = document.getElementById("live-code-path");
  const codeText = document.querySelector("#live-code-text code");
  const captionText = document.getElementById("live-code-caption");
  const statusText = document.getElementById("live-code-status");
  const pauseButton = document.querySelector(".live-code__pause");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const ready = SNIPPETS.map(() => null);
  const attempts = SNIPPETS.map(() => 0);
  let paused = false;
  let previous = -1;
  let started = false;

  function stripComments(code) {
    let output = "";
    let i = 0;
    const n = code.length;
    while (i < n) {
      const c = code[i];
      const d = code[i + 1];
      if (c === "/" && d === "/") {
        while (i < n && code[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && d === "*") {
        i += 2;
        while (i < n && !(code[i] === "*" && code[i + 1] === "/")) i++;
        i += 2;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        output += c;
        i++;
        while (i < n && code[i] !== c) {
          if (code[i] === "\\") { output += code[i]; i++; }
          output += code[i];
          i++;
        }
        output += c;
        i++;
        continue;
      }
      output += c;
      i++;
    }
    return output
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+$/, ""))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\n+|\n+$/g, "");
  }

  function extract(code, start, end) {
    const lines = code.replace(/\r/g, "").split("\n");
    const a = lines.findIndex((l) => l.includes(start));
    if (a < 0) return null;
    const b = lines.findIndex((l, k) => k > a && l === end);
    if (b < 0) return null;
    return lines.slice(a, b + 1).join("\n");
  }

  const requests = (window.__codeRequests = window.__codeRequests || new Map());

  function read(url) {
    if (!requests.has(url)) {
      const request = fetchText(url).catch((error) => {
        requests.delete(url);
        throw error;
      });
      requests.set(url, request);
    }
    return requests.get(url);
  }

  async function fetchText(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  function loadSession() {
    try {
      return JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
    } catch {
      return null;
    }
  }

  function available() {
    return ready.map((x, i) => (x ? { ...SNIPPETS[i], code: x.code } : null)).filter(Boolean);
  }

  function showHeader(snippet) {
    pathLabel.textContent = snippet.path;
    pathLabel.title = snippet.repo;
    captionText.textContent = snippet.caption;
  }

  function showFailure(snippet) {
    showHeader(snippet);
    codeText.textContent = "";
    statusText.hidden = false;
    statusText.replaceChildren(
      "No se pudo leer este fichero ahora. Puedes verlo en ",
      Object.assign(document.createElement("a"), {
        href: snippet.repo,
        textContent: snippet.repo.replace("https://", ""),
        target: "_blank",
        rel: "noopener",
      }),
      ".",
    );
  }

  function type(code, onDone) {
    statusText.hidden = true;
    if (reducedMotion.matches) {
      codeText.textContent = code;
      return;
    }
    let i = 0;
    const step = () => {
      if (paused) { setTimeout(step, 200); return; }
      codeText.textContent = code.slice(0, i);
      i++;
      if (i <= code.length) {
        setTimeout(step, TYPING_DELAY);
      } else {
        setTimeout(onDone, PAUSE_AFTER);
      }
    };
    step();
  }

  function pick(list) {
    if (list.length === 1) return 0;
    let i;
    do { i = Math.floor(Math.random() * list.length); } while (i === previous);
    previous = i;
    return i;
  }

  function next() {
    const list = available();
    if (!list.length) {
      setTimeout(next, 3000);
      return;
    }
    const snippet = list[pick(list)];
    showHeader(snippet);
    type(snippet.code, next);
  }

  function publish() {
    if (!available().length) return;
    if (!started) {
      started = true;
      if (reducedMotion.matches) {
        const snippet = available()[0];
        showHeader(snippet);
        type(snippet.code, () => {});
        pauseButton.hidden = true;
        return;
      }
      next();
    }
  }

  // A 429 (rate limit) takes the snippet out of rotation until the repo answers again
  async function load(i) {
    const snippet = SNIPPETS[i];
    try {
      const raw = await read(snippet.url);
      const block = snippet.whole ? raw : extract(raw, snippet.start, snippet.end);
      if (!block) throw new Error("marker not found");
      ready[i] = { code: stripComments(block) };
      attempts[i] = 0;
      saveSession();
    } catch (error) {
      ready[i] = null;
      attempts[i] += 1;
      if (error.status === 429 || attempts[i] <= OTHER_RETRIES) {
        const wait = Math.min(RETRY_MIN * attempts[i], RETRY_MAX);
        setTimeout(() => load(i), wait);
      }
    }
    publish();
    if (!started && !available().length && i === SNIPPETS.length - 1) {
      showFailure(SNIPPETS[0]);
      pauseButton.disabled = true;
    }
  }

  function saveSession() {
    try {
      const linesBySource = ready.map((x) => (x ? x.code.split("\n") : null));
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(linesBySource));
    } catch {
      // No session storage: the panel works the same, without a cache
    }
  }

  pauseButton.addEventListener("click", () => {
    paused = !paused;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? "Reanudar" : "Pausar";
  });

  const saved = loadSession();
  if (Array.isArray(saved)) {
    saved.forEach((lines, i) => {
      if (lines) ready[i] = { code: lines.join("\n") };
    });
  }
  if (available().length) publish();

  SNIPPETS.forEach((_, i) => {
    if (!ready[i]) setTimeout(() => load(i), i * STAGGER);
  });
})();
