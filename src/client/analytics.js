/**
 * Google Analytics 4 voor p-doom.be met cookietoestemming (Consent Mode v2, basic).
 *
 * - gtag.js wordt pas geladen nadat de bezoeker op "Aanvaarden" klikt.
 * - Advertentiesignalen staan altijd uit; enkel analytics_storage wordt toegestaan.
 * - Paginaweergaven bij SPA-navigatie komen van de GA4 "verbeterde meting"
 *   (paginawijzigingen via browsergeschiedenis), dus hier geen eigen page_view.
 * - Eigen events: nav_click, stem_qr_click, vote_cast, scroll_depth.
 */

export const GA_MEASUREMENT_ID = "G-N9FTWG3GSS";

const CONSENT_KEY = "pdoom_analytics_consent"; // "granted" | "denied"
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", ""]);
const SCROLL_MARKS = [25, 50, 75, 100];

const GA_DISABLE_KEY = `ga-disable-${GA_MEASUREMENT_ID}`;

let gtagLoaded = false; // script + config zijn eenmalig ingeladen
let analyticsEnabled = false; // huidige toestemming in deze pagina
let scrollMarksSent = new Set();
let scrollTicking = false;

function isTrackingHost() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return !LOCAL_HOSTS.has(host) && !host.endsWith(".localhost") && !host.endsWith(".test");
}

function readConsent() {
  try {
    return localStorage.getItem(CONSENT_KEY);
  } catch {
    return null;
  }
}

function writeConsent(value) {
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // Geen opslag beschikbaar: keuze geldt dan enkel voor deze pagina
  }
}

function ensureGtagStub() {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied"
    });
  }
}

function enableAnalytics() {
  if (!isTrackingHost()) return;
  analyticsEnabled = true;
  // Een eerdere weigering in deze pagina zette GA volledig uit; terug aanzetten.
  window[GA_DISABLE_KEY] = false;
  ensureGtagStub();
  // Bij elke aanvaarding opnieuw "granted" sturen, ook als gtag al geladen is.
  window.gtag("consent", "update", { analytics_storage: "granted" });

  if (gtagLoaded) return;
  gtagLoaded = true;
  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID);

  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(s);
}

function disableAnalytics() {
  analyticsEnabled = false;
  if (!gtagLoaded) return;
  // ga-disable stopt elke hit naar GA, ook de automatische page_views van de
  // verbeterde meting. Enkel analytics_storage op denied zetten volstaat niet:
  // dan kan GA nog cookieloze pings sturen.
  window[GA_DISABLE_KEY] = true;
  window.gtag("consent", "update", { analytics_storage: "denied" });
  clearGaCookies();
}

function clearGaCookies() {
  const parts = window.location.hostname.split(".");
  const domains = ["", window.location.hostname];
  if (parts.length > 1) domains.push("." + parts.slice(-2).join("."));
  document.cookie.split(";").forEach((c) => {
    const name = c.split("=")[0].trim();
    if (name === "_ga" || name.startsWith("_ga_")) {
      domains.forEach((d) => {
        document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
      });
    }
  });
}

/**
 * Stuur een GA4-event, enkel als er toestemming is.
 */
export function track(eventName, params = {}) {
  if (!analyticsEnabled || typeof window.gtag !== "function") return;
  window.gtag("event", eventName, params);
}

function hideBanner() {
  document.getElementById("consentBanner")?.classList.add("hidden");
}

export function showConsentBanner() {
  document.getElementById("consentBanner")?.classList.remove("hidden");
}

function setConsent(granted) {
  writeConsent(granted ? "granted" : "denied");
  hideBanner();
  if (granted) {
    enableAnalytics();
  } else {
    disableAnalytics();
  }
}

function renderBanner() {
  if (document.getElementById("consentBanner")) return;
  const el = document.createElement("div");
  el.id = "consentBanner";
  el.className = "consent-banner hidden";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-label", "Cookietoestemming");
  el.innerHTML = `
    <p class="consent-text">
      We willen meten hoe p-doom.be gebruikt wordt (Google Analytics).
      Daarvoor zetten we enkel cookies als jij dat goed vindt. Geen advertenties, geen profilering.
    </p>
    <div class="consent-actions">
      <button type="button" class="btn-pill-outline" data-consent="denied">Weigeren</button>
      <button type="button" class="btn-pill" data-consent="granted">Aanvaarden</button>
    </div>
  `;
  el.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-consent]");
    if (!btn) return;
    setConsent(btn.getAttribute("data-consent") === "granted");
  });
  document.body.appendChild(el);
}

function navLocation(anchor) {
  if (anchor.closest("#mobileNavDrawer") || anchor.closest(".header-mobile-actions")) return "mobile";
  if (anchor.closest(".site-header") || anchor.closest(".home-min-header")) return "header";
  if (anchor.closest("#siteFooter") || anchor.closest(".home-min-footer")) return "footer";
  return "page";
}

function handleLinkClick(e) {
  const settingsLink = e.target.closest("[data-cookie-settings]");
  if (settingsLink) {
    e.preventDefault();
    showConsentBanner();
    return;
  }

  const anchor = e.target.closest("a[data-link], a[data-nav-key]");
  if (!anchor) return;
  const href = anchor.getAttribute("href") || "";
  const location = navLocation(anchor);
  if (location === "page") return;

  const navKey = anchor.getAttribute("data-nav-key") || "";
  if (navKey === "stem") {
    track("stem_qr_click", { nav_location: location });
  }
  track("nav_click", {
    nav_key: navKey || href,
    nav_text: (anchor.textContent || "").trim().slice(0, 60),
    nav_location: location
  });
}

function checkScrollDepth() {
  scrollTicking = false;
  // Zonder toestemming geen mijlpalen afvinken, anders gaan ze verloren voor
  // een bezoeker die pas na het scrollen aanvaardt.
  if (!analyticsEnabled) return;
  const doc = document.documentElement;
  const scrollable = doc.scrollHeight - window.innerHeight;
  const pct = scrollable <= 0 ? 100 : Math.round((window.scrollY / scrollable) * 100);
  SCROLL_MARKS.forEach((mark) => {
    if (pct >= mark && !scrollMarksSent.has(mark)) {
      scrollMarksSent.add(mark);
      track("scroll_depth", { percent_scrolled: mark, page_path: window.location.pathname });
    }
  });
}

function handleScroll() {
  if (scrollTicking) return;
  scrollTicking = true;
  window.requestAnimationFrame(checkScrollDepth);
}

/**
 * Oproepen bij elke SPA-routewissel zodat de scrolldiepte per pagina opnieuw telt.
 */
export function onRouteChange() {
  scrollMarksSent = new Set();
}

/**
 * Initialiseer banner, toestemming en event-listeners. Eenmalig oproepen bij app-start.
 */
export function initAnalytics() {
  if (!isTrackingHost()) return;
  renderBanner();

  const consent = readConsent();
  if (consent === "granted") {
    enableAnalytics();
  } else if (consent !== "denied") {
    showConsentBanner();
  }

  document.addEventListener("click", handleLinkClick, true);
  window.addEventListener("scroll", handleScroll, { passive: true });
}
