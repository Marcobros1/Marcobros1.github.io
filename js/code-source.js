(function (root) {
  "use strict";

  // "start" and "end" are exact lines that delimit the block; "whole" takes the whole file
  const SOURCES = [
    {
      id: "brloop",
      url: "https://raw.githubusercontent.com/Marcobros1/brloop/main/core/src/brstm.c",
      start: "static BrstmStatus parse_rstm_header(",
      end: "}",
    },
    {
      id: "api-fitval",
      url: "https://raw.githubusercontent.com/Marcobros1/api-fitval/main/src/auth/staff.guard.ts",
      whole: true,
    },
    {
      id: "api-rastro",
      url: "https://raw.githubusercontent.com/Marcobros1/api-rastro/main/src/routes/listings.ts",
      start: 'router.get("/", async',
      end: "});",
    },
    {
      id: "randomazer",
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Frandomazer/repository/files/Assets%2FScripts%2FMazeGenerator.cs/raw?ref=main",
      start: "private void GenerateMaze(",
      end: "    }",
    },
    {
      id: "eternal-waves",
      url: "https://gitlab.com/api/v4/projects/marcobros70%2Feternal-waves-of-realism/repository/files/Assets%2FScripts%2FWeapons%2FBehaviours%2FAxeBehaviour.cs/raw?ref=main",
      whole: true,
    },
  ];

  // Stored as one array of lines per source (or null), in SOURCES order
  const CACHE_KEY = "code-background-v2";
  const NETWORK_TIMEOUT = 8000;
  const STAGGER = 300;
  const RETRY_MIN = 60000;
  const RETRY_MAX = 600000;
  const OTHER_RETRIES = 5;

  // Trims leading and trailing "\n" without a regex: /^\n+|\n+$/ backtracks on long runs (SonarCloud S8786)
  function trimNewlines(text) {
    let startIndex = 0;
    let endIndex = text.length;
    while (startIndex < endIndex && text[startIndex] === "\n") startIndex++;
    while (endIndex > startIndex && text[endIndex - 1] === "\n") endIndex--;
    return text.slice(startIndex, endIndex);
  }

  function stripComments(code) {
    let output = "";
    let i = 0;
    const length = code.length;
    while (i < length) {
      const char = code[i];
      const nextChar = code[i + 1];
      if (char === "/" && nextChar === "/") {
        while (i < length && code[i] !== "\n") i++;
        continue;
      }
      if (char === "/" && nextChar === "*") {
        i += 2;
        while (i < length && !(code[i] === "*" && code[i + 1] === "/")) i++;
        i += 2;
        continue;
      }
      if (char === '"' || char === "'" || char === "`") {
        output += char;
        i++;
        while (i < length && code[i] !== char) {
          if (code[i] === "\\") { output += code[i]; i++; }
          output += code[i];
          i++;
        }
        output += char;
        i++;
        continue;
      }
      output += char;
      i++;
    }
    return trimNewlines(output
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n"));
  }

  function extract(code, start, end) {
    const lines = code.replaceAll("\r", "").split("\n");
    const startIndex = lines.findIndex((line) => line.includes(start));
    if (startIndex < 0) return null;
    const endIndex = lines.findIndex((line, lineIndex) => lineIndex > startIndex && line === end);
    if (endIndex < 0) return null;
    return lines.slice(startIndex, endIndex + 1).join("\n");
  }

  // Loads every source once for all subscribers: each one gets ([{ id, code }], failed) whenever
  // a file arrives or fails; failed means every source was tried and none could be read.
  function create({ sources = SOURCES, fetch, storage, setTimeout, clearTimeout }) {
    const codes = sources.map(() => null);
    const attempts = sources.map(() => 0);
    const tried = sources.map(() => false);
    const listeners = [];
    let started = false;

    const available = () =>
      codes.map((code, i) => (code === null ? null : { id: sources[i].id, code })).filter(Boolean);
    const failed = () => tried.every(Boolean) && !available().length;

    function notify() {
      const list = available();
      const lost = failed();
      listeners.forEach((listener) => listener(list, lost));
    }

    function loadCache() {
      try {
        const saved = JSON.parse(storage.getItem(CACHE_KEY) || "null");
        if (!Array.isArray(saved)) return;
        saved.forEach((lines, i) => {
          if (Array.isArray(lines) && i < codes.length) codes[i] = lines.join("\n");
        });
      } catch {
        // Unreadable cache: everything is fetched again
      }
    }

    function saveCache() {
      try {
        storage.setItem(CACHE_KEY, JSON.stringify(codes.map((code) => (code === null ? null : code.split("\n")))));
      } catch {
        // No session storage: everything works the same, without a cache
      }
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

    async function load(sourceIndex) {
      const source = sources[sourceIndex];
      try {
        const raw = await fetchText(source.url);
        const block = source.whole ? raw : extract(raw, source.start, source.end);
        if (!block) throw new Error("marker not found");
        codes[sourceIndex] = stripComments(block);
        attempts[sourceIndex] = 0;
      } catch (error) {
        codes[sourceIndex] = null;
        scheduleRetry(sourceIndex, error);
      }
      tried[sourceIndex] = true;
      saveCache();
      notify();
    }

    // On 429 retry forever with growing waits up to the cap; other failures only a few times
    function scheduleRetry(sourceIndex, error) {
      attempts[sourceIndex] += 1;
      if (error.status !== 429 && attempts[sourceIndex] > OTHER_RETRIES) return;
      setTimeout(() => load(sourceIndex), Math.min(RETRY_MIN * attempts[sourceIndex], RETRY_MAX));
    }

    function start() {
      started = true;
      loadCache();
      sources.forEach((_, i) => {
        if (codes[i] === null) setTimeout(() => load(i), i * STAGGER);
        else tried[i] = true;
      });
    }

    function subscribe(listener) {
      listeners.push(listener);
      if (!started) start();
      if (available().length || failed()) listener(available(), failed());
    }

    return { subscribe };
  }

  let page = null;
  function subscribe(listener) {
    page = page || create({
      fetch: (...args) => root.fetch(...args),
      // Reading sessionStorage itself throws when storage is blocked, so it is only touched inside the try
      storage: {
        getItem: (key) => root.sessionStorage.getItem(key),
        setItem: (key, value) => root.sessionStorage.setItem(key, value),
      },
      setTimeout: (...args) => root.setTimeout(...args),
      clearTimeout: (timerId) => root.clearTimeout(timerId),
    });
    page.subscribe(listener);
  }

  const api = { SOURCES, create, subscribe, stripComments };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CodeSource = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
