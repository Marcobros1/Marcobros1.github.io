/* ============================================
   Botón "Copiar email" de Contacto.
   El enlace mailto: no abre nada si quien visita no tiene un programa de correo
   configurado (pasa mucho con el correo web de empresa): así se lo lleva copiado.
   Spec: docs/specs/contactar.md.
   ============================================ */
(() => {
  "use strict";

  const TEXTOS_BOTON = {
    inicial: "Copiar email",
    copiado: "Copiado",
    "a-mano": "Selecciónalo y cópialo",
  };
  const DURACION_AVISO_MS = 2500;

  // Devuelve "copiado" o "a-mano". El portapapeles puede faltar (HTTP sin
  // HTTPS, navegadores antiguos) o negarse por permisos: en los dos casos, a mano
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

  // Deja el email seleccionado para que Ctrl+C lo copie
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
    // El cambio de texto de un botón no siempre se anuncia: lo dice esta región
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
