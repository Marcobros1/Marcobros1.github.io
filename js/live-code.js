(() => {
  "use strict";

  // Keyed by the ids in js/code-source.js, which also holds the URLs
  const SNIPPETS = {
    "brloop": {
      path: "core/src/brstm.c",
      repo: "https://github.com/Marcobros1/brloop",
      caption: "Valida la cabecera de un fichero BRSTM antes de usarla: magia, orden de bytes y los límites de cada bloque. Nada del fichero se da por bueno sin comprobarlo.",
    },
    "api-fitval": {
      path: "src/auth/staff.guard.ts",
      repo: "https://github.com/Marcobros1/api-fitval",
      caption: "Guard de NestJS para las rutas de personal. Lee el rol desde la base de datos en cada petición, no desde el token: si el rol cambia, el efecto es inmediato.",
    },
    "api-rastro": {
      path: "src/routes/listings.ts",
      repo: "https://github.com/Marcobros1/api-rastro",
      caption: "Listado de anuncios con filtros construidos a mano. Ningún filtro viene de req.query tal cual: cada uno se valida, y un maxPrice mal formado responde 400.",
    },
    "randomazer": {
      path: "Assets/Scripts/MazeGenerator.cs",
      repo: "https://gitlab.com/marcobros70/randomazer",
      caption: "Generación del laberinto por backtracking: se recorre la cuadrícula derribando el muro entre celdas hasta visitarlas todas.",
    },
    "eternal-waves": {
      path: "Assets/Scripts/Weapons/Behaviours/AxeBehaviour.cs",
      repo: "https://gitlab.com/marcobros70/eternal-waves-of-realism",
      caption: "Trayectoria del hacha en parábola: la velocidad inicial sale del ángulo de lanzamiento, y la gravedad se multiplica por un valor del arma, definido como dato.",
    },
  };

  const TYPING_DELAY = 22;
  const PAUSE_AFTER = 6000;

  const panel = document.querySelector(".live-code");
  if (!panel) return;

  const pathLabel = document.getElementById("live-code-path");
  const codeText = document.querySelector("#live-code-text code");
  const captionText = document.getElementById("live-code-caption");
  const statusText = document.getElementById("live-code-status");
  const pauseButton = document.querySelector(".live-code__pause");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let ready = [];
  let paused = false;
  let previous = -1;
  let started = false;

  const available = () => ready.map((x) => ({ ...SNIPPETS[x.id], code: x.code }));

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

  function publish(list, failed) {
    ready = list.filter((x) => SNIPPETS[x.id]);
    if (started) return;
    if (!ready.length) {
      if (failed) {
        showFailure(Object.values(SNIPPETS)[0]);
        pauseButton.disabled = true;
      }
      return;
    }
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

  pauseButton.addEventListener("click", () => {
    paused = !paused;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? "Reanudar" : "Pausar";
  });

  window.CodeSource.subscribe(publish);
})();
