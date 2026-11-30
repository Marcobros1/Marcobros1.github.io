/* ============================================
   Retrato ASCII del hero.
   Dibuja la cara de assets/images/marco-cara.png con caracteres, en un canvas.
   Cada celda toma el brillo de la imagen y elige un glifo de una rampa: lo
   oscuro (pelo, contornos) sale denso y lo claro (piel) sale ligero. Con el
   ratón, las celdas cercanas se revuelven en glifos de código y se recomponen.
   Sin JavaScript o con movimiento reducido se ve quieto. Es decoración: el
   canvas lleva aria-hidden y el retrato con texto alternativo sigue en la página.
   ============================================ */
(() => {
  "use strict";

  const hueco = document.querySelector(".retrato-ascii");
  if (!hueco) return;

  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  const punteroFino = window.matchMedia("(hover: hover) and (pointer: fine)");

  // Rampa de más denso a más ligero. El espacio final deja ver el fondo
  const RAMPA = "@#%&$8BWM*oahkbdpqwmZO0QLCJUYXzcvunxrjft/|()1{}[]?-_+~<>i!lI;:,\"^`'. ";
  // Glifos de código para el revuelto al pasar el ratón
  const REVUELTO = "{}[]()<>/;=+*!?#01";
  const FUENTE = '"Geist Mono", ui-monospace, monospace';
  const RADIO = 7; // celdas alrededor del puntero que se revuelven
  // Milisegundos en que el revuelto de una celda baja a la mitad: el retrato se
  // recompone en unos 400 ms, a la misma velocidad sea cual sea la tasa de refresco
  const MEDIA_VIDA = 90;

  const lienzo = document.createElement("canvas");
  lienzo.className = "retrato-ascii__lienzo";
  lienzo.setAttribute("aria-hidden", "true");
  hueco.append(lienzo);
  const ctx = lienzo.getContext("2d");

  let columnas = 0;
  let filas = 0;
  let celdaX = 0;
  let celdaY = 0;
  let escala = 1;
  // Por celda: índice de glifo en la rampa (o -1 si es fondo) y tono (0 piel, 1 oscuro, 2 labios)
  let glifos = new Int16Array(0);
  let tonos = new Uint8Array(0);
  let imagen = null;
  let visible = true;
  let ultimo = 0;
  const puntero = { c: -100, f: -100 };
  // Intensidad del revuelto por celda: 1 al pasar el puntero, decae con el tiempo
  let revuelto = new Float32Array(0);

  // Colores desde los tokens, para que el retrato siga el tema
  function colores() {
    const e = getComputedStyle(hueco);
    return [
      e.getPropertyValue("--retrato-piel").trim() || "#8fa6cc",
      e.getPropertyValue("--retrato-oscuro").trim() || "#10131c",
      e.getPropertyValue("--retrato-labios").trim() || "#1f4fd1",
    ];
  }

  // Muestrea la imagen en una rejilla del tamaño del hueco
  function muestrear() {
    if (!imagen) return;
    escala = Math.min(window.devicePixelRatio || 1, 1.5);
    const ancho = hueco.clientWidth;
    const alto = hueco.clientHeight;
    // Celda de 7 x 14 px a escala de pantalla: proporción de un glifo monoespaciado
    celdaX = Math.max(5, Math.round(ancho / 64));
    celdaY = celdaX * 2;
    columnas = Math.floor(ancho / celdaX);
    filas = Math.floor(alto / celdaY);
    lienzo.width = Math.round(columnas * celdaX * escala);
    lienzo.height = Math.round(filas * celdaY * escala);
    lienzo.style.width = `${columnas * celdaX}px`;
    lienzo.style.height = `${filas * celdaY}px`;

    // La imagen se reduce a una celda por píxel; así cada celda tiene su color medio
    const muestra = document.createElement("canvas");
    muestra.width = columnas;
    muestra.height = filas;
    const mctx = muestra.getContext("2d", { willReadFrequently: true });
    mctx.imageSmoothingEnabled = true;
    // La cara se centra conservando su proporción
    const lado = Math.min(columnas, filas * (celdaY / celdaX));
    const anchoCara = lado;
    const altoCara = lado * (celdaX / celdaY);
    mctx.drawImage(imagen, (columnas - anchoCara) / 2, (filas - altoCara) / 2, anchoCara, altoCara);
    const datos = mctx.getImageData(0, 0, columnas, filas).data;

    glifos = new Int16Array(columnas * filas);
    tonos = new Uint8Array(columnas * filas);
    revuelto = new Float32Array(columnas * filas);
    for (let i = 0; i < columnas * filas; i++) {
      const r = datos[i * 4];
      const g = datos[i * 4 + 1];
      const b = datos[i * 4 + 2];
      const a = datos[i * 4 + 3];
      if (a < 80) { glifos[i] = -1; continue; }
      const luz = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      // Oscuro: pelo, barba y contornos. Labios: rojos saturados. El resto es piel
      if (luz < 0.28) tonos[i] = 1;
      else if (r > 150 && g < 110 && b < 110) tonos[i] = 2;
      else tonos[i] = 0;
      glifos[i] = Math.min(RAMPA.length - 2, Math.floor(luz * (RAMPA.length - 1)));
    }
    ctx.font = `${Math.round(celdaY * 0.82 * escala)}px ${FUENTE}`;
    ctx.textBaseline = "top";
  }

  function pintar() {
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    const tintas = colores();
    // Una pasada por tinta: cambiar fillStyle en cada celda es lo que más cuesta
    for (let tono = 0; tono < 3; tono++) {
      ctx.fillStyle = tintas[tono];
      for (let f = 0; f < filas; f++) {
        for (let c = 0; c < columnas; c++) {
          const i = f * columnas + c;
          if (glifos[i] < 0 || tonos[i] !== tono) continue;
          const mezcla = revuelto[i];
          const letra = mezcla > 0.15 && Math.random() < mezcla
            ? REVUELTO[(Math.random() * REVUELTO.length) | 0]
            : RAMPA[glifos[i]];
          ctx.fillText(letra, c * celdaX * escala, f * celdaY * escala);
        }
      }
    }
  }

  // El revuelto sube cerca del puntero y decae solo: el retrato se recompone
  function avanzar(dt) {
    let activo = false;
    const caida = Math.pow(0.5, dt / MEDIA_VIDA);
    for (let f = 0; f < filas; f++) {
      for (let c = 0; c < columnas; c++) {
        const i = f * columnas + c;
        const d = Math.hypot((c - puntero.c) * 0.5, f - puntero.f);
        if (d < RADIO) revuelto[i] = Math.max(revuelto[i] * caida, 1 - d / RADIO);
        else if (revuelto[i] > 0) revuelto[i] *= caida;
        if (revuelto[i] > 0.02) activo = true; else revuelto[i] = 0;
      }
    }
    return activo;
  }

  let corriendo = false;
  function bucle(ahora) {
    if (!visible || document.hidden) { corriendo = false; return; }
    // Un fotograma por refresco: el revuelto sigue al puntero sin retraso.
    // El paso se limita para que volver de otra pestaña no dé un salto
    const dt = ultimo ? Math.min(ahora - ultimo, 50) : 16;
    ultimo = ahora;
    const activo = avanzar(dt);
    pintar();
    // Sin puntero encima y ya recompuesto, no hace falta seguir pintando
    if (!activo && puntero.c < 0) { corriendo = false; ultimo = 0; return; }
    requestAnimationFrame(bucle);
  }

  function arrancar() {
    if (corriendo || quieto.matches) return;
    corriendo = true;
    requestAnimationFrame(bucle);
  }

  if (punteroFino.matches) {
    hueco.addEventListener("pointermove", (e) => {
      const r = lienzo.getBoundingClientRect();
      puntero.c = (e.clientX - r.left) / celdaX;
      puntero.f = (e.clientY - r.top) / celdaY;
      arrancar();
    });
    hueco.addEventListener("pointerleave", () => {
      puntero.c = -100;
      puntero.f = -100;
    });
  }

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && puntero.c >= 0) arrancar();
  }).observe(hueco);

  new ResizeObserver(() => {
    muestrear();
    pintar();
  }).observe(hueco);

  // La fuente del lienzo no se carga sola: se pide antes del primer dibujo
  const img = new Image();
  img.decoding = "async";
  img.src = hueco.dataset.imagen;
  const fuente = document.fonts ? document.fonts.load(`14px ${FUENTE}`) : Promise.resolve();
  Promise.all([img.decode(), fuente.catch(() => {})]).then(() => {
    imagen = img;
    muestrear();
    pintar();
    hueco.classList.add("is-listo");
  }).catch(() => {
    // Si la imagen no carga, el hueco se queda vacío y no se ve nada roto
  });
})();
