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

  let currentSection = null;

  function enterSection(sectionId) {
    if (sectionId === currentSection) return;
    currentSection = sectionId;

    const lines = sectionLines.get(currentSection);
    const html = currentSection === "main" ? heroLinesHtml : lines ? lines.innerHTML : null;
    if (html === null) return;

    const seenKey = `companion-seen-${currentSection}`;
    const isNew = Boolean(lines) && !sessionStorage.getItem("companion-closed") && !sessionStorage.getItem(seenKey);
    if (isNew) sessionStorage.setItem(seenKey, "1");
    // At start-up the hero lines are already in place, and announcing them would clear their signal
    if (html === mainLines.innerHTML) return;
    mainLines.innerHTML = html;
    companion.dispatchEvent(new CustomEvent("companion:lines", { detail: { isNew } }));
  }

  document.addEventListener("section:change", (event) => enterSection(event.detail));
  // section-nav.js may have announced the start-up section before this listener existed
  const announcedSection = document.documentElement.dataset.activeSection;
  if (announcedSection) enterSection(announcedSection);
})();
