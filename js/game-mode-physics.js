(function (root) {
  "use strict";

  // Units are px and seconds, and y grows downward. Functions return a new body instead of mutating it.

  const CONFIG = {
    gravity: 2400,
    maxFallSpeed: 1100,
    jumpSpeed: 900,        // about 170 px high with the button held
    jumpCutFactor: 0.45,   // vertical speed multiplier when released while rising
    runSpeed: 340,
    acceleration: 2600,
    airAcceleration: 1600,
    braking: 3000,
    coyoteTime: 0.1,       // s after leaving an edge in which a jump still works
    jumpBuffer: 0.12,      // s that a press made before landing is remembered
    supportMargin: 6,      // px: platforms that rise slightly with the scroll do not drop the player
    hookReach: 380,
    hookPush: 900,
    hookReelSpeed: 260,
    minRopeLength: 90,
  };

  const MIN_ANCHOR_HEIGHT = 10;
  const ANCHOR_BEHIND_MARGIN = 60;
  // Platforms are measured with decimals, so heights closer than this are equal
  const SAME_HEIGHT = 1;

  // airTime starts at Infinity, so a body spawned mid-air gets no coyote time
  function createBody({ x, y, width, height }) {
    return {
      x, y, width, height,
      vx: 0, vy: 0,
      onGround: false,
      airTime: Infinity,
      jumpBuffer: 0,
      jumpHeld: false,
      jumpWasCut: false,
      support: null,
      dropThroughY: null,
    };
  }

  // Platforms are compared by edge height, not by reference: the browser re-measures them as new objects every frame
  function step(body, input, platforms, dt, cfg = CONFIG) {
    const next = { dropThroughY: null, ...body };
    if (next.onGround) next.airTime = 0;

    dropThrough(next, input.down, cfg);
    accelerateHorizontally(next, input.axis, dt, cfg);
    jump(next, input.jump, dt, cfg);
    next.vy = Math.min(next.vy + cfg.gravity * dt, cfg.maxFallSpeed);

    const feetBefore = next.y + next.height;
    const conveyorPush = conveyorSpeed(next);
    next.x += (next.vx + conveyorPush) * dt;
    next.y += next.vy * dt;

    const support = next.vy >= 0 ? findSupport(next, feetBefore, platforms, cfg) : null;
    if (support) {
      next.y = support.y - next.height;
      next.vy = 0;
      next.airTime = 0;
      next.jumpWasCut = false;
    } else {
      next.airTime += dt;
    }
    next.onGround = Boolean(support);
    next.support = support;
    return next;
  }

  // Only on press, not hold, or it would drop through every platform at once. The ground is solid
  function dropThrough(body, down, cfg) {
    const downPressed = Boolean(down) && !body.downHeld;
    body.downHeld = Boolean(down);
    if (downPressed && body.onGround && body.support && !body.support.solid) {
      body.dropThroughY = body.support.y;
      body.onGround = false;
    }
    if (body.dropThroughY === null) return;
    const feetBelow = body.y + body.height > body.dropThroughY + cfg.supportMargin;
    if (feetBelow) body.dropThroughY = null;
  }

  function accelerateHorizontally(body, axis, dt, cfg) {
    const grip = horizontalGrip(body, axis, cfg);
    body.vx = approach(body.vx, axis * cfg.runSpeed, grip * dt);
  }

  function horizontalGrip(body, axis, cfg) {
    if (axis === 0) return cfg.braking;
    if (body.onGround) return cfg.acceleration;
    return cfg.airAcceleration;
  }

  function approach(value, target, amount) {
    if (value < target) return Math.min(value + amount, target);
    return Math.max(value - amount, target);
  }

  function jump(body, jumpInput, dt, cfg) {
    // Jump buffer: only the press (not holding) loads the jump, and it expires after cfg.jumpBuffer seconds
    const pressed = jumpInput && !body.jumpHeld;
    body.jumpHeld = jumpInput;
    body.jumpBuffer = pressed ? cfg.jumpBuffer : Math.max(0, body.jumpBuffer - dt);

    // Coyote time. airTime goes to Infinity on jump, so it cannot jump twice
    const canJump = body.onGround || body.airTime < cfg.coyoteTime;
    if (body.jumpBuffer > 0 && canJump) {
      body.vy = -cfg.jumpSpeed;
      body.onGround = false;
      body.airTime = Infinity;
      body.jumpBuffer = 0;
      body.jumpWasCut = false;
    }

    // Variable jump: releasing while rising cuts the speed once
    const rising = body.vy < 0;
    if (!jumpInput && rising && !body.jumpWasCut) {
      body.vy *= cfg.jumpCutFactor;
      body.jumpWasCut = true;
    }
  }

  function conveyorSpeed(body) {
    const onConveyor = body.onGround && body.support && body.support.conveyor;
    return onConveyor ? body.support.conveyor : 0;
  }

  // Compare the feet before and after the step, so a fast fall cannot tunnel through a platform. The highest one wins
  function findSupport(body, feetBefore, platforms, cfg) {
    const feetAfter = body.y + body.height;
    let best = null;
    for (const platform of platforms) {
      if (!overlapsInX(body, platform)) continue;
      if (isDroppingThrough(body, platform)) continue;
      const crossesEdge = feetBefore <= platform.y + cfg.supportMargin && feetAfter >= platform.y;
      const isHigher = !best || platform.y < best.y;
      if (crossesEdge && isHigher) best = platform;
    }
    return best;
  }

  function overlapsInX(body, platform) {
    return body.x + body.width > platform.x && body.x < platform.x + platform.width;
  }

  function isDroppingThrough(body, platform) {
    return body.dropThroughY !== null && Math.abs(platform.y - body.dropThroughY) < SAME_HEIGHT;
  }

  function projectBelow(body, platforms) {
    if (!body.onGround) return null;
    const feet = body.y + body.height;
    const center = body.x + body.width / 2;
    for (const platform of platforms) {
      if (platform.type !== "project") continue;
      const centerAbove = center >= platform.x && center <= platform.x + platform.width;
      if (centerAbove && Math.abs(platform.y - feet) < SAME_HEIGHT) return platform;
    }
    return null;
  }

  // Pendulum with the angle as state: 0 hangs vertically, positive is to the right.
  // Semi-implicit Euler on the angle conserves energy far better than correcting the box against the rope.

  function centerOf(body) {
    return { x: body.x + body.width / 2, y: body.y + body.height / 2 };
  }

  function findAnchor(body, anchors, facing, point, cfg = CONFIG) {
    const center = centerOf(body);
    let best = null;
    let bestDistance = Infinity;
    for (const anchor of anchors) {
      const toAnchorX = anchor.x - center.x;
      const toAnchorY = anchor.y - center.y;
      const isAbove = toAnchorY <= -MIN_ANCHOR_HEIGHT;
      const distance = Math.hypot(toAnchorX, toAnchorY);
      if (!isAbove || distance > cfg.hookReach) continue;
      const isBehind = toAnchorX * facing < -ANCHOR_BEHIND_MARGIN;
      if (!point && isBehind) continue;
      const score = point ? Math.hypot(anchor.x - point.x, anchor.y - point.y) : distance;
      if (score < bestDistance) {
        best = anchor;
        bestDistance = score;
      }
    }
    return best;
  }

  // Hooking keeps only the velocity component tangent to the rope
  function attachHook(body, anchor) {
    const center = centerOf(body);
    const fromAnchorX = center.x - anchor.x;
    const fromAnchorY = center.y - anchor.y;
    // At least 1 px: a zero length would divide by zero when computing omega
    const length = Math.max(1, Math.hypot(fromAnchorX, fromAnchorY));
    const angle = Math.atan2(fromAnchorX, fromAnchorY);
    const tangentSpeed = body.vx * Math.cos(angle) - body.vy * Math.sin(angle);
    return { anchor, length, angle, omega: tangentSpeed / length };
  }

  function hangingStep(body, hook, input, platforms, dt, cfg = CONFIG) {
    const nextHook = { ...hook };
    reelRope(nextHook, input, dt, cfg);
    swing(nextHook, input.axis || 0, dt, cfg);

    const next = { ...body, onGround: false, support: null, airTime: Infinity };
    const feetBefore = next.y + next.height;
    placeOnRope(next, nextHook);
    if (input.axis) next.facing = input.axis;

    const support = next.vy >= 0 ? findSupport(next, feetBefore, platforms, cfg) : null;
    if (support) {
      next.y = support.y - next.height;
      next.vy = 0;
      next.onGround = true;
      next.support = support;
      next.airTime = 0;
      return { body: next, hook: null };
    }
    return { body: next, hook: nextHook };
  }

  function reelRope(hook, input, dt, cfg) {
    const change = cfg.hookReelSpeed * dt;
    if (input.up) hook.length = Math.max(cfg.minRopeLength, hook.length - change);
    if (input.down) hook.length = Math.min(cfg.hookReach, hook.length + change);
  }

  // Gravity pulls towards the vertical and the input pushes along the tangent
  function swing(hook, axis, dt, cfg) {
    const gravityPull = -cfg.gravity * Math.sin(hook.angle);
    const playerPush = axis * cfg.hookPush * Math.cos(hook.angle);
    const angularAcceleration = (gravityPull + playerPush) / hook.length;
    hook.omega += angularAcceleration * dt;
    hook.angle += hook.omega * dt;
  }

  function placeOnRope(body, hook) {
    const sin = Math.sin(hook.angle);
    const cos = Math.cos(hook.angle);
    body.x = hook.anchor.x + hook.length * sin - body.width / 2;
    body.y = hook.anchor.y + hook.length * cos - body.height / 2;
    body.vx = hook.length * hook.omega * cos;
    body.vy = -hook.length * hook.omega * sin;
  }

  function releaseHook(body) {
    return { ...body, onGround: false, support: null, airTime: Infinity, jumpBuffer: 0, jumpWasCut: true };
  }

  const api = { CONFIG, createBody, step, projectBelow, findAnchor, attachHook, hangingStep, releaseHook };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GameModePhysics = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
