/* ============================================
   Formulario de contacto.
   Valida los campos y envía el mensaje con Web3Forms, que funciona desde
   una web estática. Si el envío falla, el aviso da el email directo.
   Sin JavaScript, el formulario cae a action="mailto:" del HTML.
   ============================================ */
(() => {
  "use strict";

  const formulario = document.querySelector("#contacto form");
  if (!formulario) return;

  const nombre = formulario.querySelector("#nombre");
  const email = formulario.querySelector("#email");
  const asunto = formulario.querySelector("#asunto");
  const mensaje = formulario.querySelector("#mensaje");
  const aviso = formulario.querySelector(".form__aviso");
  const boton = formulario.querySelector("button[type='submit']");
  const trampa = formulario.querySelector("[name='botcheck']");
  if (!nombre || !email || !mensaje || !aviso || !boton) return;

  const DESTINO = "marcodemiguelparga@gmail.com";
  // La clave de Web3Forms está pensada para ir en el navegador: solo permite enviar
  // a este destino. Va en base64 para que no la recojan los raspadores con un regex
  const CLAVE = atob("NmI0MDIyMTUtNWM0MC00OGFlLWJlZDctNGM5OGVlYjc0Njli");
  const ESPERA_MAX = 15000;

  const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function marcar(campo, valido) {
    if (valido) campo.removeAttribute("aria-invalid");
    else campo.setAttribute("aria-invalid", "true");
    return valido;
  }

  function avisar(texto, tipo) {
    aviso.textContent = texto;
    aviso.dataset.tipo = tipo || "";
  }

  function validar() {
    const ok = [
      marcar(nombre, nombre.value.trim().length > 0),
      marcar(email, EMAIL_VALIDO.test(email.value.trim())),
      marcar(mensaje, mensaje.value.trim().length > 0),
    ].every(Boolean);
    if (!ok) {
      avisar("Revisa los campos marcados.", "error");
      const primero = formulario.querySelector("[aria-invalid='true']");
      if (primero) primero.focus();
    }
    return ok;
  }

  // Al corregir un campo marcado, deja de estar marcado
  for (const campo of [nombre, email, mensaje]) {
    campo.addEventListener("input", () => {
      if (campo.getAttribute("aria-invalid") !== "true") return;
      const valido = campo === email ? EMAIL_VALIDO.test(campo.value.trim()) : campo.value.trim().length > 0;
      marcar(campo, valido);
    });
  }

  async function enviar() {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), ESPERA_MAX);
    const asuntoLimpio = asunto ? asunto.value.trim() : "";
    boton.disabled = true;
    avisar("Enviando…", "");

    try {
      const respuesta = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        signal: control.signal,
        body: JSON.stringify({
          access_key: CLAVE,
          botcheck: false,
          subject: `Portafolio - ${asuntoLimpio || "Contacto"}`,
          from_name: nombre.value.trim(),
          reply_to: email.value.trim(),
          Nombre: nombre.value.trim(),
          Email: email.value.trim(),
          Asunto: asuntoLimpio || "(sin asunto)",
          Mensaje: mensaje.value.trim(),
        }),
      });
      const datos = await respuesta.json().catch(() => null);
      if (!respuesta.ok || !datos || datos.success !== true) throw new Error("rechazado");
      formulario.reset();
      avisar("Mensaje enviado. Te responderé lo antes posible.", "ok");
    } catch {
      avisar(`No se ha podido enviar. Escríbeme directamente a ${DESTINO}.`, "error");
    } finally {
      clearTimeout(reloj);
      boton.disabled = false;
    }
  }

  formulario.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!validar()) return;
    // La trampa solo la rellena un bot: se finge el éxito y no se envía nada
    if (trampa && trampa.checked) {
      formulario.reset();
      avisar("Mensaje enviado. Te responderé lo antes posible.", "ok");
      return;
    }
    enviar();
  });
})();
