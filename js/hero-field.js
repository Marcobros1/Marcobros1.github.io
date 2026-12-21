(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  function initHeroField() {
    const hero = document.querySelector(".hero");
    if (!hero) return;

    const canvas = document.createElement("canvas");
    canvas.className = "hero-field";
    canvas.setAttribute("aria-hidden", "true");
    hero.prepend(canvas);
    hero.classList.add("hero--field");

    const context = canvas.getContext("2d");
    const rootStyle = getComputedStyle(document.documentElement);
    const inks = ["--color-glyph-1", "--color-glyph-2", "--color-glyph-3", "--color-glyph-4", "--color-accent-deep"]
      .map((name) => rootStyle.getPropertyValue(name).trim());
    const GLYPH_RAMP = " .:-=+*#%@";
    const CELL_WIDTH = 8;
    const CELL_HEIGHT = 16;
    // At most 1.25 device pixels per CSS pixel: glyphs stay sharp on scaled screens at about half the canvas size
    const MAX_SCALE = 1.25;

    let columns = 0;
    let rows = 0;
    let scale = 1;
    let narrow = false;
    // Characters fade out over FADE_DISTANCE px around each gap, so it reads as a margin, not as jagged cut-outs
    let gaps = [];
    const GAP_PADDING = 12;
    const FADE_DISTANCE = 72;
    let visible = true;
    let running = false;
    // Per-cell values that never change between frames are computed on measure, not every frame
    let masks = new Float32Array(0);
    let fades = new Float32Array(0);
    const pointer = { x: -1e4, y: -1e4 };

    let currentTime = 0;

    function measure() {
      scale = Math.min(window.devicePixelRatio || 1, MAX_SCALE);
      const width = hero.clientWidth;
      const height = hero.clientHeight;
      // Resizing a canvas clears it, so only reassign when the size really changes
      const canvasWidth = Math.round(width * scale);
      const canvasHeight = Math.round(height * scale);
      if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
      if (canvas.height !== canvasHeight) canvas.height = canvasHeight;
      columns = Math.ceil(width / CELL_WIDTH);
      rows = Math.ceil(height / CELL_HEIGHT);
      narrow = width < 960;
      context.font = `${12 * scale}px "Geist Mono", ui-monospace, monospace`;
      context.textBaseline = "top";

      // Measure the actual text, not its container, which spans the full width in a single column
      const heroBox = hero.getBoundingClientRect();
      const boundingBox = (rects) => ({
        left: Math.min(...rects.map((rect) => rect.left)) - heroBox.left - GAP_PADDING,
        right: Math.max(...rects.map((rect) => rect.right)) - heroBox.left + GAP_PADDING,
        top: Math.min(...rects.map((rect) => rect.top)) - heroBox.top - GAP_PADDING,
        bottom: Math.max(...rects.map((rect) => rect.bottom)) - heroBox.top + GAP_PADDING
      });
      // Hidden elements measure 0x0 at the corner and would stretch the gap
      const visibleRects = (selector) => [...hero.querySelectorAll(selector)]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
      gaps = [boundingBox(visibleRects("h1, .hero__sub, .hero__actions .btn, .main-menu a"))];
      const portrait = visibleRects(".ascii-portrait");
      if (portrait.length) gaps.push(boundingBox(portrait));

      masks = new Float32Array(columns * rows);
      fades = new Float32Array(columns * rows);
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const i = row * columns + column;
          masks[i] = narrow ? 0.5 : Math.min(0.75, Math.max(0.3, (column / columns - 0.15) / 0.6));
          fades[i] = gapFade(column, row);
        }
      }
    }

    // 0 inside a gap, 1 at FADE_DISTANCE px or more from all of them, and a smooth ramp in between
    function gapFade(column, row) {
      const x = (column + 0.5) * CELL_WIDTH;
      const y = (row + 0.5) * CELL_HEIGHT;
      let factor = 1;
      for (const gap of gaps) {
        const dx = Math.max(gap.left - x, 0, x - gap.right);
        const dy = Math.max(gap.top - y, 0, y - gap.bottom);
        const distance = Math.min(1, Math.hypot(dx, dy) / FADE_DISTANCE);
        factor = Math.min(factor, distance * distance * (3 - 2 * distance));
      }
      return factor;
    }

    // Cheap continuous noise: three crossed waves, normalised to 0..1
    function noise(column, row, time) {
      const wave = Math.sin(column * 0.09 + time * 0.6) * Math.cos(row * 0.21 - time * 0.4)
        + Math.sin((column + row * 2) * 0.045 + time * 0.3)
        + 0.5 * Math.sin(column * 0.023 - row * 0.11 + time * 0.2);
      return Math.pow((wave + 2.5) / 5, 1.8);
    }

    function paint(time) {
      currentTime = time;
      context.clearRect(0, 0, canvas.width, canvas.height);
      const layers = inks.map(() => []);
      const pointerColumn = pointer.x / CELL_WIDTH;
      const pointerRow = pointer.y / CELL_HEIGHT;

      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
          const i = row * columns + column;
          const fade = fades[i];
          if (fade === 0) continue;
          let intensity = noise(column, row, time) * masks[i];
          const pointerDistance = Math.hypot((column - pointerColumn) * 0.5, row - pointerRow);
          if (pointerDistance < 9) intensity += (1 - pointerDistance / 9) * 0.55;
          if (narrow) intensity = Math.min(intensity, 0.42);
          intensity *= fade;
          if (intensity < 0.26) continue;
          const glyph = Math.min(GLYPH_RAMP.length - 1, Math.floor(intensity * GLYPH_RAMP.length));
          const layer = Math.min(inks.length - 1, Math.floor(intensity * inks.length));
          layers[layer].push(column, row, glyph);
        }
      }

      // One pass per ink, so fillStyle is not changed for every cell
      for (let layerIndex = 0; layerIndex < layers.length; layerIndex++) {
        const layer = layers[layerIndex];
        if (!layer.length) continue;
        context.fillStyle = inks[layerIndex];
        for (let j = 0; j < layer.length; j += 3) {
          context.fillText(GLYPH_RAMP[layer[j + 2]], layer[j] * CELL_WIDTH * scale, layer[j + 1] * CELL_HEIGHT * scale);
        }
      }
    }

    function loop(now) {
      if (!visible || document.hidden || reducedMotion.matches) {
        running = false;
        return;
      }
      // The noise advances with the clock, not with the frame count
      requestAnimationFrame(loop);
      paint(now / 1000);
    }

    function start() {
      if (running || reducedMotion.matches) return;
      running = true;
      requestAnimationFrame(loop);
    }

    if (finePointer.matches) {
      hero.addEventListener("pointermove", (event) => {
        const heroBox = hero.getBoundingClientRect();
        pointer.x = event.clientX - heroBox.left;
        pointer.y = event.clientY - heroBox.top;
      });
      hero.addEventListener("pointerleave", () => {
        pointer.x = -1e4;
        pointer.y = -1e4;
      });
    }

    // A quick jump can report entering and leaving in one batch: only the last entry is current
    new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (visible) start();
    }).observe(hero);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) start();
    });
    // Repaint at the same instant after measuring, so no blank frame shows.
    // The text block is observed too: the level menu moves the gap without resizing the hero.
    const resizeObserver = new ResizeObserver(() => {
      measure();
      paint(currentTime);
    });
    resizeObserver.observe(hero);
    const textBlock = hero.querySelector(".hero__text");
    if (textBlock) resizeObserver.observe(textBlock);
    reducedMotion.addEventListener("change", () => {
      if (reducedMotion.matches) paint(currentTime);
      else start();
    });

    // Canvas text does not trigger font loading: request the font explicitly
    const fontLoaded = document.fonts ? document.fonts.load('12px "Geist Mono"') : Promise.resolve();
    const startField = () => {
      measure();
      paint(reducedMotion.matches ? 12 : performance.now() / 1000);
      start();
    };
    fontLoaded.then(startField, startField);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeroField, { once: true });
  } else {
    initHeroField();
  }
})();
