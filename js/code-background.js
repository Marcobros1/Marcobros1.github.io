(() => {
  "use strict";

  // "start" and "end" are exact lines that delimit the block; "whole" takes the whole file
  const SOURCES = [
    {
      url: "https://raw.githubusercontent.com/Marcobros1/brloop/main/core/src/brstm.c",
      start: "static BrstmStatus parse_rstm_header(",
      end: "}",
    },
    {
      url: "https://raw.githubusercontent.com/Marcobros1/api-fitval/main/src/auth/staff.guard.ts",
      whole: true,
    },
    {
      url: "https://raw.githubusercontent.com/Marcobros1/api-rastro/main/src/routes/listings.ts",
      start: 'router.get("/", async',
      end: "});",
    },
    {
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Frandomazer/repository/files/Assets%2FScripts%2FMazeGenerator.cs/raw?ref=main",
      start: "private void GenerateMaze(",
      end: "    }",
    },
    {
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Feternal-waves-of-realism/repository/files/Assets%2FScripts%2FWeapons%2FBehaviours%2FAxeBehaviour.cs/raw?ref=main",
      whole: true,
    },
  ];

  const CACHE_KEY = "code-background-v2";
  const VISIBLE_ROWS = 9;
  const SPEED = 42;
  const NETWORK_TIMEOUT = 8000;
  const STAGGER = 300;
  const RETRY_MIN = 60000;
  const RETRY_MAX = 600000;
  const OTHER_RETRIES = 5;     // non-429 failures are only retried a few times

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const shuffle = (list) =>
    list
      .map((l) => ({ l, k: Math.random() }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.l);

  const linesBySource = SOURCES.map(() => null);
  const attempts = SOURCES.map(() => 0);
  let mounted = false;
  let update = () => {};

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
        // Do not keep the failed promise: the next attempt fetches again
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

  function saveSession() {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(linesBySource));
    } catch {
      // No session storage: the background works the same, without a cache
    }
  }

  function availableLines() {
    return linesBySource.filter(Boolean).flat().filter((l) => l.trim().length > 6);
  }

  function publish() {
    const lines = availableLines();
    if (!mounted) {
      if (lines.length) {
        mounted = true;
        start(lines);
      }
    } else {
      update(lines);
    }
    saveSession();
  }

  async function load(i) {
    const source = SOURCES[i];
    try {
      const raw = await read(source.url);
      const block = source.whole ? raw : extract(raw, source.start, source.end);
      if (!block) throw new Error("marker not found");
      linesBySource[i] = stripComments(block).split("\n");
      attempts[i] = 0;
    } catch (error) {
      linesBySource[i] = null;
      scheduleRetry(i, error);
    }
    publish();
  }

  // On 429 retry forever with growing waits up to the cap; other failures only a few times
  function scheduleRetry(i, error) {
    attempts[i] += 1;
    if (error.status !== 429 && attempts[i] > OTHER_RETRIES) return;
    const wait = Math.min(RETRY_MIN * attempts[i], RETRY_MAX);
    setTimeout(() => load(i), wait);
  }

  function startSources() {
    const saved = loadSession();
    if (Array.isArray(saved)) {
      saved.forEach((lines, i) => {
        if (lines) linesBySource[i] = lines;
      });
    }
    if (availableLines().length) publish();

    SOURCES.forEach((_, i) => {
      if (!linesBySource[i]) setTimeout(() => load(i), i * STAGGER);
    });
  }

  function mountLayer() {
    const layer = document.createElement("div");
    layer.className = "code-background";
    layer.setAttribute("aria-hidden", "true");
    document.body.prepend(layer);
    return layer;
  }

  function start(lines) {
    const layer = mountLayer();
    const rows = [];

    for (let i = 0; i < VISIBLE_ROWS; i++) {
      const row = document.createElement("p");
      row.className = "code-background__row";
      row.style.setProperty("--row", String(i));
      layer.append(row);
      rows.push(row);
    }

    let shuffled = shuffle(lines);
    let next = 0;
    const take = () => {
      if (!shuffled.length) return "";
      const text = shuffled[next % shuffled.length];
      next++;
      return text;
    };
    update = (fresh) => {
      shuffled = shuffle(fresh);
    };

    rows.forEach((row) => {
      row.textContent = take();
    });

    if (reducedMotion.matches) {
      return;
    }

    let last = performance.now();
    let active = true;
    const positions = rows.map(() => 0);

    function step(now) {
      if (!active) return;
      const dt = (now - last) / 1000;
      last = now;
      const width = window.innerWidth;

      rows.forEach((row, i) => {
        positions[i] -= SPEED * dt;
        const rowWidth = row.offsetWidth || 1;
        if (positions[i] < -rowWidth) {
          positions[i] = width;
          row.textContent = take();
        }
        row.style.transform = `translate3d(${positions[i]}px, 0, 0)`;
      });

      requestAnimationFrame(step);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        active = false;
      } else if (!active) {
        active = true;
        last = performance.now();
        requestAnimationFrame(step);
      }
    });

    rows.forEach((row, i) => {
      positions[i] = window.innerWidth * (i / rows.length);
    });
    requestAnimationFrame(step);
  }

  if (!window.matchMedia("(max-width: 560px)").matches) {
    startSources();
  }
})();
