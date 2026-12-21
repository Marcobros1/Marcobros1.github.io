(() => {
  "use strict";

  // Not a regex: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/ backtracks on long input (SonarCloud S8786)
  function isValidEmail(text) {
    if (/\s/.test(text)) return false;
    const atIndex = text.indexOf("@");
    if (atIndex < 1 || atIndex !== text.lastIndexOf("@")) return false;
    const domain = text.slice(atIndex + 1);
    const lastDot = domain.lastIndexOf(".");
    return lastDot >= 1 && domain.length - lastDot - 1 >= 2;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { isValidEmail };
    return;
  }

  const form = document.querySelector("#contacto form");
  if (!form) return;

  const nameField = form.querySelector("#contact-name");
  const emailField = form.querySelector("#contact-email");
  const subjectField = form.querySelector("#contact-subject");
  const messageField = form.querySelector("#contact-message");
  const notice = form.querySelector(".form__notice");
  const submitButton = form.querySelector("button[type='submit']");
  const honeypot = form.querySelector("[name='botcheck']");
  if (!nameField || !emailField || !messageField || !notice || !submitButton) return;

  const RECIPIENT = "marcodemiguelparga@gmail.com";
  // The Web3Forms key is meant for the browser: it can only send to this address.
  // base64 keeps scrapers from finding it with a regex.
  const ACCESS_KEY = atob("NmI0MDIyMTUtNWM0MC00OGFlLWJlZDctNGM5OGVlYjc0Njli");
  const MAX_WAIT = 15000;

  function mark(field, valid) {
    if (valid) field.removeAttribute("aria-invalid");
    else field.setAttribute("aria-invalid", "true");
    return valid;
  }

  function notify(text, kind) {
    notice.textContent = text;
    notice.dataset.kind = kind || "";
  }

  function validate() {
    const allValid = [
      mark(nameField, nameField.value.trim().length > 0),
      mark(emailField, isValidEmail(emailField.value.trim())),
      mark(messageField, messageField.value.trim().length > 0),
    ].every(Boolean);
    if (!allValid) {
      notify("Revisa los campos marcados.", "error");
      const first = form.querySelector("[aria-invalid='true']");
      if (first) first.focus();
    }
    return allValid;
  }

  for (const field of [nameField, emailField, messageField]) {
    field.addEventListener("input", () => {
      if (field.getAttribute("aria-invalid") !== "true") return;
      const valid = field === emailField ? isValidEmail(field.value.trim()) : field.value.trim().length > 0;
      mark(field, valid);
    });
  }

  async function send() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MAX_WAIT);
    const subject = subjectField ? subjectField.value.trim() : "";
    submitButton.disabled = true;
    notify("Enviando…", "");

    try {
      const response = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          access_key: ACCESS_KEY,
          botcheck: false,
          subject: `Portafolio - ${subject || "Contacto"}`,
          from_name: nameField.value.trim(),
          reply_to: emailField.value.trim(),
          Nombre: nameField.value.trim(),
          Email: emailField.value.trim(),
          Asunto: subject || "(sin asunto)",
          Mensaje: messageField.value.trim(),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.success !== true) throw new Error("rejected");
      form.reset();
      notify("Mensaje enviado. Te responderé lo antes posible.", "ok");
    } catch {
      notify(`No se ha podido enviar. Escríbeme directamente a ${RECIPIENT}.`, "error");
    } finally {
      clearTimeout(timer);
      submitButton.disabled = false;
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!validate()) return;
    // Only a bot fills the honeypot: fake success and send nothing
    if (honeypot && honeypot.checked) {
      form.reset();
      notify("Mensaje enviado. Te responderé lo antes posible.", "ok");
      return;
    }
    void send();
  });
})();
