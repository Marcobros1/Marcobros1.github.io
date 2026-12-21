(() => {
  "use strict";

  const WATCH_DURATION = 10_000;
  const TOLERANCE = 1;

  const targetId = decodeURIComponent(window.location.hash.slice(1));
  const target = targetId && document.getElementById(targetId);
  if (!target || !("ResizeObserver" in window)) return;

  // A reload or back/forward restores where the visitor was, which may not be the anchor
  const navigation = performance.getEntriesByType("navigation")[0];
  if (navigation && navigation.type !== "navigate") return;

  const GESTURES = ["wheel", "touchstart", "pointerdown", "keydown"];
  const scrollPadding = () => Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;

  let lastHeight = null;

  // GitHub activity and the API badges arrive late and grow above the anchor; Chrome's scroll anchoring
  // misses that during the smooth jump and on narrow screens, and Safari has no scroll anchoring at all
  const observer = new ResizeObserver(() => {
    const height = document.body.scrollHeight;
    if (lastHeight === null) {
      lastHeight = height;
      return;
    }
    if (height === lastHeight) return;
    lastHeight = height;
    const offset = target.getBoundingClientRect().top - scrollPadding();
    if (Math.abs(offset) > TOLERANCE) target.scrollIntoView({ block: "start", behavior: "instant" });
  });

  function stopWatching() {
    observer.disconnect();
    for (const gesture of GESTURES) window.removeEventListener(gesture, stopWatching, true);
    window.removeEventListener("hashchange", stopWatching);
  }

  observer.observe(document.body);
  for (const gesture of GESTURES) window.addEventListener(gesture, stopWatching, { capture: true, passive: true });
  window.addEventListener("hashchange", stopWatching);
  window.setTimeout(stopWatching, WATCH_DURATION);
})();
