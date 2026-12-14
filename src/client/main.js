import { createRouter } from "./router.js";
import { stripBase } from "./base-path.js";
import { renderAppShell, showToast, updateShellNav } from "./components/layout.js";
import { renderHomePage } from "./pages/home.js";
import { renderMotorkapPage } from "./pages/motorkap.js";
import { renderVerloopPage } from "./pages/verloop.js";
import { renderMethodePage } from "./pages/methode.js";
import { renderFaqPage } from "./pages/faq.js";
import { renderTeamPage, renderTeamBioPage } from "./pages/team.js";
import { renderStemPage } from "./pages/stem.js";
import { renderKlasbordPage } from "./pages/klasbord.js";
import { renderEventDetailPage } from "./pages/event-detail.js";
import { renderAdminPage } from "./pages/admin.js";
import { initAnalytics, onRouteChange } from "./analytics.js";

const rootEl = document.getElementById("app");
const appState = {
  searchQuery: "",
  activeMode: "news",
  activeGroup: "algemeen",
  methodePreset: null
};

let router = null;

const shell = renderAppShell(rootEl, {
  onNavigate: (path) => router.navigate(path),
  onHeaderSearch: (query) => {
    appState.searchQuery = query;
    if (stripBase(window.location.pathname) !== "/") {
      router.navigate("/" + (query ? `?q=${encodeURIComponent(query)}` : ""));
    } else {
      window.dispatchEvent(new CustomEvent("pdoom:header-search", { detail: { query } }));
    }
  }
});

router = createRouter({
  onRoute: async (match, query) => {
    updateShellNav(match.name);
    onRouteChange();

    const ctx = {
      navigate: (path, opts) => router.navigate(path, opts),
      showToast,
      appState,
      params: match.params,
      query
    };

    switch (match.name) {
      case "home":
        return renderHomePage(shell.mainEl, ctx);
      case "motorkap":
        return renderMotorkapPage(shell.mainEl, {
          navigate: ctx.navigate,
          initialMode: query.get("mode") || appState.activeMode || "news",
          initialGroup: query.get("groep") || appState.activeGroup || "algemeen",
          initialFocusSlug: query.get("focus") || "",
          initialHillSlug: query.get("hill") || ""
        });
      case "verloop":
        return renderVerloopPage(shell.mainEl, ctx);
      case "methode":
        return renderMethodePage(shell.mainEl, ctx);
      case "faq":
        return renderFaqPage(shell.mainEl, ctx);
      case "team":
        return renderTeamPage(shell.mainEl, ctx);
      case "team-bio":
        return renderTeamBioPage(shell.mainEl, ctx);
      case "stem":
        return renderStemPage(shell.mainEl, ctx);
      case "klasbord":
        return renderKlasbordPage(shell.mainEl, ctx);
      case "event-detail":
        return renderEventDetailPage(shell.mainEl, ctx);
      case "admin":
        return renderAdminPage(shell.mainEl, ctx);
      default:
        return renderHomePage(shell.mainEl, ctx);
    }
  }
});

initAnalytics();
router.start();
