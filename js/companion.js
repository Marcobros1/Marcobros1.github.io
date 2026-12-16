(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function initCompanion() {
    const companion = document.querySelector(".companion");
    if (!companion) return;

    const readLines = () => [...companion.querySelectorAll(".companion__lines li")].map((item) => item.textContent.trim());
    let lines = readLines();
    if (!lines.length) return;
    // When closed, only open if the event asks (detail.open): simulating a click would mark it as dismissed
    companion.addEventListener("companion:lines", (event) => {
      lines = readLines();
      if (event.detail && event.detail.open) openUnlessProtected();
      else if (!bubble.hidden) showLine(0);
    });

    let isProtected = false;
    document.addEventListener("companion:protect", (event) => {
      isProtected = Boolean(event.detail);
      if (isProtected && !bubble.hidden) hide(false);
    });

    // On a narrow screen the protected panel fills the view, so the comment would cover it
    const narrowScreen = window.matchMedia("(max-width: 560px)");
    document.addEventListener("companion:say", (event) => {
      if (!event.detail || !event.detail.text) return;
      if (sessionStorage.getItem(closedKey) || (isProtected && narrowScreen.matches)) return;
      lines = [event.detail.text];
      open();
    });

    const bubble = companion.querySelector(".companion__bubble");
    const text = companion.querySelector(".companion__text");
    const announcer = companion.querySelector("[aria-live]");
    const face = companion.querySelector(".companion__face");
    const portrait = face.querySelector("img");
    // Reassigning the same GIF restarts it
    const setPortrait = (src) => {
      if (src && portrait.getAttribute("src") !== src) portrait.src = src;
    };
    const nextButton = companion.querySelector(".companion__next");
    const closeButton = companion.querySelector(".companion__close");
    const idleSrc = reducedMotion.matches ? portrait.dataset.still : portrait.getAttribute("src");
    const speakingSrc = portrait.dataset.speaking;
    setPortrait(idleSrc);
    const TYPING_DELAY = 28;
    const seenKey = `companion-seen-${companion.dataset.page}`;
    const closedKey = "companion-closed";

    let lineIndex = 0;
    let typingTimer = 0;
    let typing = false;

    new Image().src = speakingSrc;

    function stopTyping() {
      typing = false;
      clearTimeout(typingTimer);
      setPortrait(idleSrc);
    }

    function showLine(index) {
      lineIndex = index;
      const line = lines[lineIndex];
      announcer.textContent = line;
      nextButton.textContent = lineIndex < lines.length - 1 ? "Siguiente" : "Entendido";

      if (reducedMotion.matches) {
        text.textContent = line;
        return;
      }

      clearTimeout(typingTimer);
      typing = true;
      setPortrait(speakingSrc);
      let typedCount = 0;
      const typeNext = () => {
        text.textContent = line.slice(0, ++typedCount);
        if (typedCount < line.length) {
          typingTimer = setTimeout(typeNext, TYPING_DELAY);
        } else {
          stopTyping();
        }
      };
      typeNext();
    }

    function open() {
      bubble.hidden = false;
      companion.classList.add("is-open");
      face.setAttribute("aria-expanded", "true");
      face.setAttribute("aria-label", "Cerrar el mensaje de Marco");
      showLine(0);
    }

    function openUnlessProtected() {
      if (!isProtected) open();
    }

    function hide(remember) {
      stopTyping();
      bubble.hidden = true;
      companion.classList.remove("is-open");
      face.setAttribute("aria-expanded", "false");
      face.setAttribute("aria-label", "Abrir el mensaje de Marco");
      if (remember) sessionStorage.setItem(closedKey, "1");
    }

    nextButton.addEventListener("click", () => {
      if (typing) {
        stopTyping();
        text.textContent = lines[lineIndex];
        return;
      }
      if (lineIndex < lines.length - 1) {
        showLine(lineIndex + 1);
      } else {
        hide(false);
        face.focus();
      }
    });

    closeButton.addEventListener("click", () => {
      hide(true);
      face.focus();
    });

    face.addEventListener("click", () => {
      if (bubble.hidden) open();
      else hide(true);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !bubble.hidden) {
        hide(true);
        face.focus();
      }
    });

    const stage = document.querySelector(".hero__escenario");
    let onStage = false;

    function placeOnStage() {
      const stageBox = stage.getBoundingClientRect();
      // Width without the scrollbar, so the bubble never overflows
      const usableWidth = document.documentElement.clientWidth;
      const margin = 16;
      const bubbleWidth = Math.min(380, usableWidth - 2 * margin);
      const center = stageBox.left + stageBox.width / 2;
      const bubbleLeft = Math.max(margin, Math.min(center - bubbleWidth / 2, usableWidth - margin - bubbleWidth));
      companion.style.setProperty("--stage-x", `${stageBox.left + window.scrollX}px`);
      companion.style.setProperty("--stage-y", `${stageBox.top + window.scrollY}px`);
      companion.style.setProperty("--stage-width", `${stageBox.width}px`);
      companion.style.setProperty("--stage-bubble-width", `${bubbleWidth}px`);
      companion.style.setProperty("--stage-bubble-offset", `${bubbleLeft - (center - bubbleWidth / 2)}px`);
    }

    function movePlace(toStage, animate) {
      if (toStage === onStage) return;
      const before = face.getBoundingClientRect();
      if (!toStage && !bubble.hidden) hide(false);
      onStage = toStage;
      if (toStage) placeOnStage();
      companion.classList.toggle("on-stage", toStage);
      if (!animate || reducedMotion.matches || !before.width) return;
      const after = face.getBoundingClientRect();
      if (!after.width) return;
      face.animate([
        {
          transformOrigin: "top left",
          transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width})`
        },
        { transformOrigin: "top left", transform: "none" }
      ], { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    }

    if (stage && getComputedStyle(stage).display !== "none") {
      movePlace(true, false);
      // The top margin discounts the fixed header, which covers that strip
      new IntersectionObserver(([entry]) => {
        movePlace(entry.intersectionRatio >= 0.35, true);
      }, { rootMargin: "-72px 0px 0px 0px", threshold: [0, 0.35, 1] }).observe(stage);
      const replace = () => { if (onStage) placeOnStage(); };
      new ResizeObserver(replace).observe(stage);
      window.addEventListener("resize", replace, { passive: true });
      if (document.fonts) document.fonts.ready.then(replace);
    }

    companion.classList.add("is-ready");

    // In the corner of a narrow screen it would cover the hero, so it waits for the first scroll
    if (!sessionStorage.getItem(closedKey) && !sessionStorage.getItem(seenKey)) {
      sessionStorage.setItem(seenKey, "1");
      if (!onStage && window.matchMedia("(max-width: 560px)").matches) {
        window.addEventListener("scroll", () => setTimeout(openUnlessProtected, 400), { once: true, passive: true });
      } else {
        setTimeout(openUnlessProtected, reducedMotion.matches ? 0 : 1200);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCompanion, { once: true });
  } else {
    initCompanion();
  }
})();
