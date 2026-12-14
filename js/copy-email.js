(() => {
  "use strict";

  const BUTTON_TEXTS = {
    initial: "Copiar email",
    copied: "Copiado",
    manual: "Selecciónalo y cópialo",
  };
  const NOTICE_DURATION_MS = 2500;

  // The clipboard can be missing (plain HTTP, old browsers) or denied by permissions: fall back to manual copy
  async function copyEmail(email, clipboard) {
    if (!clipboard || typeof clipboard.writeText !== "function") return "manual";
    try {
      await clipboard.writeText(email);
      return "copied";
    } catch {
      return "manual";
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { copyEmail, BUTTON_TEXTS };
  }
  if (typeof document === "undefined") return;

  function select(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function init() {
    const button = document.querySelector(".copy-email");
    const link = document.querySelector(".contact__info a[href^='mailto:']");
    // A button's text change is not always announced, so this live region says it
    const status = document.querySelector(".copy-email__status");
    if (!button || !link) return;
    const email = link.getAttribute("href").replace("mailto:", "");
    let timer;

    button.hidden = false;
    button.addEventListener("click", async () => {
      const result = await copyEmail(email, navigator.clipboard);
      if (result === "manual") select(link);
      button.textContent = BUTTON_TEXTS[result];
      if (status) status.textContent = result === "copied" ? "Email copiado" : "No se ha podido copiar: el email está seleccionado";
      clearTimeout(timer);
      timer = setTimeout(() => (button.textContent = BUTTON_TEXTS.initial), NOTICE_DURATION_MS);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
