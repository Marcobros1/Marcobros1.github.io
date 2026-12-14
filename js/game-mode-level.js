(function (root) {
  "use strict";

  // y grows downward and everything is placed relative to LAYOUT.ground

  const LAYOUT = {
    ground: 560,
    introStart: 260,
    wordGap: 40,
    letterWidth: 25,
    stationWidth: 900,
    spacing: 240,
    contactWidth: 1100,
    lookAhead: 160,
    smoothing: 6,          // higher reaches the target sooner (1/s)
  };

  // Staggered so each step is reachable with a full jump (about 170 px)
  const INTRO_STEPS = [80, 150, 220, 290];
  // A full jump covers about 250 px, so it always lands on the next word, not behind it
  const NARROWEST_WORD = 90;
  const WIDEST_WORD = 170;
  const INTRO_TOP_WIDTH = 360;
  const SPACE_AFTER_INTRO = 200;

  const SIGN = { distanceFromBase: 340, elevation: 330, width: 540, height: 304 };

  const SPAWN_X = 70;
  const CHECKPOINT_MARGIN = 120;

  function buildLevel(projects, words, options = {}) {
    const parts = { platforms: [], gaps: [], loops: [], mazes: [], anchors: [], enemies: [], sections: [] };

    const intro = placeIntro(words, parts.platforms);
    const run = placeStations(projects, intro.end, parts, options.seed || 1);
    const boss = buildBoss({ ...parts, x: run.end, ground: LAYOUT.ground });
    const goal = { x: boss.end + LAYOUT.spacing };
    const width = goal.x + LAYOUT.contactWidth;
    placeGround(parts.platforms, parts.gaps, width);

    return { width, ground: LAYOUT.ground, intro, stations: run.stations, goal, boss, ...parts };
  }

  function placeIntro(words, platforms) {
    let x = LAYOUT.introStart;
    words.forEach((text, i) => {
      const isTop = i === words.length - 1;
      const width = isTop ? INTRO_TOP_WIDTH : wordWidth(text);
      const height = INTRO_STEPS[i % INTRO_STEPS.length];
      platforms.push({ type: "intro", text, x, y: LAYOUT.ground - height, width });
      x += width + LAYOUT.wordGap;
    });
    x += SPACE_AFTER_INTRO;
    return { start: 0, end: x + LAYOUT.spacing };
  }

  function wordWidth(text) {
    return clamp(text.length * LAYOUT.letterWidth, NARROWEST_WORD, WIDEST_WORD);
  }

  function placeStations(projects, from, parts, seed) {
    const sceneRandom = seededRandom(seed);
    const stations = [];
    let x = from;
    projects.forEach((project, i) => {
      x = placeSectionBefore(project, x, parts);
      const sceneSeed = Math.floor(sceneRandom() * 1e9) + 1;
      const station = placeStation(project, i, x, sceneSeed, parts);
      stations.push(station);
      x = station.end + LAYOUT.spacing;
    });
    return { stations, end: x };
  }

  function placeSectionBefore(project, x, parts) {
    const type = SECTION_BEFORE[project.id];
    if (!type) return x;
    const length = BUILD_SECTION[type]({ ...parts, x, ground: LAYOUT.ground });
    parts.sections.push({ type, start: x, end: x + length });
    return x + length + LAYOUT.spacing;
  }

  function placeStation(project, index, start, seed, parts) {
    const scene = SCENE_OF[project.id] || null;
    const buildScene = scene && BUILD_SCENE[scene];
    const context = { ...parts, x: start, ground: LAYOUT.ground, id: project.id, seed };
    const sceneWidth = buildScene ? buildScene(context) : 0;
    const base = start + sceneWidth;

    const hazard = HAZARDS[project.id] || {};
    placeSteps(STEPS[index % STEPS.length], base, hazard, parts.platforms);
    const sign = { type: "project", id: project.id, x: base + SIGN.distanceFromBase, y: LAYOUT.ground - SIGN.elevation, width: SIGN.width, height: SIGN.height };
    parts.platforms.push(sign);
    placeHazards(hazard, sign, base, parts);

    return { ...project, start, end: base + LAYOUT.stationWidth, base, scene };
  }

  function placeSteps(steps, base, hazard, platforms) {
    steps.forEach((stepSpec, i) => {
      const y = LAYOUT.ground - stepSpec.height;
      const platform = { type: "step", x: base + stepSpec.x, y, width: stepSpec.width };
      if (hazard.falls && i === 1) platform.falling = { y0: y, state: "idle", t: 0 };
      platforms.push(platform);
    });
  }

  function placeHazards(hazard, sign, base, parts) {
    if (hazard.enemy) {
      parts.enemies.push({ text: hazard.enemy, from: sign.x + 260, to: sign.x + sign.width, y: sign.y - 22, width: 56, height: 22, speed: 90 });
    }
    if (hazard.gap) parts.gaps.push({ x: base + 430, width: 260 });
  }

  function buildBoss(context) {
    const start = context.x;
    const ground = context.ground;
    context.platforms.push(
      { type: "boss", boss: true, x: start + 110, y: ground - 110, width: 180 },
      { type: "boss", boss: true, x: start + 410, y: ground - 260, width: 170 },
      { type: "boss", boss: true, x: start + 720, y: ground - 390, width: 220 },
    );
    context.anchors.push(
      { x: start + 330, y: ground - 410, boss: true },
      { x: start + 730, y: ground - 560, boss: true },
    );
    return { start, end: start + 1050, x: start + 840, y: ground - 500, width: 190, height: 120 };
  }

  function placeGround(platforms, gaps, width) {
    const sortedGaps = [...gaps].sort((first, second) => first.x - second.x);
    let from = 0;
    for (const gap of sortedGaps) {
      platforms.push(groundSegment(from, gap.x));
      from = gap.x + gap.width;
    }
    platforms.push(groundSegment(from, width));
  }

  function groundSegment(from, to) {
    return { type: "ground", solid: true, x: from, y: LAYOUT.ground, width: to - from };
  }

  const STEPS = [
    [{ x: 0, height: 115, width: 220 }, { x: 180, height: 225, width: 220 }],
    [{ x: 0, height: 80, width: 160 }, { x: 130, height: 160, width: 150 }, { x: 250, height: 245, width: 140 }],
    [{ x: 30, height: 140, width: 180 }, { x: 200, height: 240, width: 170 }],
    [{ x: 0, height: 70, width: 200 }, { x: 150, height: 150, width: 120 }, { x: 240, height: 235, width: 150 }],
  ];

  const HAZARDS = {
    "hugos-smoke-sauna": { enemy: "null", gap: true },
    "game-gallery": { enemy: "{ }", falls: true },
    "eternal-waves": { enemy: "NaN", gap: true },
    rastro: { enemy: "undefined", falls: true },
    "fitval-web": { enemy: "null", falls: true },
  };

  const SECTION_BEFORE = {
    "hugos-smoke-sauna": "climb",
    randomazer: "descent",
    "eternal-waves": "fast",
    rastro: "dark",
  };

  const BUILD_SECTION = {
    climb(context) {
      for (let i = 0; i < 5; i++) {
        context.platforms.push({ type: "stair", x: context.x + 60 + i * 200, y: context.ground - 80 - i * 70, width: 150 });
      }
      context.gaps.push({ x: context.x + 20, width: 1000 });
      return 1100;
    },
    descent(context) {
      context.platforms.push({ type: "stair", access: true, x: context.x + 40, y: context.ground - 120, width: 160 });
      context.platforms.push({ type: "stair", access: true, x: context.x + 200, y: context.ground - 250, width: 140 });
      for (let i = 0; i < 5; i++) {
        context.platforms.push({ type: "stair", x: context.x + 420 + i * 190, y: context.ground - 330 + i * 60, width: 140 });
      }
      context.gaps.push({ x: context.x + 380, width: 900 });
      return 1380;
    },
    fast(context) {
      for (let i = 0; i < 4; i++) {
        const extraHeight = (i % 2) * 40;
        context.platforms.push({ type: "conveyor", conveyor: 260, x: context.x + 60 + i * 420, y: context.ground - 90 - extraHeight, width: 330 });
      }
      context.gaps.push({ x: context.x + 40, width: 1660 });
      return 1800;
    },
    dark(context) {
      for (let i = 0; i < 4; i++) {
        const extraHeight = (i % 2) * 60;
        context.platforms.push({ type: "stair", x: context.x + 80 + i * 260, y: context.ground - 90 - extraHeight, width: 170 });
      }
      context.enemies.push({ text: "undefined", from: context.x + 300, to: context.x + 760, y: context.ground - 22, width: 80, height: 22, speed: 80 });
      return 1200;
    },
  };

  function sectionAt(level, body) {
    const x = center(body);
    const section = level.sections.find((candidate) => x >= candidate.start && x < candidate.end);
    return section ? section.type : null;
  }

  const SCENE_OF = {
    "your-mask": "mask",
    randomazer: "maze",
    "hooking-to-top": "wall",
    "pied-piper-vr": "floating",
    pixelizador: "pixel",
    brloop: "wave",
  };

  const BUILD_SCENE = {
    // Ledges are 180 px apart, more than a jump (about 165), so only the hook gets you up
    wall(context) {
      const ground = context.ground;
      const ledges = [
        { x: context.x + 200, y: ground - 150, width: 200 },
        { x: context.x + 460, y: ground - 330, width: 240 },
        { x: context.x + 760, y: ground - 510, width: 280 },
      ];
      for (const ledge of ledges) context.platforms.push({ type: "ledge", id: context.id, ...ledge });
      // Anchors sit slightly behind the next ledge's edge, so the swing drops onto it instead of overshooting
      context.anchors.push(
        { x: context.x + 540, y: ground - 520, id: context.id },
        { x: context.x + 840, y: ground - 700, id: context.id },
      );
      return 1150;
    },
    maze(context) {
      const maze = mazeWithExit(context.x + 120, context.ground, context.seed);
      context.platforms.push(...maze.cells, maze.exit);
      context.gaps.push(maze.gap);
      context.mazes.push({ id: context.id, ...maze });
      return maze.end - context.x + 160;
    },
    floating(context) {
      const count = 4;
      const spacing = 210;
      const start = context.x + 160;
      for (let i = 0; i < count; i++) {
        const extraHeight = (i % 2) * 30;
        context.platforms.push(moving({
          type: "floating", x: start + i * spacing, y: context.ground - 110 - extraHeight, width: 120,
          moving: { amplitude: 34, period: 2.6, phase: (i * Math.PI) / 2 },
        }));
      }
      context.gaps.push({ x: start - 40, width: count * spacing + 10 });
      return 160 + count * spacing + 140;
    },
    wave(context) {
      const perLoop = 4;
      const spacing = 170;
      const turns = 2;
      const length = perLoop * spacing;
      const start = context.x + 160;
      for (let turn = 0; turn < turns; turn++) {
        for (let i = 0; i < perLoop; i++) {
          context.platforms.push(moving({
            type: "wave", wave: context.id, x: start + turn * length + i * spacing, y: context.ground - 100, width: 100,
            moving: { amplitude: 40, period: 2, phase: (-2 * Math.PI * i) / perLoop },
          }));
        }
      }
      context.loops.push({ id: context.id, start, length, turns });
      context.gaps.push({ x: start - 40, width: turns * length - spacing + 100 + 60 });
      return 160 + turns * length + 140;
    },
    mask: () => 0,
    pixel(context) {
      const blocks = [{ x: 0, height: 60 }, { x: 90, height: 120 }, { x: 180, height: 60 }];
      for (const block of blocks) {
        context.platforms.push({ type: "block", x: context.x + 120 + block.x, y: context.ground - block.height, width: 60 });
      }
      return 520;
    },
  };

  function moving(platform) {
    return { ...platform, moving: { ...platform.moving, x0: platform.x, y0: platform.y } };
  }

  const BOSS_ATTACKS = ["hook", "jump", "hook"];

  function createBoss() {
    return { health: BOSS_ATTACKS.length, next: BOSS_ATTACKS[0], defeated: false };
  }

  function hitBoss(boss, attack) {
    if (boss.defeated || attack !== boss.next) return boss;
    const health = boss.health - 1;
    if (health === 0) return { health: 0, next: null, defeated: true };
    const hitsLanded = BOSS_ATTACKS.length - health;
    return { health, next: BOSS_ATTACKS[hitsLanded], defeated: false };
  }

  function resetBoss() {
    return createBoss();
  }

  function platformPosition(platform, time) {
    const oscillation = platform.moving;
    const angle = (2 * Math.PI * time) / oscillation.period + oscillation.phase;
    const y = oscillation.y0 + oscillation.amplitude * Math.sin(angle);
    // Round to hundredths: otherwise y drifts in the last decimal after a period
    return { x: oscillation.x0, y: Math.round(y * 100) / 100 };
  }

  // Platforms are moved in place because the physics compares support by reference
  function movePlatforms(level, time, body) {
    let carried = body;
    for (const platform of level.platforms) {
      if (!platform.moving) continue;
      const position = platformPosition(platform, time);
      const ridesIt = carried && carried.onGround && carried.support === platform;
      if (ridesIt) {
        carried = { ...carried, x: carried.x + position.x - platform.x, y: carried.y + position.y - platform.y };
      }
      platform.x = position.x;
      platform.y = position.y;
    }
    return carried;
  }

  function enemyPosition(enemy, time) {
    const path = Math.max(1, enemy.to - enemy.width - enemy.from);
    const progress = (time * enemy.speed) % (2 * path);
    const goingOut = progress <= path;
    const offset = goingOut ? progress : 2 * path - progress;
    return { x: enemy.from + offset, y: enemy.y, direction: goingOut ? 1 : -1 };
  }

  const ENEMY_HIT_MARGIN = 4;

  function touchesEnemy(body, enemy, time) {
    const position = enemyPosition(enemy, time);
    const margin = ENEMY_HIT_MARGIN;
    const overlapsX = body.x + margin < position.x + enemy.width && body.x + body.width - margin > position.x;
    const overlapsY = body.y + margin < position.y + enemy.height && body.y + body.height - margin > position.y;
    return overlapsX && overlapsY;
  }

  const FALL = { warning: 0.5, gravity: 1400, gone: 2.5 };

  // Modified in place because the physics compares support by reference
  function stepFallingPlatforms(platforms, body, dt) {
    for (const platform of platforms) {
      if (platform.falling) advanceFall(platform, body, dt);
    }
  }

  function advanceFall(platform, body, dt) {
    const fall = platform.falling;
    if (fall.state === "idle") {
      const steppedOn = body && body.onGround && body.support === platform;
      if (steppedOn) setState(fall, "shaking");
      return;
    }
    fall.t += dt;
    if (fall.state === "shaking" && fall.t >= FALL.warning) {
      setState(fall, "falling");
    } else if (fall.state === "falling") {
      platform.y = fall.y0 + 0.5 * FALL.gravity * fall.t * fall.t;
      if (fall.t >= FALL.gone) {
        setState(fall, "idle");
        platform.y = fall.y0;
      }
    }
  }

  function setState(fall, state) {
    fall.state = state;
    fall.t = 0;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(value, max));
  }

  function center(body) {
    return body.x + body.width / 2;
  }

  // With smooth it approaches exponentially, independent of the frame rate
  function sideCamera({ camera, playerX, direction, view, level, dt, smooth }) {
    const max = Math.max(0, level.width - view);
    const target = clamp(playerX + direction * LAYOUT.lookAhead - view / 2, 0, max);
    if (!smooth) return target;
    const fractionOfTheWay = 1 - Math.exp(-LAYOUT.smoothing * dt);
    const next = camera + (target - camera) * fractionOfTheWay;
    return clamp(next, 0, max);
  }

  function stationAt(level, body) {
    const x = center(body);
    return level.stations.find((station) => x >= station.start && x < station.end) || null;
  }

  function sceneAt(level, body) {
    const station = stationAt(level, body);
    return station ? station.scene : null;
  }

  function checkpoint(level, x) {
    let point = SPAWN_X;
    for (const station of level.stations) {
      if (x >= station.start) point = station.start - CHECKPOINT_MARGIN;
    }
    return point;
  }

  function hasArrived(level, body) {
    return center(body) >= level.goal.x;
  }

  function clampToLevel(body, level) {
    const max = level.width - body.width;
    if (body.x >= 0 && body.x <= max) return body;
    return { ...body, x: clamp(body.x, 0, max), vx: 0 };
  }

  // Simulate full jumps with the real physics, so the reachability rule never drifts from it
  const physicsApi = () => root.GameModePhysics || (typeof require === "function" ? require("./game-mode-physics.js") : null);
  const BOX = { width: 40, height: 52 };
  const SIMULATION_DT = 1 / 60;
  const JUMP_BUTTON_FRAMES = 30;
  const JUMP_FRAMES = 150;
  const HOOK_FRAMES = 260;
  const MAX_JUMP_HEIGHT = 165;
  const MAX_JUMP_DISTANCE = 330;
  const FALL_OF_NO_RETURN = 200;
  const RUN_UP_WIDTH = 120;

  function reachable(from, to) {
    if (to.y < from.y - MAX_JUMP_HEIGHT) return false;
    const tooFarRight = to.x > from.x + from.width + MAX_JUMP_DISTANCE;
    const tooFarLeft = to.x + to.width < from.x - MAX_JUMP_DISTANCE;
    if (tooFarRight || tooFarLeft) return false;

    const physics = physicsApi();
    for (const takeoffX of takeoffPoints(from, to)) {
      for (const heading of [1, -1]) {
        if (jumpLands(physics, from, to, takeoffX, heading)) return true;
      }
    }
    return false;
  }

  function takeoffPoints(from, to) {
    const { left, right } = takeoffEdges(from);
    const targetEnd = to.x + to.width;
    const candidates = [left, right, to.x - 70, to.x - 20, targetEnd - 20, targetEnd + 30];
    return new Set(candidates.map((x) => clamp(x, left, right)));
  }

  function takeoffEdges(platform) {
    return {
      left: platform.x + 2 - BOX.width / 2,
      right: platform.x + platform.width - 2 - BOX.width / 2,
    };
  }

  function bodyStandingOn(physics, platform, x) {
    const body = physics.createBody({ x, y: platform.y - BOX.height, ...BOX });
    return { ...body, onGround: true, support: platform };
  }

  function axisTowards(body, target, heading) {
    const centerX = body.x + BOX.width / 2;
    const overTarget = centerX > target.x + 6 && centerX < target.x + target.width - 6;
    const aboveTarget = body.y + BOX.height < target.y;
    return overTarget && aboveTarget ? 0 : heading;
  }

  function hasFallen(body, from, to) {
    return body.y > Math.max(from.y, to.y) + FALL_OF_NO_RETURN;
  }

  function jumpLands(physics, from, to, takeoffX, heading) {
    const runUp = from.width >= RUN_UP_WIDTH;
    let body = bodyStandingOn(physics, from, takeoffX);
    body.vx = runUp ? heading * physics.CONFIG.runSpeed : 0;
    for (let frame = 0; frame < JUMP_FRAMES; frame++) {
      const input = { axis: axisTowards(body, to, heading), jump: frame < JUMP_BUTTON_FRAMES };
      body = physics.step(body, input, [from, to], SIMULATION_DT);
      if (body.onGround && body.support === to) return true;
      const backAtStart = frame > 2 && body.onGround && body.support === from;
      if (backAtStart || hasFallen(body, from, to)) return false;
    }
    return false;
  }

  function reachableWithHook(from, to, anchors) {
    const physics = physicsApi();
    const { left, right } = takeoffEdges(from);
    const heading = to.x + to.width / 2 > from.x + from.width / 2 ? 1 : -1;
    for (const takeoffX of new Set([left, right, (left + right) / 2])) {
      for (const hookFrame of [10, 18, 26]) {
        for (let releaseAfter = 4; releaseAfter < 120; releaseAfter += 4) {
          const attempt = { takeoffX, heading, hookFrame, releaseAfter };
          const result = simulateSwing(physics, from, to, anchors, attempt);
          if (result === "lands") return true;
          if (result === "no-hook") break;
        }
      }
    }
    return false;
  }

  function simulateSwing(physics, from, to, anchors, { takeoffX, heading, hookFrame, releaseAfter }) {
    let body = bodyStandingOn(physics, from, takeoffX);
    let hook = null;
    let hooked = false;
    for (let frame = 0; frame < HOOK_FRAMES; frame++) {
      if (!hooked && frame === hookFrame) {
        const anchor = physics.findAnchor(body, anchors, heading);
        if (!anchor) break;
        hook = physics.attachHook(body, anchor);
        hooked = true;
      }
      if (hook && frame >= hookFrame + releaseAfter) {
        body = physics.releaseHook(body);
        hook = null;
      }
      if (hook) {
        ({ body, hook } = physics.hangingStep(body, hook, { axis: heading, up: true }, [from, to], SIMULATION_DT));
      } else {
        const input = { axis: axisTowards(body, to, heading), jump: frame < JUMP_BUTTON_FRAMES };
        body = physics.step(body, input, [from, to], SIMULATION_DT);
      }
      if (body.onGround && body.support === to) return "lands";
      const landedAfterRelease = hooked && !hook && body.onGround;
      if (landedAfterRelease || hasFallen(body, from, to)) break;
    }
    return hooked ? "misses" : "no-hook";
  }

  const MAX_HOOK_DISTANCE = 600;

  // Moving platforms count at their centre position: the player can wait for them
  function reachableFrom(platforms, start, anchors = []) {
    const atRest = platforms.map(restingPosition);
    const first = atRest[platforms.indexOf(start)];
    const seen = new Set([first]);
    const pending = [first];
    while (pending.length) {
      const current = pending.shift();
      for (const candidate of atRest) {
        if (seen.has(candidate) || !canGetFromTo(current, candidate, anchors)) continue;
        seen.add(candidate);
        pending.push(candidate);
      }
    }
    return new Set([...seen].map((platform) => platform.original || platform));
  }

  function restingPosition(platform) {
    if (!platform.moving) return platform;
    return { ...platform, x: platform.moving.x0, y: platform.moving.y0, original: platform };
  }

  // Try the hook only when anchors are near: its simulation is expensive
  function canGetFromTo(from, to, anchors) {
    if (reachable(from, to)) return true;
    const near = to.x < from.x + from.width + MAX_HOOK_DISTANCE && to.x + to.width > from.x - MAX_HOOK_DISTANCE;
    return near && anchors.length > 0 && hasAnchorNear(from, anchors) && reachableWithHook(from, to, anchors);
  }

  function hasAnchorNear(platform, anchors) {
    return anchors.some((anchor) => {
      const nearInX = anchor.x > platform.x - 400 && anchor.x < platform.x + platform.width + 400;
      const above = anchor.y < platform.y && anchor.y > platform.y - 450;
      return nearInX && above;
    });
  }

  function isLevelCompletable(level) {
    const grounds = level.platforms.filter((platform) => platform.type === "ground");
    const start = grounds.find((ground) => ground.x === 0);
    const last = grounds.find((ground) => ground.x + ground.width >= level.width);
    const seen = reachableFrom(level.platforms, start, level.anchors || []);
    const signs = level.platforms.filter((platform) => platform.type === "project");
    return seen.has(last) && signs.every((sign) => seen.has(sign));
  }

  const MAZE = { columns: 7, rows: 4, step: 140, cell: 100, rowHeight: 105 };
  const CLIMB_PROBABILITY = 0.45;
  const DEAD_END_PROBABILITY = 0.3;
  const MAZE_ATTEMPTS = 20;

  // If a seed ever yields no exit, try the next one instead of leaving an impossible section
  function mazeWithExit(x, ground, initialSeed) {
    let seed = initialSeed;
    let maze = generateMaze({ x, ground, seed });
    for (let attempt = 0; attempt < MAZE_ATTEMPTS && !mazeHasExit(maze); attempt++) {
      seed += 1;
      maze = generateMaze({ x, ground, seed });
    }
    return maze;
  }

  function generateMaze({ x, ground, seed }) {
    const random = seededRandom(seed);
    const occupied = tracePath(random);
    addDeadEnds(occupied, random);

    const cells = [...occupied].map((key) => {
      const [row, column] = key.split(",").map(Number);
      return { type: "maze", row, col: column, x: x + column * MAZE.step, y: ground - row * MAZE.rowHeight, width: MAZE.cell };
    });
    const exit = { type: "maze", exit: true, x: x + MAZE.columns * MAZE.step, y: ground - MAZE.rows * MAZE.rowHeight, width: 160 };
    const end = exit.x + exit.width;
    const gap = { x: x - 20, width: exit.x + 20 - x };
    const entrance = { type: "ground", solid: true, x: x - 320, y: ground, width: 300 };
    return { seed, start: x, end, cells, exit, gap, entrance };
  }

  function tracePath(random) {
    const lastColumn = MAZE.columns - 1;
    const occupied = new Set();
    let row = 1;
    let column = 0;
    occupied.add(`${row},${column}`);
    while (row < MAZE.rows || column < lastColumn) {
      // The order of random() calls matters: the same seed must always give the same maze
      const climb = row < MAZE.rows && (column === lastColumn || random() < CLIMB_PROBABILITY);
      if (climb) {
        row++;
        const drift = Math.floor(random() * 3) - 1;
        column = clamp(column + drift, 0, lastColumn);
      } else {
        column++;
      }
      occupied.add(`${row},${column}`);
    }
    return occupied;
  }

  function addDeadEnds(occupied, random) {
    for (let row = 1; row <= MAZE.rows; row++) {
      for (let column = 0; column < MAZE.columns; column++) {
        if (random() < DEAD_END_PROBABILITY) occupied.add(`${row},${column}`);
      }
    }
  }

  function mazeHasExit(maze) {
    const platforms = [maze.entrance, ...maze.cells, maze.exit];
    return reachableFrom(platforms, maze.entrance).has(maze.exit);
  }

  // Seeded linear congruential generator: same seed, same sequence in [0, 1)
  const RANDOM_MODULUS = 4294967296;
  function seededRandom(seed) {
    let state = Math.floor(seed) % RANDOM_MODULUS;
    return () => {
      state = (state * 1664525 + 1013904223) % RANDOM_MODULUS;
      return state / RANDOM_MODULUS;
    };
  }

  const FACTS = [
    { id: "intro", text: "Profesor de Unity desde 2024" },
    { id: "your-mask", text: "Nota 10" },
    { id: "hooking-to-top", text: "Team Lead de un equipo de 7" },
    { id: "hugos-smoke-sauna", text: "35 iteraciones, entregado en plazo" },
    { id: "pied-piper-vr", text: "60 FPS en Meta Quest 3" },
    { id: "game-gallery", text: "Cinco juegos publicados en itch.io" },
    { id: "pixelizador", text: "~60 FPS en una RX 6800M" },
    { id: "brloop", text: "180 pruebas" },
    { id: "rastro", text: "API REST con 8 endpoints" },
  ];
  const ITEM_SIZE = 24;
  const FALLBACK_TOP = { x: 200, width: 100 };

  function placeCollectibles(level, facts) {
    const words = level.platforms.filter((platform) => platform.type === "intro");
    const top = words.at(-1) || { ...FALLBACK_TOP, y: level.ground };
    return facts.map((fact, i) => {
      const sign = level.platforms.find((platform) => platform.type === "project" && platform.id === fact.id);
      const base = sign || top;
      return { x: collectibleX(base, Boolean(sign), i), y: base.y - 40, fact, taken: false };
    });
  }

  function collectibleX(base, isSign, index) {
    const slot = index % 3;
    if (isSign) return base.x + 120 + slot * 140;
    return base.x + base.width / 2 - 30 + slot * 20;
  }

  function collect(items, body) {
    const newlyTaken = [];
    const list = items.map((item) => {
      if (item.taken || !touchesItem(body, item)) return item;
      const taken = { ...item, taken: true };
      newlyTaken.push(taken);
      return taken;
    });
    return { items: list, newlyTaken };
  }

  function touchesItem(body, item) {
    const overlapsX = body.x < item.x + ITEM_SIZE && body.x + body.width > item.x;
    const overlapsY = body.y < item.y + ITEM_SIZE && body.y + body.height > item.y;
    return overlapsX && overlapsY;
  }

  function counter(items) {
    const taken = items.filter((item) => item.taken).length;
    return `${taken} / ${items.length}`;
  }

  const api = {
    LAYOUT, buildLevel, sideCamera, stationAt, hasArrived, clampToLevel,
    reachable, reachableFrom, isLevelCompletable, generateMaze, mazeHasExit,
    platformPosition, movePlatforms, sceneAt, checkpoint,
    FACTS, placeCollectibles, collect, counter,
    enemyPosition, touchesEnemy, stepFallingPlatforms, sectionAt,
    createBoss, hitBoss, resetBoss, seededRandom,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GameModeLevel = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
