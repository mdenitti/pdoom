import { createRouter } from "./router.js";
import { stripBase } from "./base-path.js";
import { renderAppShell, showToast, updateShellNav } from "./components/layout.js";
import { renderHomePage } from "./pages/home.js";
import { renderCijfersPage } from "./pages/cijfers.js";
import { renderMotorkapPage } from "./pages/motorkap.js";
import { renderVerloopPage } from "./pages/verloop.js";
import { renderMethodePage } from "./pages/methode.js";
import { renderFaqPage } from "./pages/faq.js";
import { renderApiPage } from "./pages/api.js";
import { renderTeamPage, renderTeamBioPage } from "./pages/team.js";
import { renderStemPage } from "./pages/stem.js";
import { renderKlasbordPage } from "./pages/klasbord.js";
import { renderEventDetailPage } from "./pages/event-detail.js";
import { renderAdminPage } from "./pages/admin.js";
import { getTeamMemberBySlug } from "./data/team.js";
import { initAnalytics, onRouteChange } from "./analytics.js";

const CANONICAL_ORIGIN = "https://p-doom.be";
const ROUTE_TITLES = {
  home: "p-doom.be · SyntraPXL Full stack & AI automation developer",
  cijfers: "Alle cijfers, scenario's & nieuwsbronnen · p-doom.be",
  motorkap: "3D Motorkap · p-doom.be AI-risicoradar",
  verloop: "Historisch Verloop (2023-2026) · p-doom.be",
  methode: "Methode & Competing-Risks Wiskunde · p-doom.be",
  faq: "FAQ & Begrippenlijst · p-doom.be",
  api: "Publieke API & Badge · p-doom.be",
  stem: "Publiekspeiling: Stem over AI & p(doom) · p-doom.be",
  klasbord: "Live Klasbord · p-doom.be",
  team: "Team SyntraPXL · p-doom.be",
  admin: "Redactie & Pipeline Beheer · p-doom.be",
  "event-detail": "Gebeurtenisdossier · p-doom.be"
};

function updateClientSeo(match) {
  if (typeof document === "undefined") return;
  let title = ROUTE_TITLES[match.name] || ROUTE_TITLES.home;
  let canonicalPath = "/";

  if (match.name === "cijfers") canonicalPath = "/cijfers";
  else if (match.name === "motorkap") canonicalPath = "/motorkap";
  else if (match.name === "verloop") canonicalPath = "/verloop";
  else if (match.name === "methode") canonicalPath = "/methode";
  else if (match.name === "faq") canonicalPath = "/faq";
  else if (match.name === "api") canonicalPath = "/api";
  else if (match.name === "team") canonicalPath = "/team";
  else if (match.name === "admin") canonicalPath = "/admin";
  else if (match.name === "stem") {
    const groep = match.params?.groep || "algemeen";
    canonicalPath = groep === "algemeen" ? "/stem" : `/stem/${encodeURIComponent(groep)}`;
  } else if (match.name === "klasbord") {
    const groep = match.params?.groep || "algemeen";
    canonicalPath = `/stem/${encodeURIComponent(groep)}/live`;
  } else if (match.name === "team-bio") {
    const member = getTeamMemberBySlug(match.params?.slug || "");
    if (member) {
      title = `${member.name} (${member.role}) · Team p-doom.be`;
      canonicalPath = `/team/${encodeURIComponent(member.slug)}`;
    } else {
      canonicalPath = "/team";
    }
  } else if (match.name === "event-detail") {
    canonicalPath = `/gebeurtenis/${encodeURIComponent(match.params?.slug || "")}`;
  }

  document.title = title;
  const canonicalEl = document.querySelector('link[rel="canonical"]');
  if (canonicalEl) {
    canonicalEl.setAttribute("href", `${CANONICAL_ORIGIN}${canonicalPath}`);
  }
}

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
    if (stripBase(window.location.pathname) !== "/cijfers") {
      router.navigate("/cijfers" + (query ? `?q=${encodeURIComponent(query)}` : ""));
    } else {
      window.dispatchEvent(new CustomEvent("pdoom:header-search", { detail: { query } }));
    }
  }
});

router = createRouter({
  onRoute: async (match, query) => {
    updateShellNav(match.name);
    updateClientSeo(match);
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
      case "cijfers":
        return renderCijfersPage(shell.mainEl, ctx);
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
      case "api":
        return renderApiPage(shell.mainEl, ctx);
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
