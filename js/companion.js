(() => {
  "use strict";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function initCompanion() {
    const companion = document.querySelector(".companion");
    if (!companion) return;

    const readLines = () => [...companion.querySelectorAll(".companion__lines li")].map((item) => item.textContent.trim());
    let lines = readLines();
    if (!lines.length) return;
    companion.addEventListener("companion:lines", (event) => {
      receive(readLines(), Boolean(event.detail && event.detail.isNew));
    });

    document.addEventListener("companion:protect", (event) => {
      if (event.detail && !bubble.hidden) hide();
    });

    document.addEventListener("companion:say", (event) => {
      if (!event.detail || !event.detail.text) return;
      const isRepeated = lines.length === 1 && lines[0] === event.detail.text;
      receive([event.detail.text], hasNews || !isRepeated);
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

    let hasNews = false;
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

    function setNews(value) {
      hasNews = value && !sessionStorage.getItem(closedKey);
      companion.classList.toggle("has-news", hasNews);
      if (bubble.hidden) face.setAttribute("aria-label", hasNews ? "Abrir el mensaje nuevo de Marco" : "Abrir el mensaje de Marco");
    }

    function receive(newLines, isNew) {
      lines = newLines;
      if (bubble.hidden) setNews(isNew);
      else showLine(0);
    }

    function open() {
      setNews(false);
      bubble.hidden = false;
      companion.classList.add("is-open");
      face.setAttribute("aria-expanded", "true");
      face.setAttribute("aria-label", "Cerrar el mensaje de Marco");
      showLine(0);
    }

    function hide() {
      stopTyping();
      bubble.hidden = true;
      companion.classList.remove("is-open");
      face.setAttribute("aria-expanded", "false");
      face.setAttribute("aria-label", "Abrir el mensaje de Marco");
    }

    function silence() {
      sessionStorage.setItem(closedKey, "1");
      hide();
      face.focus();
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
        hide();
        face.focus();
      }
    });

    closeButton.addEventListener("click", silence);

    face.addEventListener("click", () => {
      if (bubble.hidden) open();
      else hide();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || bubble.hidden) return;
      // game-menu.js listens after this one and would open the pause, finding the bubble already closed
      event.stopImmediatePropagation();
      silence();
    });

    companion.classList.add("is-ready");

    if (!sessionStorage.getItem(closedKey) && !sessionStorage.getItem(seenKey)) {
      sessionStorage.setItem(seenKey, "1");
      setNews(true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCompanion, { once: true });
  } else {
    initCompanion();
  }
})();
