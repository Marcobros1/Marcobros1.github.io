(() => {
  "use strict";

  const TEXTOS_BOTON = {
    inicial: "Copiar email",
    copiado: "Copiado",
    "a-mano": "Selecciónalo y cópialo",
  };
  const DURACION_AVISO_MS = 2500;

  // The clipboard can be missing (plain HTTP, old browsers) or denied by permissions: fall back to manual copy
  async function copiarEmail(email, portapapeles) {
    if (!portapapeles || typeof portapapeles.writeText !== "function") return "a-mano";
    try {
      await portapapeles.writeText(email);
      return "copiado";
    } catch {
      return "a-mano";
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { copiarEmail, TEXTOS_BOTON };
  }
  if (typeof document === "undefined") return;

  function seleccionar(elemento) {
    const rango = document.createRange();
    rango.selectNodeContents(elemento);
    const seleccion = window.getSelection();
    seleccion.removeAllRanges();
    seleccion.addRange(rango);
  }

  function iniciar() {
    const boton = document.querySelector(".copiar-email");
    const enlace = document.querySelector(".contact__info a[href^='mailto:']");
    // A button's text change is not always announced, so this live region says it
    const estado = document.querySelector(".copiar-email__estado");
    if (!boton || !enlace) return;
    const email = enlace.getAttribute("href").replace("mailto:", "");
    let temporizador;

    boton.hidden = false;
    boton.addEventListener("click", async () => {
      const resultado = await copiarEmail(email, navigator.clipboard);
      if (resultado === "a-mano") seleccionar(enlace);
      boton.textContent = TEXTOS_BOTON[resultado];
      if (estado) estado.textContent = resultado === "copiado" ? "Email copiado" : "No se ha podido copiar: el email está seleccionado";
      clearTimeout(temporizador);
      temporizador = setTimeout(() => (boton.textContent = TEXTOS_BOTON.inicial), DURACION_AVISO_MS);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
