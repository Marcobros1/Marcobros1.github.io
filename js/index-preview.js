(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function initIndexPreview() {
    const list = document.querySelector(".index");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!list || !finePointer || list.hasAttribute("data-project-select")) return;

    const preview = document.createElement("div");
    preview.className = "index__preview";
    preview.setAttribute("aria-hidden", "true");
    const image = document.createElement("img");
    image.alt = "";
    const veil = document.createElement("canvas");
    veil.className = "index__veil";
    preview.append(image, veil);
    document.body.append(preview);
    const reveal = createAsciiReveal(veil);

    let x = 0;
    let y = 0;
    let targetX = 0;
    let targetY = 0;
    let frame = 0;

    function follow() {
      const easing = reducedMotion.matches ? 1 : 0.18;
      x += (targetX - x) * easing;
      y += (targetY - y) * easing;
      preview.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      frame = Math.abs(targetX - x) > 0.5 || Math.abs(targetY - y) > 0.5 ? requestAnimationFrame(follow) : 0;
    }

    list.addEventListener("pointermove", (event) => {
      targetX = event.clientX + 24;
      targetY = event.clientY - 90;
      if (!preview.classList.contains("is-active")) {
        x = targetX;
        y = targetY;
      }
      if (!frame) frame = requestAnimationFrame(follow);
    });

    for (const row of list.querySelectorAll(".index__row")) {
      row.addEventListener("pointerenter", () => {
        if (row.dataset.preview) {
          image.src = row.dataset.preview;
          preview.classList.toggle("index__preview--contain", row.dataset.previewFit === "contain");
          preview.classList.add("is-active");
          reveal(row.dataset.preview);
        } else {
          preview.classList.remove("is-active");
        }
      });
    }

    list.addEventListener("pointerleave", () => preview.classList.remove("is-active"));
  }

  function createAsciiReveal(canvas) {
    const context = canvas.getContext("2d");
    const GLYPH_RAMP = "@#%8&$Bwm*oahkbdpq0ZOLCJUYXzcvunxrjft/|()1{}[]?-_+~<>i!lI;:,^`'. ";
    const CELL_WIDTH = 7;
    const CELL_HEIGHT = 14;
    const DURATION = 520;
    const imageCache = new Map();
    let currentTurn = 0;

    function loadImage(src) {
      if (!imageCache.has(src)) {
        const image = new Image();
        image.src = src;
        imageCache.set(src, image.decode().then(() => image));
      }
      return imageCache.get(src);
    }

    return function reveal(src) {
      if (reducedMotion.matches) return;
      const turn = ++currentTurn;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const columns = Math.ceil(width / CELL_WIDTH);
      const rows = Math.ceil(height / CELL_HEIGHT);
      const rootStyle = getComputedStyle(document.documentElement);
      const background = rootStyle.getPropertyValue("--color-graphite").trim();
      const ink = rootStyle.getPropertyValue("--color-accent-2").trim();
      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);

      loadImage(src).then((image) => {
        if (turn !== currentTurn) return;
        const sample = document.createElement("canvas");
        sample.width = columns;
        sample.height = rows;
        const sampleContext = sample.getContext("2d", { willReadFrequently: true });
        sampleContext.drawImage(image, 0, 0, columns, rows);
        const pixels = sampleContext.getImageData(0, 0, columns, rows).data;

        context.fillStyle = background;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.font = `${Math.round(CELL_HEIGHT * 0.8 * scale)}px "Geist Mono", ui-monospace, monospace`;
        context.textBaseline = "top";
        context.fillStyle = ink;
        const cellCount = columns * rows;
        const luminances = new Float32Array(cellCount);
        let mean = 0;
        for (let i = 0; i < cellCount; i++) {
          luminances[i] = (0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]) / 255;
          mean += luminances[i];
        }
        mean /= cellCount;
        let maxDeviation = 0.05;
        for (let i = 0; i < cellCount; i++) maxDeviation = Math.max(maxDeviation, Math.abs(luminances[i] - mean));
        // Density comes from each cell's distance to the mean tone, not brightness, so light and dark captures mark edges alike
        const clearOrder = [];
        for (let i = 0; i < cellCount; i++) {
          const deviation = Math.abs(luminances[i] - mean) / maxDeviation;
          const glyph = GLYPH_RAMP[Math.min(GLYPH_RAMP.length - 1, Math.floor((1 - deviation) * (GLYPH_RAMP.length - 1)))];
          if (glyph !== " ") context.fillText(glyph, (i % columns) * CELL_WIDTH * scale, Math.floor(i / columns) * CELL_HEIGHT * scale);
          clearOrder.push(i);
        }
        for (let i = clearOrder.length - 1; i > 0; i--) {
          const j = Math.trunc(Math.random() * (i + 1));
          [clearOrder[i], clearOrder[j]] = [clearOrder[j], clearOrder[i]];
        }

        const startTime = performance.now();
        let clearedCount = 0;
        function step(now) {
          if (turn !== currentTurn) return;
          const progress = Math.min(1, (now - startTime) / DURATION);
          const clearUntil = Math.floor(clearOrder.length * progress * progress);
          for (; clearedCount < clearUntil; clearedCount++) {
            const cell = clearOrder[clearedCount];
            context.clearRect((cell % columns) * CELL_WIDTH * scale, Math.floor(cell / columns) * CELL_HEIGHT * scale, CELL_WIDTH * scale + 1, CELL_HEIGHT * scale + 1);
          }
          if (progress < 1) requestAnimationFrame(step);
          else context.clearRect(0, 0, canvas.width, canvas.height);
        }
        requestAnimationFrame(step);
        // If the browser throttles frames (background tab), do not leave the veil covering the image
        setTimeout(() => {
          if (turn === currentTurn) context.clearRect(0, 0, canvas.width, canvas.height);
        }, DURATION + 150);
      }).catch(() => context.clearRect(0, 0, canvas.width, canvas.height));
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initIndexPreview, { once: true });
  } else {
    initIndexPreview();
  }
})();
