(() => {
  "use strict";

  const TONED_SECTIONS = ["biografia", "portfolio", "contacto"];
  if (TONED_SECTIONS.some((sectionId) => !document.getElementById(sectionId))) return;

  // The tone follows the section the menu marks (js/section-nav.js), so both agree even when an anchor jump lands short
  function markTone(sectionId) {
    const tone = TONED_SECTIONS.includes(sectionId) ? sectionId : "inicio";
    if (document.body.dataset.tone !== tone) document.body.dataset.tone = tone;
  }

  document.addEventListener("section:change", (event) => markTone(event.detail));
  // section-nav may have announced the start-up section before this listener existed
  markTone(document.documentElement.dataset.activeSection);
})();
