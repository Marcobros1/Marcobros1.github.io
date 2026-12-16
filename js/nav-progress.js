(() => {
  "use strict";

  // Each "=" segment fills while the previous section is read and completes when its link becomes active
  const segments = [...document.querySelectorAll(".site-header .nav__list li")];
  const sections = segments.map((segment) => {
    const link = segment.querySelector('a[href^="#"]');
    return link ? document.getElementById(link.getAttribute("href").slice(1)) : null;
  });
  if (!segments.length || sections.some((section) => !section)) return;

  let sectionStarts = [];
  let lastLine = 0;

  function measure() {
    sectionStarts = sections.map((section, i) => (i === 0 ? 0 : section.getBoundingClientRect().top + window.scrollY));
    // The last section may never reach the line if the page ends first: complete it at the bottom
    lastLine = document.documentElement.scrollHeight - window.innerHeight + window.innerHeight / 3;
  }

  let pending = false;
  const fills = [];

  function paint() {
    pending = false;
    const readingLine = window.scrollY + window.innerHeight / 3;
    segments.forEach((segment, i) => {
      let fill = 1;
      if (i > 0) {
        const start = sectionStarts[i - 1];
        const end = Math.min(sectionStarts[i], lastLine);
        fill = Math.min(1, Math.max(0, (readingLine - start) / Math.max(1, end - start)));
      }
      // Only write when it changes visibly, to avoid style writes on every scrolled pixel
      const rounded = Math.round(fill * 1000) / 1000;
      if (fills[i] !== rounded) {
        fills[i] = rounded;
        segment.style.setProperty("--fill", String(rounded));
      }
    });
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(paint);
  }

  window.addEventListener("scroll", schedule, { passive: true });
  new ResizeObserver(() => {
    measure();
    schedule();
  }).observe(document.body);
  measure();
  paint();
})();
