(() => {
  "use strict";

  const ESPERA_MS = 500;
  // Your Mask links the full 27 MB video: never play it in a card
  const DEMASIADO_GRANDES = ["assets/videos/demo.mp4"];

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

  function prepararTarjeta(tarjeta, src) {
    const marco = tarjeta.querySelector(".project__media--portada");
    const portada = marco && marco.querySelector("img");
    if (!portada) return;

    let video = null;
    let temporizador = 0;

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
