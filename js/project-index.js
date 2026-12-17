(function (root) {
  "use strict";

  const CASE_VERB = "leer su caso de estudio en la web";

  function clean(text) {
    const oneLine = text.replace(/\s+/g, " ");
    return oneLine.replaceAll("↗", "").replaceAll("→", "").trim();
  }

  function textOf(element) {
    return element ? clean(element.textContent) : "";
  }

  function targetOf(card, id) {
    if (!card) return null;
    if (card.classList.contains("case")) return { internal: true, href: `#${id}`, verb: CASE_VERB };
    const link = card.querySelector(".project__link");
    if (!link) return null;
    return { internal: false, href: link.href, verb: textOf(link).toLowerCase() };
  }

  function readProject(row, page) {
    const link = row.querySelector(".index__name");
    const href = link.getAttribute("href");
    const id = href.slice(1);
    const card = page.getElementById(id);
    const cardData = card ? card.dataset : {};
    return {
      id,
      title: textOf(link),
      type: textOf(row.querySelector(".index__type")),
      fact: textOf(row.querySelector(".index__fact")),
      image: row.dataset.preview,
      imageFit: row.dataset.previewFit === "contain" ? "contain" : "cover",
      video: row.dataset.video,
      href,
      description: card ? textOf(card.querySelector(".project__desc, .case__summary")) : "",
      specs: {
        engine: cardData.specEngine,
        stack: cardData.specStack,
        team: cardData.specTeam,
        role: cardData.specRole,
        fact: cardData.specFact,
      },
      target: targetOf(card, id),
    };
  }

  function readProjects(rows, page) {
    const source = page || root.document;
    return [...rows].map((row) => readProject(row, source));
  }

  const api = { readProjects };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ProjectIndex = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
