(() => {
  "use strict";

  // Starting at -1 picks the first (or the last when going up). Returns -1 when nothing is visible
  function moveCursor(current, direction, visible, options) {
    const cyclic = !options || options.cyclic !== false;
    const total = visible.length;
    if (!visible.some(Boolean)) return -1;

    let index = current < 0 ? (direction > 0 ? -1 : total) : current;
    for (let step = 0; step < total; step++) {
      index += direction;
      if (index < 0 || index >= total) {
        if (!cyclic) return current;
        index = (index + total) % total;
      }
      if (visible[index]) return index;
    }
    return current;
  }

  const SPEC_FIELDS = [
    ["engine", "Motor"],
    ["stack", "Stack"],
    ["team", "Equipo"],
    ["role", "Rol"],
    ["fact", "Dato"],
  ];

  function buildSpecCard(data) {
    if (!data) return [];
    const card = [];
    for (const [key, label] of SPEC_FIELDS) {
      const value = typeof data[key] === "string" ? data[key].trim() : "";
      if (value) card.push([label, value]);
    }
    return card;
  }

  function selectionView(projects, rawIndex) {
    if (!projects || !projects.length) return null;
    const index = Math.min(Math.max(rawIndex, 0), projects.length - 1);
    const project = projects[index];
    return {
      index,
      id: project.id,
      title: project.title,
      type: project.type || "",
      image: project.image || null,
      fit: project.fit === "contain" ? "contain" : "cover",
      video: project.video || null,
      link: project.link,
      specs: buildSpecCard(project.specs),
    };
  }

  // Play a project's video only once the person picks it: the 27 MB Your Mask video would download on every visit
  function shouldPlayVideo(view, { userSelected, reducedMotion }) {
    if (!view.video) return false;
    if (reducedMotion) return false;
    return userSelected;
  }

  const PLAYER_ATTRIBUTES = [
    ["profile", "Perfil"],
    ["education", "Estudios"],
    ["spokenLanguages", "Idiomas"],
    ["programmingLanguages", "Lenguajes"],
    ["tools", "Herramientas"],
    ["certifications", "Certificaciones"],
    ["achievements", "Logros"],
  ];

  function buildPlayerCard(data) {
    if (!data) return [];
    const card = [];
    for (const [key, label] of PLAYER_ATTRIBUTES) {
      const raw = data[key];
      const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
      const values = list.filter((value) => typeof value === "string").map((value) => value.trim()).filter(Boolean);
      if (values.length) card.push([label, values]);
    }
    return card;
  }

  // Escape opens the pause only when it has nothing else to do: closing the bubble, a field or fullscreen come first
  function decideEscapeAction(state) {
    const current = state || {};
    if (current.bubbleOpen || current.inInputField || current.fullscreen) return "none";
    return current.pauseOpen ? "close-pause" : "open-pause";
  }

  const KONAMI_SEQUENCE = [
    "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown",
    "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a",
  ];

  // A wrong key does not reset the sequence: keep the longest prefix that still matches
  function advanceKonami(progress, key) {
    const normalizedKey = typeof key === "string" && key.length === 1 ? key.toLowerCase() : key;
    const typed = [...KONAMI_SEQUENCE.slice(0, progress), normalizedKey];
    for (let start = 0; start < typed.length; start++) {
      const tail = typed.slice(start);
      if (tail.every((entry, i) => entry === KONAMI_SEQUENCE[i])) {
        if (tail.length === KONAMI_SEQUENCE.length) return { progress: 0, complete: true };
        return { progress: tail.length, complete: false };
      }
    }
    return { progress: 0, complete: false };
  }

  const SAVE_KEY = "game-menu-save";
  const LEGACY_SAVE_KEY = "menu-juego-partida";

  function readSave(storage, validIds) {
    if (!storage) return null;
    try {
      let id = storage.getItem(SAVE_KEY);
      // Migrate returning visitors once so their CONTINUAR entry is not lost after the key rename
      if (!id) {
        const legacyId = storage.getItem(LEGACY_SAVE_KEY);
        if (legacyId) {
          if (typeof storage.removeItem === "function") storage.removeItem(LEGACY_SAVE_KEY);
          if (validIds.includes(legacyId)) {
            storage.setItem(SAVE_KEY, legacyId);
            id = legacyId;
          }
        }
      }
      return id && validIds.includes(id) ? id : null;
    } catch (error) {
      return null;
    }
  }

  function writeSave(storage, id) {
    if (!storage || !id) return false;
    try {
      storage.setItem(SAVE_KEY, id);
      return true;
    } catch (error) {
      return false;
    }
  }

  const normalizeText = (text) => text.replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();

  function projectAchievement(achievements, title) {
    if (!Array.isArray(achievements) || !title) return null;
    for (const achievement of achievements) {
      const match = /^(.*)\(([^)]+)\)\s*$/.exec(achievement);
      if (match && normalizeText(match[2]) === normalizeText(title)) return match[1].trim();
    }
    return null;
  }

  function nextAchievementNotice(seen, id, achievement) {
    const list = Array.isArray(seen) ? seen : [];
    if (!achievement || list.includes(id)) return { show: false, seen: list };
    return { show: true, seen: [...list, id] };
  }

  function buildCareerMap(milestones) {
    if (!Array.isArray(milestones)) return [];
    const places = new Map();
    for (const milestone of milestones) {
      const text = typeof milestone.text === "string" ? milestone.text.trim() : "";
      if (!text || !milestone.place) continue;
      if (!places.has(milestone.place)) places.set(milestone.place, []);
      places.get(milestone.place).push({ text, dates: milestone.dates || "", from: String(milestone.from || "") });
    }
    const byDate = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
    return [...places.entries()]
      .map(([place, list]) => ({ place, milestones: list.sort(byDate) }))
      .sort((a, b) => byDate(a.milestones[0], b.milestones[0]))
      .map((node, i) => ({
        level: i + 1,
        place: node.place,
        milestones: node.milestones.map(({ text, dates }) => ({ text, dates })),
      }));
  }

  function completedLevel(id, sections) {
    if (!Array.isArray(sections) || sections.length === 0) return null;
    const section = sections.find((entry) => entry.id === id);
    if (!section || !section.next) return null;
    return {
      level: section.level,
      next: section.next,
      nextTitle: section.nextTitle,
    };
  }

  function projectSummarySentence(text, maxLength) {
    if (!text) return "";
    const cleaned = text.replace(/\s+/g, " ").trim();
    const match = /^.*?[.!?](?=\s|$)/.exec(cleaned);
    const sentence = match ? match[0] : cleaned;
    const limit = maxLength || 140;
    if (sentence.length <= limit) return sentence;
    const slice = sentence.slice(0, limit - 1);
    return `${slice.slice(0, slice.lastIndexOf(" ")).replace(/[,;:]$/, "")}…`;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      moveCursor, buildSpecCard, selectionView, buildPlayerCard,
      decideEscapeAction, advanceKonami, KONAMI_SEQUENCE, readSave, writeSave, SAVE_KEY, LEGACY_SAVE_KEY,
      projectAchievement, nextAchievementNotice, buildCareerMap, projectSummarySentence,
      completedLevel, shouldPlayVideo,
    };
  }
  if (typeof document === "undefined") return;

  // The AudioContext is created on the button click, which is already a user gesture
  let audioContext = null;
  let soundEnabled = false;

  function playTone(frequency, startOffset, duration, volume) {
    if (!audioContext) return;
    const startTime = audioContext.currentTime + startOffset;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(frequency, startTime);
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  }

  const sounds = {
    cursor: () => playTone(880, 0, 0.04, 0.03),
    open: () => {
      playTone(660, 0, 0.06, 0.035);
      playTone(990, 0.06, 0.09, 0.035);
    },
  };

  function playSound(name) {
    if (soundEnabled && audioContext) sounds[name]();
  }

  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function createContinueLink() {
    const indexLinks = [...document.querySelectorAll(".indice__nombre")];
    const indexIds = indexLinks.map((anchor) => anchor.getAttribute("href").slice(1));
    const savedId = readSave(localStorage, indexIds);
    if (!savedId) return null;
    const targetLink = indexLinks.find((anchor) => anchor.getAttribute("href") === `#${savedId}`);
    const link = document.createElement("a");
    link.href = `#${savedId}`;
    link.textContent = `CONTINUAR: ${targetLink.textContent.trim()}`;
    link.className = "main-menu__continue";
    return link;
  }

  function initLevelSelect() {
    const menu = document.querySelector(".main-menu");
    if (!menu) return;

    const options = [...menu.querySelectorAll("a")];
    const continueLink = createContinueLink();
    if (continueLink) {
      const item = document.createElement("li");
      item.append(continueLink);
      menu.querySelector("ul").prepend(item);
      options.unshift(continueLink);
    }

    let current = 0;
    function selectOption(index, withSound) {
      if (index < 0 || index === current) return;
      options[current].classList.remove("is-selected");
      current = index;
      options[current].classList.add("is-selected");
      if (withSound) playSound("cursor");
    }

    options[0].classList.add("is-selected");
    document.documentElement.classList.add("level-select-active");
    menu.hidden = false;

    menu.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const index = moveCursor(current, event.key === "ArrowDown" ? 1 : -1, options.map(() => true), { cyclic: true });
      selectOption(index, true);
      options[index].focus();
    });
    options.forEach((option, index) => {
      option.addEventListener("focus", () => selectOption(index, false));
      option.addEventListener("pointerenter", () => selectOption(index, true));
      option.addEventListener("click", () => playSound("open"));
    });
  }

  function initPlayerCard() {
    const container = document.getElementById("player-card");
    const source = document.getElementById("player-data");
    if (!container || !source) return;
    let data = null;
    try {
      data = JSON.parse(source.textContent);
    } catch (error) {
      return;
    }
    const card = buildPlayerCard(data);
    if (!card.length) return;

    const title = document.createElement("h2");
    title.className = "player-card__title";
    title.textContent = "Ficha de desarrollador";
    const avatar = document.createElement("img");
    avatar.className = "player-card__avatar";
    avatar.src = "assets/images/marco-cara.png?v=3";
    avatar.alt = "";
    avatar.width = 96;
    avatar.height = 96;
    const name = document.createElement("p");
    name.className = "player-card__name";
    name.textContent = "Marco de Miguel Parga";
    const header = document.createElement("div");
    header.className = "player-card__header";
    const heading = document.createElement("div");
    heading.append(title, name);
    header.append(avatar, heading);

    const list = document.createElement("dl");
    list.className = "player-card__attributes";
    for (const [label, values] of card) {
      const row = document.createElement("div");
      const isInventory = label === "Lenguajes" || label === "Herramientas";
      row.className = `player-card__row player-card__row--${label === "Logros" ? "achievements" : isInventory ? "inventory" : "list"}`;
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      const ul = document.createElement("ul");
      for (const value of values) {
        const li = document.createElement("li");
        li.textContent = value;
        ul.append(li);
      }
      dd.append(ul);
      row.append(dt, dd);
      list.append(row);
    }
    container.append(header, list);
    container.hidden = false;
  }

  function initProjectCards() {
    for (const card of document.querySelectorAll(".project[data-spec-fact], .project[data-spec-engine], .project[data-spec-stack]")) {
      const rows = buildSpecCard({
        engine: card.dataset.specEngine,
        stack: card.dataset.specStack,
        team: card.dataset.specTeam,
        role: card.dataset.specRole,
        fact: card.dataset.specFact,
      });
      if (!rows.length) continue;

      const specs = document.createElement("dl");
      specs.className = "spec-card";
      for (const [label, value] of rows) {
        const pair = document.createElement("div");
        pair.className = label === "Dato" ? "spec-card__row spec-card__row--fact" : "spec-card__row";
        const dt = document.createElement("dt");
        dt.textContent = label;
        const dd = document.createElement("dd");
        dd.textContent = value;
        pair.append(dt, dd);
        specs.append(pair);
      }
      const desc = card.querySelector(".project__desc");
      if (desc) desc.after(specs);
    }
  }

  function readProjects(rows) {
    return rows.map((row) => {
      const link = row.querySelector(".indice__nombre");
      const target = document.querySelector(link.getAttribute("href"));
      const dataset = target ? target.dataset : {};
      const type = row.querySelector(".indice__tipo");
      const desc = target ? target.querySelector(".project__desc") : null;
      return {
        id: link.getAttribute("href").slice(1),
        title: link.textContent.trim(),
        type: type ? type.textContent.trim() : "",
        image: row.dataset.vista,
        fit: row.dataset.vistaAjuste === "contener" ? "contain" : "cover",
        video: row.dataset.video,
        link: link.getAttribute("href"),
        desc: desc ? desc.textContent.trim() : "",
        specs: {
          engine: dataset.specEngine,
          stack: dataset.specStack,
          team: dataset.specTeam,
          role: dataset.specRole,
          fact: dataset.specFact,
        },
      };
    });
  }

  function createElement(tag, className) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    return element;
  }

  function initProjectSelect() {
    const list = document.querySelector(".indice[data-project-select]");
    if (!list) return;
    const rows = [...list.querySelectorAll(".indice__fila")];
    const links = rows.map((row) => row.querySelector(".indice__nombre"));
    const projects = readProjects(rows);
    let achievements = [];
    try {
      const source = document.getElementById("player-data");
      if (source) achievements = JSON.parse(source.textContent).achievements || [];
    } catch (error) {
      achievements = [];
    }
    const seenAchievements = [];
    let noticeTimer = 0;

    function showAchievementNotice(text) {
      achievementNotice.textContent = `Logro: ${text}`;
      achievementNotice.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => { achievementNotice.hidden = true; }, 3000);
    }

    let current = -1;

    // Only the project name is announced, in a live region: the rest repeats what is on the page
    const panel = createElement("div", "project-select__panel");
    const media = createElement("div", "project-select__media");
    const img = createElement("img");
    img.alt = "";
    img.decoding = "async";
    const video = createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "none";
    video.setAttribute("aria-hidden", "true");
    video.hidden = true;
    media.append(img, video);
    const title = createElement("p", "project-select__title");
    title.setAttribute("aria-live", "polite");
    const type = createElement("p", "project-select__type");
    const specs = createElement("dl", "spec-card project-select__specs");
    const openLink = createElement("a", "project-select__open");
    const achievementNotice = createElement("div", "project-select__achievement-notice");
    achievementNotice.setAttribute("role", "status");
    achievementNotice.hidden = true;
    panel.append(media, title, type, specs, openLink, achievementNotice);

    const wrapper = createElement("div", "project-select");
    list.before(wrapper);
    wrapper.append(list, panel);
    list.classList.add("indice--menu");

    function render(view, userSelected) {
      title.textContent = view.title;
      type.textContent = view.type;
      media.classList.toggle("project-select__media--contain", view.fit === "contain");
      if (shouldPlayVideo(view, { userSelected, reducedMotion: reducedMotionQuery.matches })) {
        if (video.getAttribute("src") !== view.video) video.src = view.video;
        video.poster = view.image || "";
        video.hidden = false;
        img.hidden = true;
        video.play().catch(() => {});
      } else {
        video.pause();
        video.hidden = true;
        img.hidden = !view.image;
        if (view.image) img.src = view.image;
      }
      specs.replaceChildren();
      for (const [label, value] of view.specs) {
        const pair = createElement("div", label === "Dato" ? "spec-card__row spec-card__row--fact" : "spec-card__row");
        const dt = createElement("dt");
        dt.textContent = label;
        const dd = createElement("dd");
        dd.textContent = value;
        pair.append(dt, dd);
        specs.append(pair);
      }
      specs.hidden = !view.specs.length;
      openLink.href = view.link;
      openLink.textContent = `Abrir ${view.title}`;
    }

    // userSelected is false only for the automatic first selection on page load
    function selectProject(index, withSound, userSelected = true) {
      if (index < 0 || index === current) return;
      if (current >= 0) rows[current].classList.remove("is-selected");
      const view = selectionView(projects, index);
      current = view.index;
      rows[current].classList.add("is-selected");
      render(view, userSelected);
      if (withSound) playSound("cursor");
      // The automatic first selection is not a visit: saving it would offer CONTINUAR to everyone on their second visit
      if (userSelected) writeSave(localStorage, projects[current].id);
      const sentence = projectSummarySentence(view.desc);
      if (sentence) document.dispatchEvent(new CustomEvent("guia:decir", { detail: { texto: sentence } }));
      const achievement = projectAchievement(achievements, view.title);
      const noticeState = nextAchievementNotice(seenAchievements, view.id, achievement);
      seenAchievements.length = 0;
      noticeState.seen.forEach((seenId) => seenAchievements.push(seenId));
      if (noticeState.show && achievement) showAchievementNotice(achievement);
    }

    const visibleRows = () => rows.map((row) => !row.hidden && row.getClientRects().length > 0);

    list.addEventListener("keydown", (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const index = moveCursor(current, event.key === "ArrowDown" ? 1 : -1, visibleRows(), { cyclic: true });
      if (index < 0) return;
      event.preventDefault();
      selectProject(index, true);
      links[index].focus();
    });

    let lastPointerType = "mouse";
    rows.forEach((row, index) => {
      row.addEventListener("focusin", () => selectProject(index, false));
      row.addEventListener("pointerdown", (event) => {
        lastPointerType = event.pointerType;
      });
      row.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") selectProject(index, true);
      });
    });

    // Two-column touch layout: the first tap selects, the second opens. In one column the panel is above, so a tap opens
    const singleColumnQuery = window.matchMedia("(max-width: 960px)");
    links.forEach((link, index) => {
      link.addEventListener("click", (event) => {
        if (lastPointerType === "touch" && current !== index && !singleColumnQuery.matches) {
          event.preventDefault();
          selectProject(index, true);
          return;
        }
        playSound("open");
      });
    });
    openLink.addEventListener("click", () => playSound("open"));

    selectProject(0, false, false);
  }

  // While the panel or the player card fills the screen the bubble stays closed: on 390 px there is nowhere else to put it
  function initCompanionProtection() {
    const zones = [document.querySelector(".project-select__panel"), document.getElementById("player-card")]
      .filter((zone) => zone && !zone.hidden);
    if (!zones.length || !("IntersectionObserver" in window)) return;
    const visibleZones = new Set();
    let wasProtected = false;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRect.height > window.innerHeight * 0.25) visibleZones.add(entry.target);
        else visibleZones.delete(entry.target);
      }
      const isProtected = visibleZones.size > 0;
      if (isProtected === wasProtected) return;
      wasProtected = isProtected;
      document.dispatchEvent(new CustomEvent("guia:proteger", { detail: isProtected }));
    }, { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    zones.forEach((zone) => observer.observe(zone));
  }

  function initLevelComplete() {
    const sections = [...document.querySelectorAll(".seccion[data-next]")];
    if (!sections.length) return;

    const banner = document.createElement("div");
    banner.className = "level-complete";
    banner.setAttribute("role", "status");
    banner.hidden = true;
    document.body.append(banner);

    let showing = false;

    function showLevelComplete(id) {
      const result = completedLevel(id, sections.map((section) => ({
        id: section.id,
        level: section.dataset.level ? Number(section.dataset.level) : null,
        next: section.dataset.next || null,
        nextTitle: section.dataset.nextTitle || null,
      })));
      if (!result || !result.next || !result.nextTitle) return;
      banner.innerHTML = `NIVEL ${result.level} COMPLETADO · <a class="level-complete__link" href="#${result.next}">${result.nextTitle}</a>`;
      banner.hidden = false;
      showing = true;
      setTimeout(() => { banner.hidden = true; showing = false; }, 4000);
    }

    sections.forEach((section) => {
      new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (showing) continue;
          if (entry.isIntersecting) continue;
          if (entry.boundingClientRect.top > 0) continue;
          showLevelComplete(section.id);
        }
      }, { threshold: 0 }).observe(section);
    });
  }

  function init() {
    initLevelSelect();
    initProjectCards();
    initProjectSelect();
    initPlayerCard();
    initCompanionProtection();
    initCareerMap();
    initPauseMenu();
    initKonami();
    initLevelComplete();
  }

  function initKonami() {
    let progress = 0;
    document.addEventListener("keydown", (event) => {
      const active = document.activeElement;
      if (active && active !== document.body && active !== document.documentElement) return;
      const result = advanceKonami(progress, event.key);
      progress = result.progress;
      if (result.complete) {
        progress = 0;
        winkCompanion();
        window.open("https://marcobros1.itch.io/marcos-game-gallery", "_blank");
      }
    });
  }

  function winkCompanion() {
    const face = document.querySelector(".guia__cara");
    if (!face) return;
    face.classList.add("guia__cara--wink");
    setTimeout(() => face.classList.remove("guia__cara--wink"), 400);
  }

  function isInputField(element) {
    return element && (element.tagName === "INPUT" || element.tagName === "TEXTAREA" || element.tagName === "SELECT");
  }

  function initPauseMenu() {
    const pauseMenu = document.createElement("div");
    pauseMenu.id = "pause-menu";
    pauseMenu.className = "pause-menu";
    pauseMenu.setAttribute("role", "dialog");
    pauseMenu.setAttribute("aria-label", "Pausa");
    pauseMenu.hidden = true;
    pauseMenu.innerHTML = `
      <h2 class="pause-menu__title">Pausa</h2>
      <ul class="pause-menu__list">
        <li><button class="pause-menu__close" type="button">Volver</button></li>
        <li><a class="pause-menu__link" href="#main">Ir a Inicio</a></li>
        <li><a class="pause-menu__link" href="#biografia">Ir a Biografía</a></li>
        <li><a class="pause-menu__link" href="#portfolio">Ir a Portfolio</a></li>
        <li><a class="pause-menu__link" href="#contacto">Ir a Contacto</a></li>
        <li><button class="pause-menu__sound" type="button" aria-pressed="${String(soundEnabled)}">Sonido: <span class="pause-menu__sound-state">${soundEnabled ? "activado" : "apagado"}</span></button></li>
      </ul>
    `;
    document.body.append(pauseMenu);

    const closeButton = pauseMenu.querySelector(".pause-menu__close");
    const soundButton = pauseMenu.querySelector(".pause-menu__sound");
    const soundState = pauseMenu.querySelector(".pause-menu__sound-state");
    const links = pauseMenu.querySelectorAll(".pause-menu__link");

    function openPause() {
      pauseMenu.hidden = false;
      pauseMenu.setAttribute("aria-modal", "true");
      closeButton.focus({ preventScroll: true });
    }

    function closePause() {
      pauseMenu.hidden = true;
      pauseMenu.removeAttribute("aria-modal");
    }

    closeButton.addEventListener("click", closePause);
    links.forEach((link) => link.addEventListener("click", closePause));

    soundButton.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (soundEnabled && !audioContext && AudioCtor) audioContext = new AudioCtor();
      if (audioContext && audioContext.state === "suspended") audioContext.resume();
      soundButton.setAttribute("aria-pressed", String(soundEnabled));
      soundState.textContent = soundEnabled ? "activado" : "apagado";
      if (soundEnabled) playSound("cursor");
      closePause();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const guideBubble = document.getElementById("guia-caja");
      const state = {
        bubbleOpen: guideBubble ? !guideBubble.hidden : false,
        inInputField: isInputField(document.activeElement),
        fullscreen: !!document.fullscreenElement,
        pauseOpen: !pauseMenu.hidden,
      };
      const action = decideEscapeAction(state);
      if (action === "open-pause") {
        event.preventDefault();
        openPause();
      } else if (action === "close-pause") {
        event.preventDefault();
        closePause();
      }
    });
  }

  function initCareerMap() {
    const source = document.getElementById("career-map-data");
    const container = document.getElementById("career-map");
    if (!source || !container) return;
    let milestones = [];
    try {
      milestones = JSON.parse(source.textContent);
    } catch (error) {
      return;
    }
    const levels = buildCareerMap(milestones);
    if (!levels.length) return;
    const items = container.querySelectorAll(".career-map__level");
    levels.forEach((level, index) => {
      const item = items[index];
      if (!item) return;
      item.dataset.level = level.level;
      const marker = document.createElement("span");
      marker.className = "career-map__marker";
      marker.setAttribute("aria-hidden", "true");
      marker.textContent = String(level.level);
      const place = item.querySelector(".career-map__place");
      if (place) place.before(marker);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
