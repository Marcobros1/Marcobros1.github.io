(() => {
  "use strict";

  const companion = document.querySelector(".companion");
  if (!companion) return;
  const sectionLines = new Map(
    [...companion.querySelectorAll(".companion__section")].map((list) => [list.dataset.section, list]),
  );
  const mainLines = companion.querySelector(".companion__lines");
  if (!sectionLines.size || !mainLines) return;

  const heroLinesHtml = mainLines.innerHTML;

  // Leaving the hero moves the companion to the corner and that jump closes the bubble, so wait for it
  const OPEN_DELAY = 700;
  let openTimer = 0;
  let currentSection = null;

  function enterSection(sectionId) {
    if (sectionId === currentSection) return;
    currentSection = sectionId;
    clearTimeout(openTimer);

    const lines = sectionLines.get(currentSection);
    const html = currentSection === "main" ? heroLinesHtml : lines ? lines.innerHTML : null;
    if (html !== null && html !== mainLines.innerHTML) {
      mainLines.innerHTML = html;
      companion.dispatchEvent(new CustomEvent("companion:lines", { detail: { open: false } }));
    }

    const seenKey = `companion-seen-${currentSection}`;
    if (!lines || sessionStorage.getItem("companion-closed") || sessionStorage.getItem(seenKey)) return;
    const section = currentSection;
    openTimer = setTimeout(() => {
      if (currentSection !== section) return;
      sessionStorage.setItem(seenKey, "1");
      companion.dispatchEvent(new CustomEvent("companion:lines", { detail: { open: true } }));
    }, OPEN_DELAY);
  }

  document.addEventListener("section:change", (event) => enterSection(event.detail));
  // section-nav.js may have announced the start-up section before this listener existed
  const announcedSection = document.documentElement.dataset.activeSection;
  if (announcedSection) enterSection(announcedSection);
})();
