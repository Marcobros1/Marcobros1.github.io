(() => {
  "use strict";

  const USER = "Marcobros1";
  const EVENTS_URL = `https://api.github.com/users/${USER}/events/public?per_page=30`;
  const HOW_MANY = 6;

  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  function shortName(repository) {
    const prefix = `${USER}/`;
    return repository.startsWith(prefix) ? repository.slice(prefix.length) : repository;
  }

  function urlFor(event, path) {
    return `https://github.com/${event.repo.name}${path}`;
  }

  function entry(event, action, target, link) {
    return { action, target, repo: shortName(event.repo.name), link, date: event.created_at };
  }

  function fromPush(event) {
    const ref = event.payload.ref;
    if (!ref.startsWith("refs/heads/")) return null;
    const branch = ref.slice("refs/heads/".length);
    return entry(event, "Subí cambios a", branch, urlFor(event, `/tree/${branch}`));
  }

  function fromPullRequest(event) {
    const { action: githubAction, number, pull_request: pullRequest } = event.payload;
    const closedAndMerged = githubAction === "closed" && Boolean(pullRequest && pullRequest.merged);
    const merged = githubAction === "merged" || closedAndMerged;

    let action = null;
    if (githubAction === "opened") action = "Abrí el";
    if (merged) action = "Fusioné el";
    if (!action) return null;

    return entry(event, action, `PR #${number}`, urlFor(event, `/pull/${number}`));
  }

  const REVIEW_ACTIONS = {
    approved: "Aprobé el",
    changes_requested: "Pedí cambios en el",
    commented: "Revisé el",
  };

  function fromReview(event) {
    const { action, review, pull_request: pullRequest } = event.payload;
    if (action !== "created") return null;
    const text = REVIEW_ACTIONS[review.state.toLowerCase()];
    if (!text) return null;
    return entry(event, text, `PR #${pullRequest.number}`, review.html_url);
  }

  function fromPullRequestComment(event) {
    const { action, comment, pull_request: pullRequest } = event.payload;
    if (action !== "created") return null;
    return entry(event, "Comenté en el", `PR #${pullRequest.number}`, comment.html_url);
  }

  // GitHub reports a plain PR comment as an issue comment
  function fromIssueComment(event) {
    const { action, comment, issue } = event.payload;
    if (action !== "created") return null;
    const kind = issue.pull_request ? "PR" : "issue";
    return entry(event, "Comenté en el", `${kind} #${issue.number}`, comment.html_url);
  }

  function fromCreate(event) {
    const { ref_type: kind, ref } = event.payload;
    if (kind === "repository") return entry(event, "Creé el repositorio", "", urlFor(event, ""));
    if (kind === "branch") return entry(event, "Creé la rama", ref, urlFor(event, `/tree/${ref}`));
    return null;
  }

  const DESCRIBERS = new Map([
    ["PushEvent", fromPush],
    ["PullRequestEvent", fromPullRequest],
    ["PullRequestReviewEvent", fromReview],
    ["PullRequestReviewCommentEvent", fromPullRequestComment],
    ["IssueCommentEvent", fromIssueComment],
    ["CreateEvent", fromCreate],
  ]);

  function describeEvent(event) {
    const describe = DESCRIBERS.get(event.type);
    return describe ? describe(event) : null;
  }

  function latestInteractions(events, howMany) {
    if (!Array.isArray(events)) return [];
    return events
      .map(describeEvent)
      .filter((line) => line !== null)
      .sort((one, other) => Date.parse(other.date) - Date.parse(one.date))
      .slice(0, howMany);
  }

  function startOfDay(date) {
    const day = new Date(date);
    day.setHours(0, 0, 0, 0);
    return day;
  }

  function timeAgo(dateText, now = new Date()) {
    const date = new Date(dateText);
    const elapsed = now - date;
    if (elapsed < MINUTE) return "hace un momento";
    if (elapsed < HOUR) return `hace ${Math.floor(elapsed / MINUTE)} min`;
    if (elapsed < DAY) return `hace ${Math.floor(elapsed / HOUR)} h`;

    const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY);
    if (days === 1) return "ayer";
    if (days < 7) return `hace ${days} días`;
    return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { describeEvent, latestInteractions, timeAgo };
  }
  if (typeof document === "undefined") return;

  // Without a token GitHub allows 60 requests per hour per visitor, so the result is cached for 10 minutes
  const CACHE_KEY = "github-activity";
  const CACHE_DURATION = 10 * MINUTE;

  function readCache() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      const fresh = saved && Date.now() - saved.savedAt < CACHE_DURATION;
      return fresh ? saved.lines : null;
    } catch (error) {
      return null;
    }
  }

  function writeCache(lines) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), lines }));
    } catch (error) {
      // No storage (private mode or full quota): fetch again next time
    }
  }

  async function fetchLines() {
    const cached = readCache();
    if (cached) return cached;

    const response = await fetch(EVENTS_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(`GitHub responded ${response.status}`);
    const lines = latestInteractions(await response.json(), HOW_MANY);
    writeCache(lines);
    return lines;
  }

  // createElement and textContent only: nothing GitHub returns is inserted as HTML

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function createText(line) {
    const text = createElement("span", "github-activity__text");
    if (line.target === "") {
      text.append(`${line.action} `, createElement("strong", "", line.repo));
      return text;
    }
    text.append(`${line.action} `, createElement("strong", "", line.target), ` en ${line.repo}`);
    return text;
  }

  function createRow(line) {
    const row = createElement("li", "github-activity__row");
    const link = createElement("a", "github-activity__link");
    link.href = line.link;
    link.target = "_blank";
    link.rel = "noopener";
    link.append(
      createElement("span", "github-activity__when", timeAgo(line.date)),
      createText(line),
      createElement("span", "sr-only", " (se abre en otra pestaña)"),
    );
    row.append(link);
    return row;
  }

  function showNotice(list, message) {
    const notice = createElement("li", "github-activity__notice", message);
    list.replaceChildren(notice);
  }

  async function init() {
    const block = document.querySelector("[data-github-activity]");
    const list = block && block.querySelector(".github-activity__list");
    if (!list || !("fetch" in window)) return;

    block.hidden = false;
    showNotice(list, "Cargando mi actividad…");
    try {
      const lines = await fetchLines();
      if (lines.length === 0) throw new Error("No interactions to show");
      list.replaceChildren(...lines.map(createRow));
    } catch (error) {
      showNotice(list, "Ahora mismo no puedo cargar mi actividad. Puedes verla en mi perfil de GitHub.");
    }
  }

  void init();
})();
