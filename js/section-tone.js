(() => {
  "use strict";

  const sections = ["biografia", "portfolio", "contacto"].map((sectionId) => document.getElementById(sectionId));
  if (sections.some((section) => !section)) return;
  const HEADER_HEIGHT = 72;
  let pending = false;

  function markTone() {
    pending = false;
    let tone = "inicio";
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= HEADER_HEIGHT) tone = section.id;
    }
    if (document.body.dataset.tone !== tone) document.body.dataset.tone = tone;
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(markTone);
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  markTone();
})();
