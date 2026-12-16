(() => {
  "use strict";

  // Sub-pixel scroll positions on zoomed or high-density screens never land exactly on the end
  const BOTTOM_TOLERANCE = 2;

  function isAtBottom({ scrollTop, clientHeight, scrollHeight }) {
    return scrollTop + clientHeight >= scrollHeight - BOTTOM_TOLERANCE;
  }

  // Only the visitor moves the window up, so an upward move stops the following until they are back at the end
  function keepsFollowing({ following, previousTop, scrollTop, clientHeight, scrollHeight }) {
    if (isAtBottom({ scrollTop, clientHeight, scrollHeight })) return true;
    if (scrollTop < previousTop) return false;
    return following;
  }

  const UPWARD_KEYS = ["ArrowUp", "PageUp", "Home"];

  // Read from the gesture itself: the scroll it causes can arrive after the next typed letter has moved the window
  function asksToScrollUp(event) {
    if (event.type === "wheel") return event.deltaY < 0;
    if (event.type === "keydown") return UPWARD_KEYS.includes(event.key);
    return false;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { asksToScrollUp, isAtBottom, keepsFollowing };
  }
  if (typeof document === "undefined") return;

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
  const codeWindow = document.getElementById("live-code-text");
  const codeText = codeWindow.querySelector("code");
  const captionText = document.getElementById("live-code-caption");
  const statusText = document.getElementById("live-code-status");
  const pauseButton = document.querySelector(".live-code__pause");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Every caption sits invisible in the same grid cell, so the caption is always as tall as the longest one
  const captionCurrent = Object.assign(document.createElement("span"), { className: "live-code__caption-current" });
  const captionSizers = Object.values(SNIPPETS).map((snippet) => {
    const sizer = Object.assign(document.createElement("span"), {
      className: "live-code__caption-sizer",
      textContent: snippet.caption,
    });
    sizer.setAttribute("aria-hidden", "true");
    return sizer;
  });
  captionText.replaceChildren(...captionSizers, captionCurrent);

  let ready = [];
  let paused = false;
  let previousIndex = -1;
  let started = false;
  let following = true;
  let previousTop = 0;

  const available = () => ready.map((source) => ({ ...SNIPPETS[source.id], code: source.code }));

  function showHeader(snippet) {
    pathLabel.textContent = snippet.path;
    pathLabel.title = `${snippet.path} (${snippet.repo})`;
    captionCurrent.textContent = snippet.caption;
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

  function moveWindowTo(top) {
    codeWindow.scrollTop = top;
    previousTop = codeWindow.scrollTop;
  }

  // Scrolls only the code window, never the page, so the visitor's place in the page stays put
  function followTyping() {
    if (following) moveWindowTo(codeWindow.scrollHeight);
  }

  codeWindow.addEventListener("scroll", () => {
    following = keepsFollowing({
      following,
      previousTop,
      scrollTop: codeWindow.scrollTop,
      clientHeight: codeWindow.clientHeight,
      scrollHeight: codeWindow.scrollHeight,
    });
    previousTop = codeWindow.scrollTop;
  }, { passive: true });

  const stopOnUpwardGesture = (event) => {
    if (asksToScrollUp(event)) following = false;
  };
  codeWindow.addEventListener("wheel", stopOnUpwardGesture, { passive: true });
  codeWindow.addEventListener("keydown", stopOnUpwardGesture);
  // A finger on the window holds it still; lifted at the bottom, the following resumes
  codeWindow.addEventListener("touchstart", () => { following = false; }, { passive: true });
  codeWindow.addEventListener("touchend", () => { if (isAtBottom(codeWindow)) following = true; }, { passive: true });

  function startSnippet(code) {
    statusText.hidden = true;
    codeText.textContent = "";
    following = true;
    moveWindowTo(0);
    if (reducedMotion.matches) codeText.textContent = code;
  }

  function type(code, onDone) {
    startSnippet(code);
    if (reducedMotion.matches) return;
    let typedLength = 0;
    const step = () => {
      if (paused) { setTimeout(step, 200); return; }
      codeText.textContent = code.slice(0, typedLength);
      followTyping();
      typedLength++;
      if (typedLength <= code.length) {
        setTimeout(step, TYPING_DELAY);
      } else {
        setTimeout(onDone, PAUSE_AFTER);
      }
    };
    step();
  }

  function pick(list) {
    if (list.length === 1) return 0;
    let index;
    do { index = Math.floor(Math.random() * list.length); } while (index === previousIndex);
    previousIndex = index;
    return index;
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
    ready = list.filter((source) => SNIPPETS[source.id]);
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
