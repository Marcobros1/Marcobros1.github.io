(() => {
  "use strict";

  // The active section is the one crossing a line a third of the way down the screen
  const links = [...document.querySelectorAll('.nav__link[href^="#"]')];
  const sections = links
    .map((link) => document.getElementById(link.getAttribute("href").slice(1)))
    .filter(Boolean);
  if (!sections.length) return;

  let activeSection = null;

  function markActive() {
    const readingLine = window.innerHeight / 3;
    let current = sections[0];
    for (const section of sections) {
      if (section.id === "main") continue;
      if (section.getBoundingClientRect().top <= readingLine) current = section;
    }
    if (current === activeSection) return;
    activeSection = current;
    document.documentElement.dataset.activeSection = current.id;
    for (const link of links) {
      if (link.getAttribute("href") === `#${current.id}`) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
    document.dispatchEvent(new CustomEvent("section:change", { detail: current.id }));
  }

  window.addEventListener("scroll", markActive, { passive: true });
  window.addEventListener("resize", markActive, { passive: true });
  markActive();
})();
