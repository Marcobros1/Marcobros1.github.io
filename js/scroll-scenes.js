(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reducedMotion.matches) return;

  const scenes = [...document.querySelectorAll("[data-scene]")];
  if (!scenes.length) return;

  document.documentElement.classList.add("scroll-scenes");

  const HEADER_HEIGHT = 72;
  let pending = false;

  // Useful travel is the scene height minus the sticky layer (one screen without the header)
  function update() {
    pending = false;
    const layerHeight = window.innerHeight - HEADER_HEIGHT;
    for (const scene of scenes) {
      const sceneBox = scene.getBoundingClientRect();
      let progress;
      if (scene.dataset.scene === "step") {
        progress = (window.innerHeight - sceneBox.top) / (window.innerHeight + sceneBox.height);
      } else {
        const travel = Math.max(1, sceneBox.height - layerHeight);
        progress = (HEADER_HEIGHT - sceneBox.top) / travel;
      }
      progress = Math.min(1, Math.max(0, progress));
      scene.style.setProperty("--progress", progress.toFixed(4));
    }
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(update);
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  update();
})();
