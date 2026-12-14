(() => {
  "use strict";

  const HOVER_DELAY_MS = 500;
  // Your Mask links the full 27 MB video: never play it in a card
  const TOO_LARGE_VIDEOS = ["assets/videos/demo.mp4"];

  function cardClipFor(id, rows) {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row || !row.video) return null;
    if (TOO_LARGE_VIDEOS.includes(row.video)) return null;
    return row.video;
  }

  function shouldPlayCardClip(video, { finePointer, reducedMotion }) {
    if (!video) return false;
    if (reducedMotion) return false;
    return finePointer;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { HOVER_DELAY_MS, cardClipFor, shouldPlayCardClip };
  }
  if (typeof document === "undefined") return;

  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function readIndexRows() {
    return [...document.querySelectorAll(".indice__fila")].map((row) => ({
      id: row.querySelector(".indice__nombre").getAttribute("href").slice(1),
      video: row.dataset.video || null,
    }));
  }

  function createClipElement(src) {
    const video = document.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "none";
    video.setAttribute("aria-hidden", "true");
    video.src = src;
    return video;
  }

  function setupCard(card, src) {
    const frame = card.querySelector(".project__media--portada");
    const cover = frame && frame.querySelector("img");
    if (!cover) return;

    let video = null;
    let timer = 0;

    function showClip() {
      const allowed = shouldPlayCardClip(src, { finePointer: finePointerQuery.matches, reducedMotion: reducedMotionQuery.matches });
      if (!allowed) return;
      if (!video) {
        video = createClipElement(src);
        video.className = "project__clip";
        video.poster = cover.currentSrc || cover.src;
        frame.append(video);
      }
      frame.classList.add("is-playing");
      video.play().catch(() => {});
    }

    function showCover() {
      clearTimeout(timer);
      if (!video) return;
      video.pause();
      frame.classList.remove("is-playing");
    }

    card.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(timer);
      timer = setTimeout(showClip, HOVER_DELAY_MS);
    });
    card.addEventListener("pointerleave", showCover);
  }

  function init() {
    const rows = readIndexRows();
    for (const card of document.querySelectorAll("article.project[id]")) {
      const src = cardClipFor(card.id, rows);
      if (src) setupCard(card, src);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
