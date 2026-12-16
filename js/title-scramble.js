(() => {
  "use strict";

  // The real text is in a screen-reader-only span and the scramble is aria-hidden, so nobody hears fake characters
  function scrambleTitle() {
    const title = document.querySelector(".hero h1");
    if (!title || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // An invisible copy holds the final size, so the scramble never resizes the headline or moves the hero
    const finalText = title.textContent.trim();
    const originalHtml = title.innerHTML;
    const accessibleText = document.createElement("span");
    accessibleText.className = "sr-only";
    accessibleText.textContent = finalText;
    const sizer = document.createElement("span");
    sizer.className = "title-scramble__sizer";
    sizer.setAttribute("aria-hidden", "true");
    sizer.textContent = finalText;
    const overlay = document.createElement("span");
    overlay.className = "title-scramble__overlay";
    overlay.setAttribute("aria-hidden", "true");
    title.classList.add("title-scramble");
    title.replaceChildren(accessibleText, sizer, overlay);

    const GLYPHS = "!<>-_/[]{}=+*^?#01";
    const DURATION = 900;
    const letters = [...finalText].map((letter, i) => ({
      letter,
      settlesAt: 150 + (i / finalText.length) * 600 + Math.random() * 150
    }));
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      let text = "";
      for (const { letter, settlesAt } of letters) {
        text += letter === " " || elapsed >= settlesAt ? letter : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
      overlay.textContent = text;
      if (elapsed < DURATION) {
        requestAnimationFrame(step);
      } else {
        title.classList.remove("title-scramble");
        title.innerHTML = originalHtml;
      }
    }
    requestAnimationFrame(step);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scrambleTitle, { once: true });
  } else {
    scrambleTitle();
  }
})();
