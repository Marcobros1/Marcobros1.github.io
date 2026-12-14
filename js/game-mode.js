(() => {
  "use strict";

  const physics = window.GameModePhysics;
  const levelApi = window.GameModeLevel;
  const button = document.querySelector(".game-mode-button");
  if (!physics || !levelApi || !button) return;

  const SPRITE = {
    idle: "assets/images/marco-cara.png?v=3",
    run: "assets/images/marco-cara.png?v=3",
    air: "assets/images/marco-cara.png?v=3",
  };
  // Collision box narrower than the image: the face does not fill the 256 px canvas
  const BOX = { width: 40, height: 52 };
  const IMAGE = { size: 56, x: -8, y: -4 };
  const PIXEL_SPRITE_SIZE = 16;
  const RUN_THRESHOLD = 20;

  const WORLD_HEIGHT = levelApi.LAYOUT.ground + 90;
  const SCREEN = { minScale: 0.55, maxScale: 1.15, heightUsed: 0.86, bottomMargin: 40, belowGround: 60 };

  // Capped at 1/30 s: after a stall, one slow frame beats falling through the floor
  const MAX_DT = 1 / 30;
  const DEADLY_FALL = 300;
  const DURATION = { hit: 0.5, landing: 0.12, factLabel: 2.4 };
  const SQUASHING_FALL = 500;
  const RELEASE_BOOST = 250;
  const BOSS_RESPAWN_OFFSET = 30;

  const PLAYHEAD_SPEED = 160;
  const LOOP_HEIGHT = 200;
  const SHAKE = { amplitude: 2, frequency: 60 };
  const RUN_TILT = 8;
  const SQUASHED = { x: 1.18, y: 0.84 };
  const STRETCHED = { x: 0.92, y: 1.08 };

  const PARALLAX = { far: 0.2, mid: 0.5, near: 0.75 };
  const BACKGROUND_EXTRA = 2400;

  const KEYS = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowUp: "jump", KeyW: "jump", Space: "jump",
    ArrowDown: "down", KeyS: "down",
    KeyJ: "hook", ShiftLeft: "hook", ShiftRight: "hook",
  };
  const TEXT_FIELDS = ["INPUT", "TEXTAREA", "SELECT"];

  const RULED_PLATFORMS = ["maze", "floating", "wave", "block", "ledge", "stair", "conveyor", "boss"];
  const SECTION_LABEL = {
    climb: "Subida ↑",
    descent: "Bajada ↓",
    fast: "Tramo rápido: las cintas empujan →",
    dark: "A oscuras: solo ves lo que tienes cerca",
  };
  const SECTION_NAME = { climb: "Subida", descent: "Bajada", fast: "Tramo rápido", dark: "Tramo a oscuras" };
  const ATTACK_NAME = { hook: "gancho", jump: "salto" };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const announcer = document.getElementById("game-announcer");

  let active = false;
  let level = null;
  let projects = [];
  let body = null;
  let facing = 1;
  let clock = 0;
  let station = null;
  let scene = null;
  let section = null;
  let arrived = false;
  let boss = null;
  let items = [];
  let landing = 0;
  let hit = 0;
  let factTime = 0;

  let hook = null;
  let hookHeld = false;
  let click = null;
  const pressed = { left: false, right: false, jump: false, down: false, hook: false };

  let camera = 0;
  let scale = 1;
  let offsetY = 0;
  let view = 0;
  let frameId = 0;
  let previousTime = 0;

  let savedScroll = 0;
  let inertNodes = [];
  let pixelSprite = "";

  let overlay = null;
  let world = null;
  let backgrounds = [];
  let pixelBackground = null;
  let darkness = null;
  let light = null;
  let player = null;
  let image = null;
  let mask = null;
  let rope = null;
  let hint = null;
  let progress = null;
  let scoreboard = null;
  let factLabel = null;
  let contactPanel = null;
  let summary = null;
  let goalNode = null;
  let bossNode = null;
  let bossHealth = null;
  let playhead = null;
  let movingNodes = [];
  let fallingNodes = [];
  let itemNodes = [];
  let anchorNodes = [];
  let enemyNodes = [];
  const signs = new Map();

  function clean(text) {
    const oneLine = text.replace(/\s+/g, " ");
    return oneLine.replaceAll("↗", "").replaceAll("→", "").trim();
  }

  function readProjects() {
    return [...document.querySelectorAll(".indice__fila")].map((row) => {
      const link = row.querySelector(".indice__nombre");
      const id = link.getAttribute("href").slice(1);
      const card = document.getElementById(id);
      const description = card && card.querySelector(".project__desc, .caso__resumen");
      return {
        id,
        name: clean(link.textContent),
        kind: clean(row.querySelector(".indice__tipo").textContent),
        fact: clean(row.querySelector(".indice__dato").textContent),
        image: row.dataset.vista,
        contain: row.dataset.vistaAjuste === "contener",
        desc: description ? clean(description.textContent) : "",
        target: targetOf(card, id),
      };
    });
  }

  function targetOf(card, id) {
    if (!card) return null;
    if (card.classList.contains("caso")) return { internal: true, href: `#${id}`, verb: "leer su caso de estudio en la web" };
    const link = card.querySelector(".project__link");
    if (!link) return null;
    return { internal: false, href: link.href, verb: clean(link.textContent).toLowerCase() };
  }

  function readContact() {
    const links = [];
    const email = document.querySelector('.contact__info a[href^="mailto:"]');
    if (email) links.push({ href: email.href, text: clean(email.textContent) });
    for (const network of document.querySelectorAll(".contact__info .social__link")) {
      links.push({ href: network.href, text: network.getAttribute("title") });
    }
    return links;
  }

  function readWords() {
    const headline = document.getElementById("hero-title");
    return clean(headline ? headline.textContent : "Marco de Miguel Parga.").split(" ");
  }

  function readCode() {
    return [...document.querySelectorAll(".code-background__row")]
      .map((row) => row.textContent.trim())
      .filter((line) => line.length > 8);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function place(node, x, y) {
    node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }

  function addToWorld(tag, className, text, x, y) {
    const node = el(tag, className, text);
    place(node, x, y);
    world.append(node);
    return node;
  }

  function addRule(className, platform) {
    const node = addToWorld("div", className, "", platform.x, platform.y);
    node.style.width = `${platform.width}px`;
    return node;
  }

  function createOverlay() {
    overlay = el("div", "level tono-fijo");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Nivel de plataformas: los proyectos de Marco");
    overlay.tabIndex = -1;
    overlay.append(createScene(), createBar(), createHud(), createContactPanel());
    document.body.append(overlay);
  }

  function createScene() {
    const sceneNode = el("div", "level-scene");
    sceneNode.setAttribute("aria-hidden", "true");
    backgrounds = createBackgrounds(level.width);
    for (const background of backgrounds) sceneNode.append(background.node);
    pixelBackground = el("div", "level-pixel-background");
    sceneNode.append(pixelBackground);
    createWorld();
    sceneNode.append(world);
    darkness = el("div", "level-darkness");
    light = el("div", "level-darkness__light");
    darkness.append(light);
    sceneNode.append(darkness);
    return sceneNode;
  }

  function createBar() {
    const bar = el("div", "level-bar");
    progress = el("p", "level-bar__progress");
    progress.setAttribute("aria-hidden", "true");
    const exit = el("button", "level-bar__exit", "Salir");
    exit.type = "button";
    exit.setAttribute("aria-keyshortcuts", "Escape");
    exit.addEventListener("click", close);
    scoreboard = el("p", "level-bar__score");
    scoreboard.setAttribute("aria-hidden", "true");
    bar.append(progress, scoreboard, exit);
    return bar;
  }

  function createHud() {
    const hud = el("div", "game-hud");
    hud.setAttribute("aria-hidden", "true");
    hud.innerHTML =
      '<p class="game-hud__keys"><kbd>←</kbd><kbd>→</kbd> mover · <kbd>↑</kbd> o <kbd>Espacio</kbd> saltar · <kbd>↓</kbd> bajar · <kbd>J</kbd>, <kbd>Mayús</kbd> o clic gancho · <kbd>E</kbd> abrir · <kbd>Tab</kbd> final · <kbd>Esc</kbd> salir</p>' +
      '<p class="game-hud__hint" hidden></p>';
    hint = hud.querySelector(".game-hud__hint");
    return hud;
  }

  function createContactPanel() {
    contactPanel = el("nav", "level-contact");
    contactPanel.setAttribute("aria-label", "Contacto");
    contactPanel.hidden = true;
    contactPanel.append(el("p", "level-contact__title", "Has llegado. Hablamos:"));
    const list = el("ul", "level-contact__list");
    for (const contact of readContact()) {
      const item = el("li");
      item.append(createContactLink(contact));
      list.append(item);
    }
    contactPanel.append(list);
    summary = el("p", "level-contact__summary");
    contactPanel.append(summary);
    return contactPanel;
  }

  function createContactLink({ href, text }) {
    const link = el("a", "level-contact__link", text);
    link.href = href;
    if (!href.startsWith("mailto:")) {
      link.target = "_blank";
      link.rel = "noopener";
    }
    return link;
  }

  function createBackgrounds(width) {
    return [
      { node: createGlyphBackground(width), factor: PARALLAX.far },
      { node: createCodeBackground(width), factor: PARALLAX.mid },
      { node: createRulesBackground(width), factor: PARALLAX.near },
    ].filter((background) => background.node.textContent);
  }

  const GLYPHS = " .:-=+*#%";
  const GLYPH_ROWS = 34;
  const GLYPH_WIDTH = 9;

  function createGlyphBackground(width) {
    const node = el("div", "level-background level-background--glyphs");
    const random = levelApi.seededRandom(7);
    const columns = Math.ceil((width * PARALLAX.far + BACKGROUND_EXTRA) / GLYPH_WIDTH);
    const rows = [];
    for (let row = 0; row < GLYPH_ROWS; row++) {
      let line = "";
      for (let column = 0; column < columns; column++) line += glyphAt(row, column, random);
      rows.push(line);
    }
    node.textContent = rows.join("\n");
    return node;
  }

  function glyphAt(row, column, random) {
    const relief = Math.sin(column / 23 + row / 5) + Math.sin(column / 61 - row / 9) + random() * 0.8;
    const index = Math.floor((relief + 1.6) * 1.9);
    return GLYPHS[Math.max(0, Math.min(GLYPHS.length - 1, index))];
  }

  const CODE_ROWS = 9;
  const CODE_CHAR_WIDTH = 8;

  function createCodeBackground(width) {
    const node = el("div", "level-background level-background--code");
    const code = readCode();
    if (!code.length) return node;
    const random = levelApi.seededRandom(3);
    const lines = [];
    for (let row = 0; row < CODE_ROWS; row++) {
      let line = "";
      while (line.length * CODE_CHAR_WIDTH < width * PARALLAX.mid + BACKGROUND_EXTRA) {
        line += code[Math.floor(random() * code.length)] + "      ";
      }
      lines.push(line);
    }
    node.textContent = lines.join("\n\n\n");
    return node;
  }

  const RULE_CHAR_WIDTH = 10;

  function createRulesBackground(width) {
    const node = el("div", "level-background level-background--rules");
    const length = Math.ceil((width * PARALLAX.near + BACKGROUND_EXTRA) / RULE_CHAR_WIDTH);
    node.textContent = ["=".repeat(length), "", "", "", "", "", "-".repeat(length)].join("\n");
    return node;
  }

  function createWorld() {
    world = el("div", "level-world");
    createGround();
    createPlatforms();
    createLabels();
    createCollectibles();
    addToWorld("p", "level-tip", "Sube por el nombre. Los proyectos van después, en el orden del índice.", 40, level.ground - 330);
    createStations();
    createGoal();
    createAnchors();
    createBossNodes();
    createEnemies();
    rope = el("div", "level-rope");
    rope.hidden = true;
    world.append(rope);
    createPlayer();
  }

  function createGround() {
    for (const platform of level.platforms) {
      if (platform.type === "ground") addRule("level-ground", platform);
    }
  }

  function createPlatforms() {
    const words = level.platforms.filter((platform) => platform.type === "intro");
    const lastWord = words[words.length - 1];
    for (const platform of level.platforms) {
      const node = createPlatformNode(platform, platform === lastWord);
      if (!node) continue;
      if (platform.moving) movingNodes.push({ platform, node });
      if (platform.falling) {
        node.classList.add("level-step--falling");
        fallingNodes.push({ platform, node });
      }
    }
  }

  function createPlatformNode(platform, isLastWord) {
    if (platform.type === "intro") {
      const className = isLastWord ? "level-word level-word--last" : "level-word";
      const word = addToWorld("p", className, platform.text, platform.x, platform.y);
      word.style.width = `${platform.width}px`;
      return word;
    }
    if (platform.type === "step") return addRule("level-step", platform);
    if (RULED_PLATFORMS.includes(platform.type)) {
      const exit = platform.exit ? " level-platform--exit" : "";
      return addRule(`level-platform level-platform--${platform.type}${exit}`, platform);
    }
    return null;
  }

  function createLabels() {
    const mazeHeight = 4 * 105 + 120;
    for (const maze of level.mazes) {
      addToWorld("p", "level-label", `Laberinto generado en esta partida · semilla ${maze.seed}`, maze.start, level.ground - mazeHeight);
    }
    for (const loop of level.loops) createLoop(loop);
    for (const stretch of level.sections) {
      addToWorld("p", "level-label level-label--section", SECTION_LABEL[stretch.type], stretch.start + 40, level.ground - 480);
    }
    createSceneLabels("wall", "Pared de Hooking to Top: salta, lanza el gancho (J o Mayús) y balancéate");
    createSceneLabels("pixel", "Zona Pixelizador: todo lo que entra sale en píxeles");
    addToWorld("p", "level-label level-label--boss", "Bug final: alterna gancho, salto y gancho", level.boss.start + 70, level.ground - 580);
  }

  function createSceneLabels(type, text) {
    for (const levelStation of level.stations) {
      if (levelStation.scene !== type) continue;
      addToWorld("p", "level-label", text, levelStation.start + 40, level.ground - 230);
    }
  }

  function createLoop(loop) {
    const start = loop.start - 20;
    addToWorld("p", "level-label level-label--loop", "loop_start", start, level.ground - 230);
    addToWorld("p", "level-label level-label--loop", "loop_end", start + loop.length, level.ground - 230);
    const rule = addToWorld("div", "level-loop", "", start, level.ground - LOOP_HEIGHT);
    rule.style.width = `${loop.length * loop.turns}px`;
    const node = addToWorld("div", "level-loop__playhead", "", start, level.ground - LOOP_HEIGHT);
    playhead = { node, start, length: loop.length };
  }

  function createCollectibles() {
    items = levelApi.placeCollectibles(level, levelApi.FACTS);
    itemNodes = items.map((item) => addToWorld("div", "level-item", "{ }", item.x, item.y));
    factLabel = el("p", "level-fact");
    factLabel.hidden = true;
    world.append(factLabel);
  }

  function createStations() {
    level.stations.forEach((levelStation, i) => {
      const sign = level.platforms.find((platform) => platform.type === "project" && platform.id === levelStation.id);
      const frame = createStation(projects[i], i, sign);
      signs.set(levelStation.id, frame);
    });
  }

  function createStation(project, index, sign) {
    const node = addToWorld("section", "level-station", "", sign.x, 0);
    const number = `${twoDigits(index + 1)} / ${twoDigits(projects.length)}`;
    const frame = el("figure", "level-sign");
    frame.style.width = `${sign.width}px`;
    frame.style.height = `${sign.height}px`;
    frame.style.transform = `translate3d(0, ${sign.y}px, 0)`;
    frame.append(createScreenshot(project, sign));
    node.append(
      el("p", "level-station__number", number),
      el("h3", "level-station__name", project.name),
      el("p", "level-station__card", `${project.kind} · ${project.fact}`),
      el("p", "level-station__desc", project.desc),
      frame,
    );
    return frame;
  }

  function twoDigits(number) {
    return String(number).padStart(2, "0");
  }

  function createScreenshot(project, sign) {
    const className = project.contain ? "level-sign__img level-sign__img--contain" : "level-sign__img";
    const screenshot = el("img", className);
    screenshot.src = project.image;
    screenshot.alt = "";
    screenshot.width = sign.width;
    screenshot.height = sign.height;
    screenshot.loading = "lazy";
    screenshot.decoding = "async";
    return screenshot;
  }

  function createGoal() {
    goalNode = addToWorld("section", "level-goal", "", level.goal.x, 0);
    goalNode.hidden = true;
    goalNode.append(
      el("p", "level-station__number", "Fin del nivel"),
      el("h3", "level-goal__title", "Contacto"),
      el("div", "level-goal__post"),
    );
  }

  function createAnchors() {
    anchorNodes = level.anchors.map((anchor) => addToWorld("div", "level-anchor", "o", anchor.x - 12, anchor.y - 12));
  }

  function createBossNodes() {
    bossNode = addToWorld("pre", "level-boss", "╔═ BUG ═╗\n║  x_x  ║\n╚═══╦═══╝", level.boss.x, level.boss.y);
    bossHealth = addToWorld("p", "level-boss__health", "Escudo: gancho", level.boss.x, level.boss.y - 36);
  }

  function createEnemies() {
    enemyNodes = level.enemies.map((enemy) => {
      const node = el("p", "level-enemy", enemy.text);
      node.style.width = `${enemy.width}px`;
      world.append(node);
      return node;
    });
  }

  function createPlayer() {
    player = el("div", "game-player");
    image = el("img", "game-player__sprite");
    image.alt = "";
    image.width = IMAGE.size;
    image.height = IMAGE.size;
    image.src = SPRITE.idle;
    image.dataset.state = "idle";
    mask = el("pre", "game-player__mask", "/‾‾‾‾‾\\\n| ◉ ◉ |\n \\___/");
    mask.hidden = true;
    player.append(image, mask);
    world.append(player);
  }

  function preparePixelSprite() {
    const original = new Image();
    original.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = PIXEL_SPRITE_SIZE;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.drawImage(original, 0, 0, PIXEL_SPRITE_SIZE, PIXEL_SPRITE_SIZE);
      pixelSprite = canvas.toDataURL();
    };
    original.src = SPRITE.idle;
  }

  function measure() {
    const height = window.innerHeight;
    const fittingScale = (height * SCREEN.heightUsed) / WORLD_HEIGHT;
    scale = Math.min(SCREEN.maxScale, Math.max(SCREEN.minScale, fittingScale));
    offsetY = height - SCREEN.bottomMargin - (level.ground + SCREEN.belowGround) * scale;
    view = window.innerWidth / scale;
  }

  function frame(now) {
    frameId = 0;
    if (!active || document.hidden) return;
    const dt = Math.min((now - previousTime) / 1000, MAX_DT);
    previousTime = now;
    clock += dt;

    const input = readInput();
    const before = moveWorld(input, dt);
    checkHazards();
    hit = Math.max(0, hit - dt);
    // After checkHazards on purpose: respawning after a fall also counts as landing
    const justLanded = body.onGround && !before.onGround;
    if (justLanded && before.vy > SQUASHING_FALL) landing = DURATION.landing;
    landing = Math.max(0, landing - dt);
    if (input.axis !== 0) facing = input.axis;
    moveCamera(dt);

    collectItems(dt);
    checkBoss();
    updateStation(levelApi.stationAt(level, body));
    updateScene(station ? station.scene : null);
    updateSection(levelApi.sectionAt(level, body));
    if (!arrived && boss.defeated && levelApi.hasArrived(level, body)) arrive();
    render();
    frameId = requestAnimationFrame(frame);
  }

  function readInput() {
    const right = pressed.right ? 1 : 0;
    const left = pressed.left ? 1 : 0;
    return { axis: right - left, jump: pressed.jump, down: pressed.down };
  }

  function moveWorld(input, dt) {
    body = levelApi.movePlatforms(level, clock, body);
    const before = body;
    body = levelApi.clampToLevel(moveBody(input, dt), level);
    levelApi.stepFallingPlatforms(level.platforms, body, dt);
    return before;
  }

  function checkHazards() {
    if (body.y > level.ground + DEADLY_FALL) {
      lose("Has caído");
    } else if (level.enemies.some((enemy) => levelApi.touchesEnemy(body, enemy, clock))) {
      lose("Te ha tocado un bug");
    }
  }

  function moveCamera(dt) {
    camera = levelApi.sideCamera({
      camera,
      playerX: body.x + body.width / 2,
      direction: facing,
      view,
      level,
      dt,
      smooth: !reducedMotion.matches,
    });
  }

  function start() {
    if (frameId || !active || document.hidden) return;
    previousTime = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function stop() {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function moveBody(input, dt) {
    const hookPressed = pressed.hook && !hookHeld;
    hookHeld = pressed.hook;
    if (!hook && (hookPressed || click)) throwHook();
    else if (hook && shouldReleaseHook()) release();

    if (!hook) return physics.step(body, input, level.platforms, dt);
    const hangingInput = { axis: input.axis, up: pressed.jump && !hook.withMouse, down: pressed.down };
    const result = physics.hangingStep(body, hook, hangingInput, level.platforms, dt);
    hook = result.hook;
    return result.body;
  }

  function throwHook() {
    const anchor = physics.findAnchor(body, level.anchors, facing, click);
    if (anchor) {
      hook = physics.attachHook(body, anchor);
      hook.withMouse = Boolean(click);
    }
    click = null;
  }

  function shouldReleaseHook() {
    if (click) return true;
    if (hook.withMouse) return pressed.jump;
    return !pressed.hook;
  }

  function release() {
    hook = null;
    click = null;
    body = physics.releaseHook(body);
    if (pressed.jump) body = { ...body, vy: Math.min(body.vy, 0) - RELEASE_BOOST, jumpHeld: true };
  }

  function onPointerDown(event) {
    if (event.button !== 0 || event.target.closest("button, a, nav")) return;
    click = { x: event.clientX / scale + camera, y: (event.clientY - offsetY) / scale };
  }

  function lose(reason) {
    const inBossStretch = body.x >= level.boss.start && body.x < level.boss.end;
    if (inBossStretch && !boss.defeated) {
      boss = levelApi.resetBoss();
      updateBoss();
      spawn(level.boss.start + BOSS_RESPAWN_OFFSET);
      announcer.textContent = `${reason}. El bug restablece su escudo; conservas los datos recogidos.`;
    } else {
      spawn(levelApi.checkpoint(level, body.x));
      announcer.textContent = `${reason}. Vuelves al último punto de control; conservas los datos recogidos.`;
    }
    hit = DURATION.hit;
  }

  function updateBoss() {
    if (!bossHealth || !bossNode) return;
    if (boss.defeated) {
      bossHealth.textContent = "Bug resuelto: Contacto abierto";
      bossNode.hidden = true;
      goalNode.hidden = false;
      return;
    }
    bossHealth.textContent = `Escudo: ${ATTACK_NAME[boss.next]}. Restan ${boss.health}`;
  }

  function checkBoss() {
    if (boss.defeated || !touchesBoss()) return;
    const attack = currentAttack();
    if (!attack) return;
    const healthBefore = boss.health;
    boss = levelApi.hitBoss(boss, attack);
    if (boss.health === healthBefore) return;
    updateBoss();
    if (boss.defeated) announcer.textContent = "Bug final resuelto. Contacto queda abierto.";
    else announcer.textContent = `Golpe al bug. Ahora usa ${ATTACK_NAME[boss.next]}.`;
  }

  function touchesBoss() {
    const box = level.boss;
    if (body.x < box.start || body.x > box.end) return false;
    const overlapsX = body.x + body.width > box.x && body.x < box.x + box.width;
    const overlapsY = body.y + body.height > box.y && body.y < box.y + box.height;
    return overlapsX && overlapsY;
  }

  function currentAttack() {
    if (hook) return "hook";
    if (pressed.jump && body.vy < 0) return "jump";
    return null;
  }

  function collectItems(dt) {
    const result = levelApi.collect(items, body);
    items = result.items;
    for (const item of result.newlyTaken) showFact(item);
    if (factTime > 0) {
      factTime -= dt;
      if (factTime <= 0) factLabel.hidden = true;
    }
  }

  function showFact(item) {
    itemNodes[items.indexOf(item)].classList.add("is-taken");
    factLabel.textContent = item.fact.text;
    factLabel.hidden = false;
    place(factLabel, item.x - 40, item.y - 46);
    factTime = DURATION.factLabel;
    const count = levelApi.counter(items);
    scoreboard.textContent = `Datos ${count}`;
    announcer.textContent = `Dato recogido: ${item.fact.text}. Llevas ${count.replace(" / ", " de ")}.`;
  }

  function updateSection(next) {
    if (next === section) return;
    section = next;
    overlay.classList.toggle("level--dark", section === "dark" && !reducedMotion.matches);
    if (section && !station) progress.textContent = SECTION_NAME[section];
  }

  function updateScene(next) {
    if (next === scene) return;
    scene = next;
    overlay.classList.toggle("level--pixel", scene === "pixel");
    mask.hidden = scene !== "mask";
    image.classList.toggle("is-pixel", scene === "pixel" && Boolean(pixelSprite));
    // Clearing the state forces renderSprite() to pick the image again
    image.dataset.state = "";
  }

  function projectOf(levelStation) {
    if (!levelStation) return null;
    return projects.find((project) => project.id === levelStation.id);
  }

  function updateStation(next) {
    if (next === station) return;
    if (station) signs.get(station.id).classList.remove("is-active");
    station = next;
    const project = projectOf(station);
    if (!project) {
      hint.hidden = true;
      progress.textContent = arrived ? "Contacto" : "";
      return;
    }
    signs.get(project.id).classList.add("is-active");
    const position = projects.indexOf(project) + 1;
    progress.textContent = `${project.name} · ${position} de ${projects.length}`;
    hint.textContent = project.target ? `${project.name}: pulsa E para ${project.target.verb}` : project.name;
    hint.hidden = false;
  }

  function arrive() {
    arrived = true;
    const taken = items.filter((item) => item.taken);
    if (taken.length) {
      const texts = taken.map((item) => item.fact.text).join(" · ");
      summary.textContent = `Datos recogidos (${levelApi.counter(items)}): ${texts}`;
    } else {
      summary.textContent = `No has recogido ningún dato (0 / ${items.length}).`;
    }
    contactPanel.hidden = false;
    progress.textContent = "Contacto";
    announcer.textContent = "Has llegado al final del nivel. Los enlaces de contacto están disponibles; pulsa Tab para llegar a ellos.";
  }

  function render() {
    renderCamera();
    renderSprite();
    for (const { platform, node } of movingNodes) place(node, platform.x, platform.y);
    renderFallingPlatforms();
    renderEnemies();
    player.classList.toggle("is-hit", hit > 0);
    if (section === "dark") renderLight();
    renderHook();
    if (playhead) {
      const advance = (clock * PLAYHEAD_SPEED) % playhead.length;
      place(playhead.node, playhead.start + advance, level.ground - LOOP_HEIGHT);
    }
    place(player, body.x + IMAGE.x, body.y + IMAGE.y);
    renderPose();
  }

  function renderCamera() {
    world.style.transform = `translate3d(${-camera * scale}px, ${offsetY}px, 0) scale(${scale})`;
    for (const background of backgrounds) {
      background.node.style.transform = `translate3d(${-camera * scale * background.factor}px, 0, 0)`;
    }
  }

  // Only change src when the state changes, so the image is not reloaded every frame
  function renderSprite() {
    const state = spriteState();
    if (image.dataset.state === state) return;
    image.dataset.state = state;
    image.src = scene === "pixel" && pixelSprite ? pixelSprite : SPRITE[state];
  }

  function spriteState() {
    if (!body.onGround) return "air";
    if (Math.abs(body.vx) > RUN_THRESHOLD) return "run";
    return "idle";
  }

  function renderFallingPlatforms() {
    for (const { platform, node } of fallingNodes) {
      const shakes = platform.falling.state === "shaking" && !reducedMotion.matches;
      const shake = shakes ? Math.sin(clock * SHAKE.frequency) * SHAKE.amplitude : 0;
      place(node, platform.x + shake, platform.y);
      node.dataset.state = platform.falling.state;
    }
  }

  function renderEnemies() {
    level.enemies.forEach((enemy, i) => {
      const position = levelApi.enemyPosition(enemy, clock);
      place(enemyNodes[i], position.x, position.y);
    });
  }

  // The light is in screen coordinates: the darkness layer does not move with the world
  function renderLight() {
    const lightX = (body.x + body.width / 2 - camera) * scale;
    const lightY = (body.y + body.height / 2) * scale + offsetY;
    light.style.transform = `translate3d(${lightX}px, ${lightY}px, 0)`;
  }

  function renderHook() {
    const inReach = physics.findAnchor(body, level.anchors, facing);
    anchorNodes.forEach((node, i) => node.classList.toggle("is-in-reach", !hook && level.anchors[i] === inReach));
    if (!hook) {
      rope.hidden = true;
      return;
    }
    const fromAnchorX = body.x + body.width / 2 - hook.anchor.x;
    const fromAnchorY = body.y + body.height / 2 - hook.anchor.y;
    rope.hidden = false;
    rope.style.width = `${Math.hypot(fromAnchorX, fromAnchorY)}px`;
    const rotation = Math.atan2(fromAnchorY, fromAnchorX);
    rope.style.transform = `translate3d(${hook.anchor.x}px, ${hook.anchor.y}px, 0) rotate(${rotation}rad)`;
  }

  function renderPose() {
    let scaleX = 1;
    let scaleY = 1;
    let rotation = 0;
    if (!reducedMotion.matches) {
      rotation = (body.vx / physics.CONFIG.runSpeed) * RUN_TILT;
      if (landing > 0) {
        scaleX = SQUASHED.x;
        scaleY = SQUASHED.y;
      } else if (!body.onGround && body.vy < 0) {
        scaleX = STRETCHED.x;
        scaleY = STRETCHED.y;
      }
    }
    image.style.transform = `rotate(${rotation}deg) scale(${scaleX * facing}, ${scaleY})`;
  }

  function openStation() {
    const project = projectOf(station);
    if (!project || !project.target) return;
    if (!project.target.internal) {
      window.open(project.target.href, "_blank", "noopener");
      return;
    }
    close();
    const target = document.querySelector(project.target.href);
    if (!target) return;
    target.scrollIntoView({ behavior: "instant", block: "start" });
    const title = target.querySelector("h3");
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }

  function inTextField(event) {
    const target = event.target;
    return target instanceof HTMLElement && (target.isContentEditable || TEXT_FIELDS.includes(target.tagName));
  }

  function onKeyDown(event) {
    if (!active) return;
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || inTextField(event)) return;
    if (event.code === "KeyE") {
      event.preventDefault();
      if (!event.repeat) openStation();
      return;
    }
    if (event.code === "Tab" && !event.repeat) {
      event.preventDefault();
      skipToEnd();
      return;
    }
    const action = KEYS[event.code];
    if (!action) return;
    // Without this, arrows and space would scroll the page and space would press the focused button
    event.preventDefault();
    pressed[action] = true;
  }

  // Tab goes to Contacto without playing: the level must not trap keyboard users
  function skipToEnd() {
    if (!boss.defeated) {
      boss = { health: 0, next: null, defeated: true };
      updateBoss();
    }
    spawn(level.goal.x + 40);
    announcer.textContent = "Has saltado al final. Los enlaces de contacto están disponibles.";
  }

  function onKeyUp(event) {
    if (!active) return;
    const action = KEYS[event.code];
    if (!action) return;
    if (!inTextField(event)) event.preventDefault();
    pressed[action] = false;
  }

  // If the window loses focus, no key may stay pressed
  function releaseAll() {
    for (const action of Object.keys(pressed)) pressed[action] = false;
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stop();
      releaseAll();
    } else {
      start();
    }
  }

  function blockWheel(event) {
    event.preventDefault();
  }

  function onResize() {
    measure();
  }

  function spawn(x = 70) {
    hook = null;
    body = physics.createBody({ x, y: level.ground - BOX.height, ...BOX });
    body.onGround = true;
    body.support = level.platforms.find((platform) => {
      const coversPlayer = platform.x <= x && platform.x + platform.width >= x + BOX.width;
      return platform.type === "ground" && coversPlayer;
    });
  }

  function open() {
    startRun();
    savedScroll = window.scrollY;

    createOverlay();
    measure();
    spawn();
    render();

    lockPage();
    overlay.focus();
    listen();
    announcer.textContent =
      `Modo juego abierto: un nivel con ${projects.length} proyectos, uno detrás de otro. Flechas o A y D para moverte, espacio o flecha arriba para saltar, J o Mayúsculas para lanzar el gancho a un punto de enganche y mantenerla para colgarte, E para abrir el proyecto en el que estás y Escape para salir.`;
    scoreboard.textContent = `Datos ${levelApi.counter(items)}`;
    updateBoss();
    start();
  }

  function startRun() {
    projects = readProjects();
    const seed = Math.floor(Math.random() * 1e9) + 1;
    level = levelApi.buildLevel(projects, readWords(), { seed });
    clock = 0;
    boss = levelApi.createBoss();
    scene = null;
    movingNodes = [];
    fallingNodes = [];
    playhead = null;
    if (!pixelSprite) preparePixelSprite();
    active = true;
    arrived = false;
    station = null;
    camera = 0;
    facing = 1;
  }

  // The page underneath leaves the focus order and the accessibility tree
  function lockPage() {
    inertNodes = [...document.body.children].filter((node) => node !== overlay && node !== announcer && !node.inert);
    for (const node of inertNodes) node.inert = true;
    document.documentElement.classList.add("game-mode");
    button.setAttribute("aria-pressed", "true");
  }

  function listen() {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibilityChange);
    // passive: false, or the browser ignores preventDefault on wheel
    overlay.addEventListener("wheel", blockWheel, { passive: false });
    overlay.addEventListener("pointerdown", onPointerDown);
  }

  function close() {
    if (!active) return;
    active = false;
    stop();
    releaseAll();
    stopListening();
    overlay.remove();
    forgetRun();
    unlockPage();
    announcer.textContent = "Modo juego cerrado.";
  }

  function stopListening() {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", releaseAll);
    window.removeEventListener("resize", onResize);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  }

  function forgetRun() {
    hook = click = null;
    level = body = station = scene = section = boss = null;
    overlay = world = player = image = mask = rope = null;
    hint = progress = scoreboard = factLabel = contactPanel = summary = goalNode = null;
    pixelBackground = darkness = light = bossNode = bossHealth = playhead = null;
    backgrounds = [];
    items = [];
    itemNodes = [];
    anchorNodes = [];
    enemyNodes = [];
    movingNodes = [];
    fallingNodes = [];
    signs.clear();
  }

  function unlockPage() {
    for (const node of inertNodes) node.inert = false;
    inertNodes = [];
    document.documentElement.classList.remove("game-mode");
    window.scrollTo({ top: savedScroll, behavior: "instant" });
    button.setAttribute("aria-pressed", "false");
    button.focus({ preventScroll: true });
  }

  button.addEventListener("click", () => {
    if (active) close();
    else open();
  });

  // Test hook only (?debug-game): place the player and read the state
  if (new URLSearchParams(location.search).has("debug-game")) {
    window.__game = {
      goTo(x, y) {
        body = { ...physics.createBody({ x, y, ...BOX }) };
      },
      state: () => ({ body, scene, station: station && station.id, level, clock }),
    };
  }

  button.hidden = false;
})();
