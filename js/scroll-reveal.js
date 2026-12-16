(() => {
  "use strict";

  function initScrollReveal() {
    const selector = ".page-head, .project, .timeline__item, .indice__fila, .form, .contact__info, .bio__figure";
    const elements = [...document.querySelectorAll(selector)];
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!elements.length || reducedMotion || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver((entries) => {
      let staggerIndex = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.style.setProperty("--i", Math.min(staggerIndex++, 5));
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px 12% 0px", threshold: 0 });

    const viewportHeight = window.innerHeight;
    for (const element of elements) {
      if (element.getBoundingClientRect().top < viewportHeight) continue;
      element.classList.add("reveal");
      observer.observe(element);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initScrollReveal, { once: true });
  } else {
    initScrollReveal();
  }
})();
