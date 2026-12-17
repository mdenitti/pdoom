import { stripBase, withBase } from "./base-path.js";

/**
 * Match a normalized pathname against all supported p-doom.be SPA routes.
 */
export function matchRoute(rawPathname) {
  const stripped = stripBase(rawPathname || "/");
  const clean = stripped.replace(/\/+$/, "") || "/";

  if (clean === "/") return { name: "home", params: {} };
  if (clean === "/cijfers") return { name: "cijfers", params: {} };
  if (clean === "/motorkap") return { name: "motorkap", params: {} };
  if (clean === "/verloop") return { name: "verloop", params: {} };
  if (clean === "/methode") return { name: "methode", params: {} };
  if (clean === "/faq") return { name: "faq", params: {} };
  if (clean === "/api") return { name: "api", params: {} };
  if (clean === "/team") return { name: "team", params: {} };
  if (clean === "/admin") return { name: "admin", params: {} };
  if (clean === "/stem") return { name: "stem", params: { groep: "algemeen" } };

  const teamMatch = clean.match(/^\/team\/([^/]+)$/);
  if (teamMatch) {
    return { name: "team-bio", params: { slug: decodeURIComponent(teamMatch[1]) } };
  }

  const liveMatch = clean.match(/^\/stem\/([^/]+)\/live$/);
  if (liveMatch) {
    return { name: "klasbord", params: { groep: decodeURIComponent(liveMatch[1]) } };
  }

  const groupMatch = clean.match(/^\/stem\/([^/]+)$/);
  if (groupMatch) {
    return { name: "stem", params: { groep: decodeURIComponent(groupMatch[1]) } };
  }

  const eventMatch = clean.match(/^\/gebeurtenis\/([^/]+)$/);
  if (eventMatch) {
    return { name: "event-detail", params: { slug: decodeURIComponent(eventMatch[1]) } };
  }

  return { name: "home", params: {} };
}

/**
 * Create a History API SPA router that tears down the active page handle on route transitions.
 */
export function createRouter({ onRoute }) {
  let currentHandle = null;

  async function resolve(pathname = window.location.pathname, search = window.location.search) {
    if (currentHandle && typeof currentHandle.destroy === "function") {
      try {
        currentHandle.destroy();
      } catch {
        // Ensure route transition continues even if cleanup encounters a disposed resource
      }
      currentHandle = null;
    }

    const match = matchRoute(pathname);
    const query = new URLSearchParams(search);
    const handle = await onRoute(match, query);
    currentHandle = handle || null;
  }

  function navigate(targetPath, options = {}) {
    const url = new URL(targetPath, window.location.origin);
    const logicalPath = stripBase(url.pathname);
    const nextFull = withBase(logicalPath) + url.search;
    const curFull = window.location.pathname + window.location.search;
    if (nextFull !== curFull) {
      if (options.replace) {
        window.history.replaceState({}, "", nextFull);
      } else {
        window.history.pushState({}, "", nextFull);
      }
    }
    if (!options.skipScroll) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    return resolve(logicalPath, url.search);
  }

  function handlePopState() {
    resolve(window.location.pathname, window.location.search);
  }

  function handleDocumentClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    const anchor = e.target.closest("a[data-link]");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("http") || href.startsWith("//") || href.startsWith("#")) return;
    e.preventDefault();
    navigate(href);
  }

  function start() {
    window.addEventListener("popstate", handlePopState);
    document.addEventListener("click", handleDocumentClick);
    return resolve(window.location.pathname, window.location.search);
  }

  function destroy() {
    window.removeEventListener("popstate", handlePopState);
    document.removeEventListener("click", handleDocumentClick);
    if (currentHandle && typeof currentHandle.destroy === "function") {
      currentHandle.destroy();
      currentHandle = null;
    }
  }

  return { navigate, resolve, start, destroy };
}
