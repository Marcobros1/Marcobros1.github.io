(() => {
  "use strict";

  const VISIBLE_ROWS = 9;
  const SPEED = 42;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const shuffle = (list) =>
    list
      .map((item) => ({ item, key: Math.random() }))
      .sort((first, second) => first.key - second.key)
      .map((entry) => entry.item);

  let mounted = false;
  let update = () => {};

  function publish(available) {
    const lines = available.flatMap((source) => source.code.split("\n")).filter((line) => line.trim().length > 6);
    if (!mounted) {
      if (lines.length) {
        mounted = true;
        start(lines);
      }
    } else {
      update(lines);
    }
  }

  function mountLayer() {
    const layer = document.createElement("div");
    layer.className = "code-background";
    layer.setAttribute("aria-hidden", "true");
    document.body.prepend(layer);
    return layer;
  }

  function start(lines) {
    const layer = mountLayer();
    const rows = [];

    for (let i = 0; i < VISIBLE_ROWS; i++) {
      const row = document.createElement("p");
      row.className = "code-background__row";
      row.style.setProperty("--row", String(i));
      layer.append(row);
      rows.push(row);
    }

    let shuffled = shuffle(lines);
    let next = 0;
    const take = () => {
      if (!shuffled.length) return "";
      const text = shuffled[next % shuffled.length];
      next++;
      return text;
    };
    update = (fresh) => {
      shuffled = shuffle(fresh);
    };

    rows.forEach((row) => {
      row.textContent = take();
    });

    if (reducedMotion.matches) {
      return;
    }

    let last = performance.now();
    let active = true;
    const positions = rows.map(() => 0);

    function step(now) {
      if (!active) return;
      const dt = (now - last) / 1000;
      last = now;
      const width = window.innerWidth;

      rows.forEach((row, i) => {
        positions[i] -= SPEED * dt;
        const rowWidth = row.offsetWidth || 1;
        if (positions[i] < -rowWidth) {
          positions[i] = width;
          row.textContent = take();
        }
        row.style.transform = `translate3d(${positions[i]}px, 0, 0)`;
      });

      requestAnimationFrame(step);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        active = false;
      } else if (!active) {
        active = true;
        last = performance.now();
        requestAnimationFrame(step);
      }
    });

    rows.forEach((row, i) => {
      positions[i] = window.innerWidth * (i / rows.length);
    });
    requestAnimationFrame(step);
  }

  if (!window.matchMedia("(max-width: 560px)").matches) {
    window.CodeSource.subscribe(publish);
  }
})();
