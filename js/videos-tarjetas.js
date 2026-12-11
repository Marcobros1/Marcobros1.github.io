/* ============================================
   Clips de gameplay en las tarjetas de Juegos.
   Con el ratón quieto sobre una tarjeta medio segundo, su portada se convierte en
   el clip del juego, que se repite sin sonido. Al salir, vuelve la portada.
   El clip de cada juego es el mismo del panel de selección: sale del data-video de
   su fila en el índice, así que solo hay que enlazarlo en un sitio.
   Solo con ratón y sin movimiento reducido: en pantallas táctiles y con teclado se
   queda la portada, y el clip no se descarga hasta que se pide.
   Las funciones puras se exportan para los tests (tests/videos-tarjetas.test.mjs).
   ============================================ */
(() => {
  "use strict";

  // Pasar de largo por una tarjeta no la activa: hay que quedarse un momento
  const ESPERA_MS = 500;
  // Your Mask enlaza el vídeo completo de 27 MB: en una tarjeta no se reproduce
  const DEMASIADO_GRANDES = ["assets/videos/demo.mp4"];

  // filas: [{ id, video }] del índice de proyectos
  function videoDeTarjeta(id, filas) {
    const fila = filas.find((candidata) => candidata.id === id);
    if (!fila || !fila.video) return null;
    if (DEMASIADO_GRANDES.includes(fila.video)) return null;
    return fila.video;
  }

  function debeReproducirEnTarjeta(video, { punteroFino, movimientoReducido }) {
    if (!video) return false;
    if (movimientoReducido) return false;
    return punteroFino;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { ESPERA_MS, videoDeTarjeta, debeReproducirEnTarjeta };
  }
  if (typeof document === "undefined") return;

  const punteroFino = window.matchMedia("(hover: hover) and (pointer: fine)");
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");

  function filasDelIndice() {
    return [...document.querySelectorAll(".indice__fila")].map((fila) => ({
      id: fila.querySelector(".indice__nombre").getAttribute("href").slice(1),
      video: fila.dataset.video || null,
    }));
  }

  function crearVideo(src) {
    const video = document.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "none";
    video.setAttribute("aria-hidden", "true");
    video.src = src;
    return video;
  }

  // Cambia la portada por el clip y lo devuelve al salir. El vídeo se crea la
  // primera vez que hace falta y se guarda para las siguientes
  function prepararTarjeta(tarjeta, src) {
    const marco = tarjeta.querySelector(".project__media--portada");
    const portada = marco && marco.querySelector("img");
    if (!portada) return;

    let video = null;
    let temporizador = 0;

    // The clip lies on top of the cover (css/menu-juego.css): the cover never moves,
    // so the card keeps its size and nothing jumps when the clip appears
    function mostrarClip() {
      const permitido = debeReproducirEnTarjeta(src, { punteroFino: punteroFino.matches, movimientoReducido: quieto.matches });
      if (!permitido) return;
      if (!video) {
        video = crearVideo(src);
        video.className = "project__clip";
        video.poster = portada.currentSrc || portada.src;
        marco.append(video);
      }
      marco.classList.add("is-reproduciendo");
      video.play().catch(() => {});
    }

    function mostrarPortada() {
      clearTimeout(temporizador);
      if (!video) return;
      video.pause();
      marco.classList.remove("is-reproduciendo");
    }

    tarjeta.addEventListener("pointerenter", (evento) => {
      if (evento.pointerType !== "mouse") return;
      clearTimeout(temporizador);
      temporizador = setTimeout(mostrarClip, ESPERA_MS);
    });
    tarjeta.addEventListener("pointerleave", mostrarPortada);
  }

  function iniciar() {
    const filas = filasDelIndice();
    for (const tarjeta of document.querySelectorAll("article.project[id]")) {
      const src = videoDeTarjeta(tarjeta.id, filas);
      if (src) prepararTarjeta(tarjeta, src);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
