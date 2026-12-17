import { withBase } from "../base-path.js";
import { TEAM_MEMBERS, SYNTRAPXL_COURSE_URL } from "../data/team.js";

function syntraLogoSvg(gradId, textFill) {
  return `
    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 495.5 249.9" xml:space="preserve" aria-hidden="true">
      <g>
        <path fill="#FF3521" d="M16.2,183c-3.3,0-6.4-2.1-7.6-5.4c-5.8-16.7-8.7-34.2-8.7-52C0,77.9,21.1,33.2,58,2.8c3.4-2.8,8.5-2.3,11.3,1.1s2.3,8.5-1.1,11.3C35,42.5,16,82.7,16,125.6c0,16,2.6,31.7,7.8,46.7c1.4,4.2-0.8,8.7-4.9,10.2C18,182.8,17.1,183,16.2,183z"/>
        <linearGradient id="${gradId}" gradientUnits="userSpaceOnUse" x1="55.1789" y1="34.0708" x2="167.5711" y2="228.7398" gradientTransform="matrix(1 0 0 -1 0 248.4517)">
          <stop offset="0" style="stop-color:#FF3521"/>
          <stop offset="0.1824" style="stop-color:#F12E1D"/>
          <stop offset="0.5248" style="stop-color:#CD1D12"/>
          <stop offset="0.9874" style="stop-color:#940101"/>
          <stop offset="1" style="stop-color:#920000"/>
        </linearGradient>
        <path fill="url(#${gradId})" d="M126.2,249.9c-0.7,0-1.4-0.1-2.2-0.3C68.8,234,30.2,183,30.2,125.6c0-29.2,10-57.8,28.3-80.5c17.9-22.4,43.1-38.3,70.9-44.9c4.3-1,8.6,1.6,9.6,5.9s-1.6,8.6-5.9,9.6C81.9,27.9,46.2,73,46.2,125.6c0,50.3,33.8,95,82.2,108.6c4.3,1.2,6.7,5.6,5.5,9.9C132.9,247.6,129.7,249.9,126.2,249.9z"/>
        <path fill="#FF3521" d="M159,224.5c-54.5,0-98.9-44.4-98.9-98.9c0-21.7,6.9-42.3,20-59.6c2.7-3.5,7.7-4.2,11.2-1.6c3.5,2.7,4.2,7.7,1.6,11.2c-11,14.5-16.7,31.8-16.7,50c0,45.7,37.2,82.9,82.9,82.9c29.9,0,57.5-16.2,72.2-42.2c2.2-3.8,7.1-5.2,10.9-3c3.8,2.2,5.2,7.1,3,10.9C227.7,205.2,194.7,224.5,159,224.5z"/>
      </g>
      <g fill="${textFill}">
        <path d="M261.7,62.7c-3.8,0-6.8,3-6.8,6.8v43l-22.2-46c-1.6-2.9-4.5-4.3-7.6-3.6c-3.2,0.7-5.2,3.3-5.2,6.6V142c0,3.8,3,6.8,6.8,6.8s6.8-3,6.8-6.8V99.2l22.2,45.8c1.1,2.4,3.5,3.9,6.1,3.9c0,0,6.8,0.2,6.8-6.8V69.5C268.5,65.7,265.5,62.7,261.7,62.7"/>
        <path d="M129.7,90.2c-1.7-1.7-2.5-3.9-2.3-6.3c0.5-8,11.2-10.6,15.3-3.5c1.8,3.2,5.9,4.4,9.2,2.5c9.7-7.2-3.8-18.3-12-19.8c-20.8-4-34.9,21.3-20,36.6l20,20.5c1.9,2,2.7,4.2,2.4,6.9c-0.4,3-1.5,5-3.4,6.3l0,0c-2.1,1.6-4.5,2.2-7.1,1.7c-2.6-0.6-4.6-2-5.9-4.3c-5-7.6-16.2-1-11.7,6.8c11,19,39.9,12.3,41.7-9.6c0.5-6.4-1.8-12.7-6.3-17.4L129.7,90.2z"/>
        <path d="M207.2,63.4c-3.2-1.8-7.5-0.2-9.1,3.1l-11.5,22.9l-11.4-22.9c-1.5-3.3-5.9-4.8-9-3.1c-3.3,1.6-4.8,5.9-3.1,9.2l16.8,33.5v36c0,3.8,3,6.8,6.8,6.8s6.8-3,6.8-6.8v-36l16.8-33.5C212,69.2,210.6,65.1,207.2,63.4"/>
        <path d="M316.8,62.6h-32.5c-3.8,0-6.8,3-6.8,6.8s3,6.8,6.8,6.8h9.5V142c0,3.8,3,6.8,6.8,6.8s6.8-3,6.8-6.8V76.2h9.5c3.8,0,6.8-3,6.8-6.8C323.5,65.6,320.6,62.6,316.8,62.6z"/>
        <path d="M416.3,117.8h-12.5L410,95L416.3,117.8z M436.6,140.2l-20-72.5c-1.4-6.6-11.6-6.6-13,0l-20,72.5c-1,3.7,1,7.3,4.7,8.3c3.5,1,7.3-1,8.3-4.6l3.5-12.6h20.1l3.5,12.6c1,3.6,4.6,5.6,8.3,4.7C435.6,147.5,437.6,143.9,436.6,140.2"/>
        <path d="M362.4,84.4V92c0,4.5-3.7,8.2-8.2,8.2H346v-24h8.2C358.7,76.2,362.4,79.9,362.4,84.4 M364.9,111c6.8-3.8,11.1-11,11.1-19v-7.6c0-12-9.8-21.8-21.8-21.8h-15c-3.8,0-6.8,3-6.8,6.8V142c0.2,9,13.3,9,13.5,0v-28.2h5.4l11.5,30.7c3.6,8.3,15.8,3.5,12.7-4.8L364.9,111z"/>
        <path d="M461.4,17.5c-18.8,0-34.1,15.3-34.1,34.1c0,18.8,15.3,34.1,34.1,34.1c18.8,0,34.1-15.3,34.1-34.1C495.5,32.8,480.2,17.5,461.4,17.5z M457.5,40.7l2.2,3.9l-3.6,5.2l-6.4-9.1H457.5z M441.7,56v6.6H435V40.7l12.6,0l6.5,9.6c-0.8,3.9-4.1,5.7-8.4,5.7H441.7z M464.2,62.7l-3.7-6.5l-3.9,6.5h-7.9l15.5-21.9h7.4l-7,10.3l7.8,11.6H464.2z M474.6,62.7l-2.6-3.8V40.7h6.8V57h9.7v5.6H474.6z"/>
        <path d="M445,45.7c-0.5,0-0.9,0.2-1.2,0.5l-0.3,0.3l-0.3-0.3c-0.3-0.3-0.8-0.5-1.3-0.5c-1.5,0.1-2.1,2.1-1,3.1l2,2c0.2,0.2,0.4,0.3,0.6,0.3c0.2,0,0.5-0.1,0.6-0.3c0,0,2-2,2-2C447.1,47.7,446.5,45.7,445,45.7z M445.3,47.9l-1.9,1.9c0,0-1.9-1.9-1.9-1.9c-0.4-0.4-0.2-1.2,0.4-1.2c0.2,0,0.3,0.1,0.4,0.2l1.1,1.1c0,0,1.1-1.1,1.1-1.1c0.2-0.2,0.6-0.2,0.8,0C445.6,47.2,445.6,47.7,445.3,47.9z"/>
      </g>
    </svg>
  `;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let toastTimer = null;
let currentShellRoute = "home";
let closeMobileMenuFn = null;

export function isDesktop3dViewport() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(min-width: 900px)").matches;
}

export function syncShellChromeForRoute(routeName = currentShellRoute) {
  const isHomeMinimal = routeName === "home";
  const isFullscreen3d = routeName === "motorkap" && isDesktop3dViewport();
  const mainEl = document.getElementById("pageMain");
  const utilityEl = document.querySelector(".utility-bar");
  const headerEl = document.querySelector(".site-header");
  const footerEl = document.getElementById("siteFooter");
  if (utilityEl) {
    utilityEl.classList.toggle("hidden", isHomeMinimal);
  }
  if (headerEl) {
    headerEl.classList.toggle("hidden", isHomeMinimal);
  }
  if (mainEl) {
    mainEl.classList.toggle("wrap", !isFullscreen3d && !isHomeMinimal);
  }
  if (footerEl) {
    footerEl.classList.toggle("hidden", isFullscreen3d || isHomeMinimal);
  }
}

export function showToast(msg) {
  const el = document.getElementById("appToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add("hidden");
  }, 3200);
}

export function updateShellNav(routeName) {
  currentShellRoute = routeName || "home";
  const map = {
    home: "home",
    cijfers: "cijfers",
    "event-detail": "cijfers",
    motorkap: "motorkap",
    verloop: "verloop",
    methode: "methode",
    faq: "faq",
    api: "api",
    team: "team",
    "team-bio": "team",
    stem: "stem",
    klasbord: "stem",
    admin: "admin"
  };
  const activeKey = map[routeName] || "home";
  document.querySelectorAll("[data-nav-key]").forEach((el) => {
    el.classList.toggle("active", el.getAttribute("data-nav-key") === activeKey);
  });

  document.querySelectorAll(".btn-pill[data-nav-key='stem'], .mobile-nav-cta[data-nav-key='stem']").forEach((qrBtn) => {
    qrBtn.classList.toggle("active-qr", activeKey === "stem");
  });

  if (typeof closeMobileMenuFn === "function") {
    closeMobileMenuFn();
  }

  syncShellChromeForRoute(currentShellRoute);
}

export function renderAppShell(rootEl, { onNavigate, onHeaderSearch }) {
  const teamHtml = TEAM_MEMBERS.map((m) => {
    const bioHref = withBase(`/team/${encodeURIComponent(m.slug)}`);
    if (m.role === "Docent") {
      return `
        <span class="team-chip docent">
          <a class="team-bio-link" href="${bioHref}" data-link title="Bekijk bio van ${escapeHtml(m.name)}">
            <span>${escapeHtml(m.name)}</span>
            <span class="team-role">Docent</span>
          </a>
          <a class="team-in-link" href="${escapeHtml(m.linkedinUrl)}" target="_blank" rel="noopener noreferrer" title="LinkedIn van ${escapeHtml(m.name)}" aria-label="LinkedIn van ${escapeHtml(m.name)}">in</a>
        </span>
      `;
    }
    return `
      <span class="team-chip">
        <a class="team-bio-link" href="${bioHref}" data-link title="Bekijk bio van ${escapeHtml(m.name)}">${escapeHtml(m.name)}</a>
        <a class="team-in-link" href="${escapeHtml(m.linkedinUrl)}" target="_blank" rel="noopener noreferrer" title="LinkedIn van ${escapeHtml(m.name)}" aria-label="LinkedIn van ${escapeHtml(m.name)}">in</a>
      </span>
    `;
  }).join("");

  rootEl.innerHTML = `
    <div class="utility-bar">
      <div class="wrap utility-inner">
        <div class="utility-links">
          <strong>SyntraPXL Cursistenproject</strong>
          <span class="utility-divider">|</span>
          <span>Initiatief van cursisten "Full stack &amp; AI automation developer" · SyntraPXL</span>
        </div>
        <div class="mono utility-meta">
          Horizon 10 jaar (2026 - 2036 · AI-2027) · Cox Competing-Risks
        </div>
      </div>
    </div>

    <header class="site-header">
      <div class="wrap header-inner">
        <div class="header-left">
          <a class="site-logo" href="${withBase("/")}" data-link aria-label="p-doom.be home - SyntraPXL">
            ${syntraLogoSvg("syntraGradHeader", "#000000")}
            <span class="logo-divider"></span>
            <span class="site-wordmark">
              <strong>p-doom.be</strong>
              <span>AI Risico-index</span>
            </span>
          </a>

          <form class="header-search" id="headerSearchForm" role="search">
            <span style="color:var(--color-intro-label); font-size:14px;" aria-hidden="true">&#9906;</span>
            <input id="headerSearchInput" type="search" placeholder="Zoek gebeurtenis..." aria-label="Zoek gebeurtenis" />
          </form>
        </div>

        <nav class="nav" aria-label="Hoofdnavigatie">
          <a class="nav-btn active" href="${withBase("/")}" data-link data-nav-key="home">Klok</a>
          <a class="nav-btn" href="${withBase("/cijfers")}" data-link data-nav-key="cijfers">Cijfers</a>
          <a class="nav-btn desktop-only-3d" href="${withBase("/motorkap")}" data-link data-nav-key="motorkap">3D Motorkap</a>
          <a class="nav-btn" href="${withBase("/verloop")}" data-link data-nav-key="verloop">Verloop</a>
          <a class="nav-btn" href="${withBase("/methode")}" data-link data-nav-key="methode">Methode</a>
          <a class="nav-btn" href="${withBase("/faq")}" data-link data-nav-key="faq">FAQ</a>
          <a class="nav-btn" href="${withBase("/api")}" data-link data-nav-key="api">API</a>
          <a class="nav-btn" href="${withBase("/team")}" data-link data-nav-key="team">Team</a>
          <a class="btn-pill" href="${withBase("/stem")}" data-link data-nav-key="stem">Stem QR</a>
        </nav>

        <div class="header-mobile-actions">
          <a class="btn-pill header-mobile-cta" href="${withBase("/stem")}" data-link data-nav-key="stem">Stem QR</a>
          <button
            id="mobileMenuToggle"
            class="hamburger-btn"
            type="button"
            aria-label="Open navigatiemenu"
            aria-expanded="false"
            aria-controls="mobileNavDrawer"
          >
            <span class="hamburger-bar"></span>
            <span class="hamburger-bar"></span>
            <span class="hamburger-bar"></span>
          </button>
        </div>
      </div>

      <div id="mobileNavDrawer" class="mobile-nav-drawer" aria-hidden="true">
        <div class="wrap mobile-nav-inner">
          <form class="mobile-search-form" id="mobileSearchForm" role="search">
            <span style="color:var(--color-intro-label); font-size:14px;" aria-hidden="true">&#9906;</span>
            <input id="mobileSearchInput" type="search" placeholder="Zoek gebeurtenis..." aria-label="Zoek gebeurtenis" />
            <button type="submit" class="mobile-search-submit">Zoek</button>
          </form>

          <nav class="mobile-nav-links" aria-label="Mobiele navigatie">
            <a class="mobile-nav-link active" href="${withBase("/")}" data-link data-nav-key="home">Klok · Home</a>
            <a class="mobile-nav-link" href="${withBase("/cijfers")}" data-link data-nav-key="cijfers">Alle cijfers &amp; Dossier</a>
            <a class="mobile-nav-link desktop-only-3d" href="${withBase("/motorkap")}" data-link data-nav-key="motorkap">3D Motorkap</a>
            <a class="mobile-nav-link" href="${withBase("/verloop")}" data-link data-nav-key="verloop">Verloop (2023 - heden)</a>
            <a class="mobile-nav-link" href="${withBase("/methode")}" data-link data-nav-key="methode">Methode &amp; Simulator</a>
            <a class="mobile-nav-link" href="${withBase("/faq")}" data-link data-nav-key="faq">FAQ &amp; Begrippenlijst</a>
            <a class="mobile-nav-link" href="${withBase("/api")}" data-link data-nav-key="api">Publieke API &amp; Badge</a>
            <a class="mobile-nav-link" href="${withBase("/team")}" data-link data-nav-key="team">Team &amp; Cursisten</a>
          </nav>

          <div class="mobile-nav-footer">
            <a class="btn-pill mobile-nav-cta" href="${withBase("/stem")}" data-link data-nav-key="stem">Stem QR · Publiekspeiling</a>
            <a class="btn-pill-outline mobile-nav-cta" href="${withBase("/stem/algemeen/live")}" data-link>Klasbord &amp; QR-projectie</a>
          </div>
        </div>
      </div>
    </header>
    <div id="mobileNavBackdrop" class="mobile-nav-backdrop" aria-hidden="true"></div>

    <main id="pageMain" class="wrap"></main>

    <footer id="siteFooter" class="site-footer">
      <div class="wrap footer-inner">
        <div>
          <div class="footer-logo">
            ${syntraLogoSvg("syntraGradFooter", "#FFFFFF")}
          </div>
          <p style="font-size:14px; line-height:1.6; margin:12px 0 0; max-width:440px;">
            <strong>p-doom.be</strong> is een initiatief van de cursisten van de opleiding
            <a href="https://www.syntrapxl.be/opleidingen/voltijdse-dagopleiding-full-stack-ai-automation-developer" target="_blank" rel="noopener noreferrer" style="color:#ffffff; font-weight:700; text-decoration:underline;">Full stack &amp; AI automation developer</a>
            van <strong>SyntraPXL</strong>.
          </p>
        </div>

        <div>
          <h4 class="footer-h4">Over de index</h4>
          <div style="font-size:13.5px; line-height:1.8;">
            <div><a href="${withBase("/cijfers")}" data-link>Alle cijfers, scenario's &amp; nieuwsbronnen</a></div>
            <div class="desktop-only-3d"><a href="${withBase("/motorkap")}" data-link>3D Motorkap (Three.js + LLM-runs)</a></div>
            <div><a href="${withBase("/verloop")}" data-link>Historisch verloop (2023 - heden)</a></div>
            <div><a href="${withBase("/methode")}" data-link>Cox Competing-Risks &amp; Simulator</a></div>
            <div><a href="${withBase("/faq")}" data-link>FAQ &amp; Wetenschappelijke begrippenlijst</a></div>
            <div><a href="${withBase("/api")}" data-link>Publieke API &amp; Live Badge (CC BY 4.0)</a></div>
            <div><a href="${withBase("/team")}" data-link>Cursisten &amp; Team-bio's (SyntraPXL)</a></div>
          </div>
        </div>

        <div>
          <h4 class="footer-h4">Bronnen &amp; Peiling</h4>
          <div style="font-size:13.5px; line-height:1.8;">
            <div>AI 2027 (ai-2027.com)</div>
            <div>Jackson et al. (2026, arXiv:2609.03178)</div>
            <div>Vie McCoy (dec 2026) · p(zoo)</div>
            <div><a href="${withBase("/stem")}" data-link>Publiekspeiling via JA / NEE QR-stemming</a></div>
          </div>
        </div>
      </div>

      <div class="wrap footer-team">
        <div class="footer-team-label" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <span>Team · Cursisten <a href="${SYNTRAPXL_COURSE_URL}" target="_blank" rel="noopener noreferrer" style="color:#ffffff; text-decoration:underline;">Full stack &amp; AI automation developer</a> &amp; docent (klik naam voor bio, <strong>in</strong> voor LinkedIn)</span>
          <a href="${withBase("/team")}" data-link style="color:#ffffff; text-decoration:underline;">Alle bio's overzicht &rarr;</a>
        </div>
        <div class="team-list">${teamHtml}</div>
      </div>

      <div class="footer-disclaimer">
        <div class="wrap footer-disclaimer-inner">
          <span>p-doom.be · Geen orakel, maar een openbaar controleerbare risico-indicator rond een gekalibreerde baseline.</span>
          <span>SyntraPXL · Full stack &amp; AI automation developer · <a href="#" data-cookie-settings style="color:inherit; text-decoration:underline;">Cookie-instellingen</a></span>
        </div>
      </div>
    </footer>

    <div id="appToast" class="toast hidden" role="status" aria-live="polite"></div>
  `;

  const searchForm = document.getElementById("headerSearchForm");
  const searchInput = document.getElementById("headerSearchInput");
  const mobileSearchForm = document.getElementById("mobileSearchForm");
  const mobileSearchInput = document.getElementById("mobileSearchInput");
  const menuToggle = document.getElementById("mobileMenuToggle");
  const menuDrawer = document.getElementById("mobileNavDrawer");
  const menuBackdrop = document.getElementById("mobileNavBackdrop");

  let menuOpen = false;

  function setMenuOpen(nextOpen) {
    menuOpen = Boolean(nextOpen);
    menuToggle?.classList.toggle("is-open", menuOpen);
    menuToggle?.setAttribute("aria-expanded", String(menuOpen));
    menuToggle?.setAttribute("aria-label", menuOpen ? "Sluit navigatiemenu" : "Open navigatiemenu");
    menuDrawer?.classList.toggle("is-open", menuOpen);
    menuDrawer?.setAttribute("aria-hidden", String(!menuOpen));
    menuBackdrop?.classList.toggle("is-open", menuOpen);
    menuBackdrop?.setAttribute("aria-hidden", String(!menuOpen));
    document.body.classList.toggle("mobile-menu-open", menuOpen);
  }

  closeMobileMenuFn = () => setMenuOpen(false);

  menuToggle?.addEventListener("click", () => {
    setMenuOpen(!menuOpen);
  });

  menuBackdrop?.addEventListener("click", () => {
    setMenuOpen(false);
  });

  menuDrawer?.addEventListener("click", (e) => {
    if (e.target && e.target.closest("a[data-link]")) {
      setMenuOpen(false);
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menuOpen) {
      setMenuOpen(false);
      menuToggle?.focus();
    }
  });

  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    const desktopNavMq = window.matchMedia("(min-width: 961px)");
    const onDesktopNavChange = (e) => {
      if (e.matches && menuOpen) setMenuOpen(false);
    };
    if (desktopNavMq.addEventListener) desktopNavMq.addEventListener("change", onDesktopNavChange);

    const desktop3dMq = window.matchMedia("(min-width: 900px)");
    const onDesktop3dChange = () => syncShellChromeForRoute(currentShellRoute);
    if (desktop3dMq.addEventListener) desktop3dMq.addEventListener("change", onDesktop3dChange);
  }

  function submitSearch(rawValue) {
    const val = String(rawValue || "").trim();
    if (searchInput) searchInput.value = val;
    if (mobileSearchInput) mobileSearchInput.value = val;
    setMenuOpen(false);
    onHeaderSearch(val);
  }

  searchForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    submitSearch(searchInput.value);
  });
  searchInput?.addEventListener("search", () => {
    submitSearch(searchInput.value);
  });

  mobileSearchForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    submitSearch(mobileSearchInput.value);
  });

  return {
    mainEl: document.getElementById("pageMain"),
    setSearchValue(val) {
      const nextVal = val || "";
      if (searchInput) searchInput.value = nextVal;
      if (mobileSearchInput) mobileSearchInput.value = nextVal;
    }
  };
}
