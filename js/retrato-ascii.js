/* ============================================
   Retrato ASCII del hero.
   Dibuja la cara con caracteres, en un canvas. El dibujo (DIBUJO, más abajo) sale
   de la foto assets/images/avatar.jpg con scripts/retrato-desde-foto.cjs, y cada
   glifo se pinta con la tinta de su zona: piel u oscuro (pelo, cejas y ojos).
   Con el ratón, las celdas cercanas se revuelven en glifos de código y se recomponen.
   Sin JavaScript o con movimiento reducido se ve quieto. Es decoración: el canvas
   lleva aria-hidden y el retrato con texto alternativo sigue en la página.
   Las funciones puras se exportan para los tests (tests/retrato-ascii.test.mjs).
   ============================================ */
(() => {
  "use strict";

  // ---------- El dibujo ----------

  // Glifos de la piel al más oscuro: cuanta más tinta tiene el glifo, más oscura
  // es esa zona de la foto
  const RAMPA = ".:-+*#%@";

  // Generado con scripts/retrato-desde-foto.cjs (11/12/2026): cada carácter es un
  // trozo de unos 4 x 8 px de la foto. El dibujo a mano de antes calcaba el sprite
  // y heredaba su nariz de dibujo animado; la foto da las proporciones reales.
  // Todas las filas tienen el mismo ancho para que la cara quede centrada.
  const DIBUJO = [
    "                                     ....:++:...                                                                        ",
    "                                  .+***+:::-*++*#+++++++: ...:+-.    .                                                  ",
    "                               .-##**%#*#*--*%%%@@%%%%%#*+:+*###*#:.....-+-::-.                                         ",
    "                          . ..*#%%%%@%@@@%%##%%%@@@@@@%#*#########%#****###%###*:. .                                    ",
    "                         +..*#%%%@@%@@@@@@@@%##%%%@@%%%%%%%%%%#######%#**#%%%####****+..                                ",
    "                        -:.#%%%%%@%@@@@@@@@@@@%@@@%%%%%%%%%%%%%%%%%%%%%%%#**#%%%%%#####*....                            ",
    "                       .%.#%%@%%@@@@@@@@%@@@@@@@@%%%%%%%%@%@@@@@@%@@%%@@@%%##*#%%@%%%#%%%%**-...                        ",
    "                       *+*%%@@%@@@@@@@@@@@@@@@@@@@%%%%%@%@%@@@@@@@@@@@@@@%%%%####%%%@%#%%%%%%*#*.. .                    ",
    "                 .....+##%%%@@%@@@@@@@@@@@@@@@@@%@%@@%%@@@@@@@@@@@@@@@@@@%%%%%%#####@@%%%%#%%%##*#....                  ",
    "               .+-#*##%%%@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@@@@@@@@@@@@@@@%@%%@%%%%##%%@@%%####*#%##:..                  ",
    "            ..*###%*%#%@@@%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@%@@@@@%#%%#%##%+.*.                 ",
    "           .*%**%%%%%@@@@@@@@%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@@@@@@@%%%%%%#%%+*++                 ",
    "          .*%##%#%%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@@@%%@%#%%%#*+                 ",
    "          .%*#@%%%%%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%%%%%%@@@@@@%@%@@%%%%#+...               ",
    "         .*#%#@#%@@@%%@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@%%%%@@@%@%%%%%**..               ",
    "        .-*.:#%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%%%%##%%%%%@%%%@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@@@@%%%@%%%**#-:..           ",
    "         :+#*#@%@@@@@@@%@@@@@@@@@@@@@%%%%##****+++++**##***####%%%@@@@@@@@@@@@@@@%@@%@@@@@@@@@@@@%%%%%%%%##**           ",
    "         .+#%@@%@@@@@@@@@@@@@@%%%###***++-----::::::::---++++***##%%%%%%%@@@@@@@@@%@%%@@@@@@@@@@@%%@%%%%###**+.         ",
    "          .%@@@@@@@@@@@@@@@@%##**+++--::::::............::::---++****#####%@@@@@@@@%%%@@@@@@@@@@@%%%@%%%%%%%##--        ",
    "         ..%%%@@@@@@@@@@@@%#*++--::::........................::::----++**###%%@@@@@@@@%%@%@@@@@@@@@@@@@@@%%%%##+.       ",
    "         .#+#@@@@@@@@@@@@%#+-::....................................:::---++*#%%@@@@@@@@@@@@@%%@@@@@@@@@@@%%%%#%%:       ",
    "          %##%@@@@@@@@@@#*-:..........................................:::---+*##%%@@%%@@%#####%@@@@@@@@@@@@%%%%##.      ",
    "         .##@%%%@@@@@@@%+:................................................::--+**###%%%%#%#*##*#%@@@@@@@@@@@%%%%%*      ",
    "  .      *#%%%%@@@@@@@#......................................................::---++++*+*+----++#@@@@@@@@@@@@@%%%#.     ",
    "   .+.   #%%%@@@@@@@@*.........................................................:::::::......::-+*%@@@@@@%@@@@@%%%#.     ",
    "    .##::%@@@@@@@@@@+........................................................................:-+#%@@@@@@@%%@@@@@%%.     ",
    "      .+%@@%@@@@@@@#.........................................................................::+#@@@@@%@%@@@@@%@@%+     ",
    "     ..+%%%@@@@@@@@+.........................................................................::+#@@@@@@@%%@@@%%%@%+     ",
    "       .#@@@@@@@@@%:..........................................................................:-%@@@@@@@@%%@@@%@%%*     ",
    "        +%@@@%%@@@#...........................................................................:-#@@@@@@@@@@%@@%%%%#     ",
    "         #@@@%%@@@#.............................................................................*@@@@@@@@@@@%%@%%%#.    ",
    "         :%@@%%%@@#.............................................................................:%@@@@@@@@@@@%%%%%*.    ",
    "         .%%%%@@@@#.......................................................::..:...............:.:+@@@@@@@@@@@@@%%%%.    ",
    "          #%%%@@@@%...............................................:::--++*******++++++:.........::#@@@@@@@@@@@@@@%%.    ",
    "          :@%%@@@@%........:-+*+++++****+-..:::..............:--++*##%%%%%%%%%%%%###%###+-:.....::+%@@@@@@@@@@@@@@*     ",
    "           #%@@%@@%.....+###%%#%%%%%%%%%%#*++*+:............-+**##%%%%%%%%%%%%%%%%%%#%%%###*+...::-*%@@@@@@@@@@@%@#     ",
    "            %%%%@@@...+*##%%%%%%%%%%%@%%###**++:-:::....:..:++**##########%##%%%%%%%%%%%%%%##*-:::-:*@@@@@%@@@@@%@.     ",
    "            +%%%@@@.-##%%%%%%%%%%%%%###**++**+---::.....::::-++++++++----:::::::----+***######*:..::+%@@@@@%@@#*+:      ",
    "             %@%@@@.###%%##*+--::::::::--++++++--::.......::---+++-----++---------::------+++*+-...:-%@@@@@%#+-+*-.     ",
    "             %%%%@@.-++++--:::-------+*****+++++--:........:--+++++*****#####%####****+-:------....:.#@@@%@%+-++++.     ",
    "             .#%%@@..:-::-++++++*####%%%#*****++--:.......:---+++****##**@%%%##@%*%@%%##*--::::.....:+@@@%%%+-+++-.     ",
    "              .%%@%..::.:+*+#%%#*@%%%##@++***------.......:-----:-##**+-:*%@@%%%**##*****++--:......:+@@@%*:-:+++.      ",
    "               +%%%-....:+##**+-.+%@@%%*+++++-:-:::......::------:::-++++++-++++*++-------:::........+@@@#:::.-++.      ",
    "               .*%%+....:-.::++******---+++----::::.......:---:::----++++-+--++------:::............:+@@%+:::::+-.      ",
    "               .-#@+.........:-:-----++++---:::.::........::--:::..:::-------::::.::...............::+@%#+---:.+-       ",
    "                .+##..........:::-----:-:......::.........::-::-::::...:::::::::::...................+#.+++-+-:-.       ",
    "                 -.-.......................................:::::::::.................................+-.--+++-::        ",
    "                 .:::.......................................::::::.......:..........................-*:.:-+*+--.        ",
    "                  .:-.......................................:::.....................................*-.-++++-:-         ",
    "                  ..:.....................................::::::---::...:..........................:*.++:..:--:         ",
    "                   .........................:..............:------:-----::::.......................-+::....:--.         ",
    "                   ..:..................:::..................:::....:-------::.....................-:::.....:.          ",
    "                    ..................::--........................:::-+---+++--::...............:..-:.:::..:-           ",
    "                    .................::-::..................::::-----+---:::-+++-::................--:.:::-:.           ",
    "                     ..............::-::...::-+-::...:::::---+*****++---::-::---+*+-::.....:::..:::..                   ",
    "                       ..........:---:.....:::+++----++++---++++++++++++-----------++-:::.:::::::-.                     ",
    "                         .......:--:::::::::---+-++--+++++++++*++**++***+--++++---+--++-:::::::::-                      ",
    "                         .......---::-----:-+-++--+++-++--+++++++++++*+-+++-++---------::-::::::::                      ",
    "                         .......--::::--+---+++-+-++-------++-:---:------------+--+--:.::-::::::-.                      ",
    "                          ......::.:::-::.::-:.::...:.::---::::::::::-----+*##*+:--:::::::::::---                       ",
    "                          ........:::-++-.:::...::..::::::.:--++++++++**#%%*+-:---:...::::--:::+.                       ",
    "                           .......::::-+*#*++++++-----++++++******#******+--::---::..::::--:::-:                        ",
    "                           .:.....:.::...:+--++++**************+++--++++--:::::::...:::::-:--::.                        ",
    "                            .:.....::......:------------::-------++++-::::::::::...:::::::-::-:.                        ",
    "                             .................::-------::----------::::::::::::...::::::::-:--:.                        ",
    "                              ...................:::--:------:::::.:::::::::::::::::::::-----::.                        ",
    "                               .............:.::::---++++++++---::::::::::::::.:::::::::----:::                         ",
    "                                :.............:::::--+++++++---:::::::::::::::.::::::::-----::                          ",
    "                                 ..................::---+++----::::..::::::::::::-:-:-----::::                          ",
    "                                 ...................:::---+-::::..:..:::::::::::------+---:::                           ",
    "                                 ......................:::::::::......:::::.::---:---+--::::                            ",
    "                                  ..:...................:-::.::........:::::::-:---+---::::                             ",
    "                                   ....................:::-::::::::..::..::-::--+++----:::                              ",
    "                                     ..:.......:...:......:--::--:::::::::-:-+++++---:::                                ",
    "                                       :-:....:::::-::...::---:--+---------++*+------:                                  ",
    "                                         ---:-:----+:-:::--------+-+-++++++*+-----::                                    ",
    "                                           +*+-+-+-+-+++----+++++++*-+++**-----:-                                       ",
    "                                              ******+++*++++***********+-----:                                          ",
    "                                                  +*#####**#####***+--:--:                                              ",
  ];

  // Tinta con la que se pinta cada glifo: el índice de colores() más abajo
  const TONOS = { piel: 0, oscuro: 1 };
  const GLIFOS_DE_PIEL = new Set([".", ":", "-"]);

  function tonoDeGlifo(glifo) {
    return GLIFOS_DE_PIEL.has(glifo) ? TONOS.piel : TONOS.oscuro;
  }

  // La celda más grande en la que cabe el dibujo entero, con la proporción de un
  // glifo monoespaciado: el doble de alta que de ancha
  function tamanoDeCelda(ancho, alto, columnasDibujo, filasDibujo) {
    const celdaY = Math.min(alto / filasDibujo, (2 * ancho) / columnasDibujo);
    return { celdaX: celdaY / 2, celdaY };
  }

  // El dibujo centrado en la rejilla: por celda, el glifo ("" si no se pinta) y su
  // tinta. Si la rejilla es más pequeña que el dibujo, se recorta por igual a cada lado
  function celdasDesdeDibujo(dibujo, columnas, filas) {
    const anchoDibujo = Math.max(...dibujo.map((fila) => fila.length));
    const margenIzquierdo = Math.floor((columnas - anchoDibujo) / 2);
    const margenSuperior = Math.floor((filas - dibujo.length) / 2);

    const glifos = new Array(columnas * filas).fill("");
    const tonos = new Uint8Array(columnas * filas);
    for (let fila = 0; fila < filas; fila++) {
      const filaDelDibujo = dibujo[fila - margenSuperior] || "";
      for (let columna = 0; columna < columnas; columna++) {
        const glifo = filaDelDibujo[columna - margenIzquierdo] || " ";
        if (glifo === " ") continue;
        glifos[fila * columnas + columna] = glifo;
        tonos[fila * columnas + columna] = tonoDeGlifo(glifo);
      }
    }
    return { glifos, tonos };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { DIBUJO, RAMPA, TONOS, tonoDeGlifo, celdasDesdeDibujo, tamanoDeCelda };
  }
  if (typeof document === "undefined") return;

  // ---------- En la página ----------

  const hueco = document.querySelector(".retrato-ascii");
  if (!hueco) return;

  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
  const punteroFino = window.matchMedia("(hover: hover) and (pointer: fine)");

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
  let glifos = [];
  let tonos = new Uint8Array(0);
  let visible = true;
  let ultimo = 0;
  const puntero = { c: -100, f: -100 };
  // Intensidad del revuelto por celda: 1 al pasar el puntero, decae con el tiempo
  let revuelto = new Float32Array(0);

  // Colores desde los tokens, para que el retrato siga el tema
  function colores() {
    const estilo = getComputedStyle(hueco);
    return [
      estilo.getPropertyValue("--retrato-piel").trim() || "#8fa6cc",
      estilo.getPropertyValue("--retrato-oscuro").trim() || "#10131c",
    ];
  }

  // Ajusta la rejilla al hueco y coloca el dibujo en ella
  function medir() {
    escala = Math.min(window.devicePixelRatio || 1, 1.5);
    const ancho = hueco.clientWidth;
    const alto = hueco.clientHeight;
    ({ celdaX, celdaY } = tamanoDeCelda(ancho, alto, DIBUJO[0].length, DIBUJO.length));
    columnas = Math.floor(ancho / celdaX);
    filas = Math.floor(alto / celdaY);
    lienzo.width = Math.round(columnas * celdaX * escala);
    lienzo.height = Math.round(filas * celdaY * escala);
    lienzo.style.width = `${columnas * celdaX}px`;
    lienzo.style.height = `${filas * celdaY}px`;

    ({ glifos, tonos } = celdasDesdeDibujo(DIBUJO, columnas, filas));
    revuelto = new Float32Array(columnas * filas);
    ctx.font = `${Math.round(celdaY * 0.82 * escala)}px ${FUENTE}`;
    ctx.textBaseline = "top";
  }

  function pintar() {
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    const tintas = colores();
    // Una pasada por tinta: cambiar fillStyle en cada celda es lo que más cuesta
    for (let tono = 0; tono < tintas.length; tono++) {
      ctx.fillStyle = tintas[tono];
      for (let f = 0; f < filas; f++) {
        for (let c = 0; c < columnas; c++) {
          const i = f * columnas + c;
          if (glifos[i] === "" || tonos[i] !== tono) continue;
          const mezcla = revuelto[i];
          const letra = mezcla > 0.15 && Math.random() < mezcla
            ? REVUELTO[(Math.random() * REVUELTO.length) | 0]
            : glifos[i];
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
    medir();
    pintar();
  }).observe(hueco);

  // La fuente del lienzo no se carga sola: se pide antes del primer dibujo
  const fuente = document.fonts ? document.fonts.load(`14px ${FUENTE}`) : Promise.resolve();
  fuente.catch(() => {}).then(() => {
    medir();
    pintar();
    hueco.classList.add("is-listo");
  });
})();
