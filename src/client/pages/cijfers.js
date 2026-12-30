import { THEMES, SOURCE_LABELS } from "../../shared/schema.js";
import { MODEL, computeBayes, t50CalendarYear } from "../../shared/risk-engine.js";
import { withBase } from "../base-path.js";
import { track } from "../analytics.js";
import { fetchDashboard, fetchEvents, castPublicVote, subscribeVoteStream } from "../api.js";
import { escapeHtml, showToast, isDesktop3dViewport } from "../components/layout.js";
import { renderCompassCard } from "../components/compass-svg.js";
import { buildSharePayload, renderShareBoxHtml, bindShareBoxEvents } from "../components/share-studio.js";

const FEATURED_VIDEOS = {
  ujkD4SxPKOI: {
    channel: "Kurzgesagt - In a Nutshell",
    title: "AI Just Crossed the Terrifying Line - Now What?",
    desc: "autonome agents, reward hacking en veiligheidsgrenzen"
  },
  fa8k8IQ1_X0: {
    channel: "Kurzgesagt - In a Nutshell",
    title: "A.I. - Humanity's Final Invention?",
    desc: "superintelligentie, intelligence explosion en het controleprobleem"
  },
  v2chPhLdPZY: {
    channel: "Orange Scarf",
    title: "A Realistic AI Disaster, and How We Could Stop It",
    desc: "realistisch AI-rampscenario en hoe we het kunnen voorkomen"
  }
};

function fmtPct(v) {
  return `${(Number(v || 0) * 100).toFixed(1)}%`;
}

function fmtSigned(v) {
  const num = Number(v || 0);
  return `${num >= 0 ? "+" : ""}${num.toFixed(1)}`;
}

function fmtRemainingMs(ms) {
  const totalSec = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function fmtDateShort(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString("nl-BE", { day: "2-digit", month: "short", year: "numeric" });
}

function normalizeVoterRecord(status) {
  if (!status || !status.hasVoted || !status.record) return null;
  const r = status.record;
  return {
    vote: r.vote,
    survivalScenario: r.survivalScenario || r.survival_scenario || null,
    topThemeId: r.topThemeId || r.top_theme_id || null
  };
}

export async function renderCijfersPage(mainEl, { navigate, appState, query }) {
  let destroyed = false;
  let activeMode = appState.activeMode || "news";
  let activeGroup = appState.activeGroup || "algemeen";
  let activeVideoId = "ujkD4SxPKOI";
  let dashboard = null;
  let eventsResult = { mode: "hybrid-sqlite", total: 0, items: [] };
  const openThemes = new Set(["takeover", "misalignment"]);

  const initialQ = (query && query.get("q")) || appState.searchQuery || "";
  const filters = {
    q: initialQ,
    theme: "all",
    driver: "all",
    period: "all",
    tier: "all"
  };

  mainEl.innerHTML = `
    <div id="homeHeroMount">
      <div class="white-card" style="margin-top:18px; text-align:center; padding:48px;">
        <span class="mono" style="color:var(--color-basic-5);">Live AI-risico-index laden...</span>
      </div>
    </div>

    <div class="section-block" id="homeScenariosMount"></div>

    <div class="section-block desktop-only-3d" id="homeMotorkapSection">
      <div class="section-head" style="margin-bottom:14px;">
        <div>
          <div class="section-eyebrow">Three.js WebGL · Live Model- &amp; Event-terrein</div>
          <h2 class="section-h2">Piep onder de motorkap (3D)</h2>
        </div>
        <button id="homeOpenMotorkapBtn" class="btn-pill" type="button">Open 3D Motorkap</button>
      </div>
      <div id="motorkapTeaserMount"></div>
    </div>

    <div class="section-block">
      <div class="section-eyebrow">Achtergrond &amp; Duiding</div>
      <h2 class="section-h2">Uitlegvideo's &amp; AI-2027</h2>
      <div class="media-grid">
        <div class="white-card video-card">
          <div class="video-card-head">
            <strong id="videoChannelLabel" style="font-size:15px;">${escapeHtml(FEATURED_VIDEOS.ujkD4SxPKOI.channel)}</strong>
            <div class="video-chip-row">
              <button class="chip-btn active" data-video="ujkD4SxPKOI" type="button">1. Terrifying Line (2026)</button>
              <button class="chip-btn" data-video="fa8k8IQ1_X0" type="button">2. Final Invention</button>
              <button class="chip-btn" data-video="v2chPhLdPZY" type="button">3. Realistic AI Disaster</button>
            </div>
          </div>
          <div class="video-frame-wrap">
            <iframe
              id="kurzgesagtFrame"
              src="https://www.youtube-nocookie.com/embed/ujkD4SxPKOI"
              title="Kurzgesagt video over AI en existentieel risico"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              referrerpolicy="strict-origin-when-cross-origin"
              allowfullscreen>
            </iframe>
          </div>
          <div class="video-card-foot">
            <span id="videoCaption" style="font-size:13px; color:var(--color-basic-5);">
              <strong>${escapeHtml(FEATURED_VIDEOS.ujkD4SxPKOI.title)}</strong> (${escapeHtml(FEATURED_VIDEOS.ujkD4SxPKOI.desc)})
            </span>
            <a id="videoFallbackLink" class="btn-pill-outline" href="https://www.youtube.com/watch?v=ujkD4SxPKOI" target="_blank" rel="noopener noreferrer">
              Open op YouTube &#8599;
            </a>
          </div>
        </div>

        <div class="ai2027-card">
          <div>
            <span class="credit-pill">Extern referentiekader · ai-2027.com</span>
            <h3 class="display ai2027-title">
              Het AI-2027 Keerpunt: Race of Slowdown?
            </h3>
            <p style="font-size:14px; color:var(--color-tertiary); margin:0 0 14px; line-height:1.55;">
              Het scenario van het <em>AI Futures Project</em> (Daniel Kokotajlo, Eli Lifland, Thomas Larsen, Romeo Dean &amp; Scott Alexander) schetst hoe geautomatiseerd AI-onderzoek al rond 2027 een beslissende splitsing kan forceren. Daarom rekent p-doom.be op een scherpe 10-jaarshorizon (2026 - 2036).
            </p>
            <div class="ai2027-split">
              <div class="ai2027-branch">
                <strong style="color:#6EE7B7;">Slowdown Ending</strong>
                <div style="color:var(--color-tertiary); margin-top:4px; font-size:12.5px;">
                  Tijdige noodrem en internationale audits wanneer misalignment opduikt: menselijke regie blijft behouden.
                </div>
              </div>
              <div class="ai2027-branch">
                <strong style="color:#FECACA;">Race Ending</strong>
                <div style="color:var(--color-tertiary); margin-top:4px; font-size:12.5px;">
                  Geopolitieke race schrapt veiligheidspauzes, wat leidt tot een snelle intelligentie-explosie en controleverlies.
                </div>
              </div>
            </div>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <a class="btn-white-ghost" href="https://ai-2027.com" target="_blank" rel="noopener noreferrer">
              Lees ai-2027.com &#8599;
            </a>
            <button id="homeSimRaceBtn" class="btn-white-ghost" type="button">
              Simuleer AI-2027 Race
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="section-block" id="dossierSection">
      <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap;">
        <div>
          <div class="section-eyebrow">Hybride AI-Zoekmachine (FTS5 + Vector Embeddings) · 72u Clustering · 3x LLM-mediaan</div>
          <h2 class="section-h2">Gebeurtenissen per thema</h2>
        </div>
        <span class="mono" style="font-size:12.5px; color:var(--color-intro-label);">9 thema's · brongewichten 0.2 - 1.0</span>
      </div>

      <div class="filter-bar">
        <input id="homeSearchInput" class="pill-input" type="search" value="${escapeHtml(filters.q)}" placeholder="Zoek met trefwoorden of concepten (bv. gouden kooi, scheming, EU audit)..." />
        <select id="homeThemeFilter" class="pill-select">
          <option value="all">Alle 9 thema's</option>
          ${THEMES.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join("")}
        </select>
        <select id="homeDriverFilter" class="pill-select">
          <option value="all">Alle drivers</option>
          <option value="doom">Crash-druk (Doom)</option>
          <option value="zoo">Kooi-druk (Zoo)</option>
          <option value="mier">Mierenhoop (Mier)</option>
          <option value="gov">Governance-rem (Gov)</option>
        </select>
        <select id="homePeriodFilter" class="pill-select">
          <option value="all">Hele periode</option>
          <option value="7d">Laatste 7 dagen</option>
          <option value="30d">Laatste 30 dagen</option>
          <option value="90d">Laatste 90 dagen</option>
        </select>
        <select id="homeTierFilter" class="pill-select">
          <option value="all">Alle broncategorieen</option>
          ${Object.entries(SOURCE_LABELS).map(([k, label]) => `<option value="${escapeHtml(k)}">${escapeHtml(label)}</option>`).join("")}
        </select>
      </div>

      <div id="homeSearchMeta" class="search-meta-bar"></div>
      <div id="homeThemeList" class="theme-list"></div>
    </div>
  `;

  let teaserHandle = null;
  let unsubscribeStream = null;
  let editCountdownTimer = null;
  let lastVoteFeedback = "";

  const dotColorMap = { green: "#009B48", orange: "#FBBA00", red: "#FF3521" };

  function renderDashboardViews(triggerStickerPop = false) {
    if (destroyed || !dashboard) return;
    const { group, drivers, cox, bayes, voterStatus } = dashboard;
    const votes = dashboard.votes || group.votes || { ja: 0, nee: 0, m_regie: 0, m_zoo: 0, m_mier: 0 };
    const n0 = group.prior_n0_override || bayes.n0 || MODEL.priorN0;

    // Ensure 90% Beta-BI is always present even for pure News model
    const newsIntervals =
      cox.intervals ||
      computeBayes(cox, { ja: 0, nee: 0, m_regie: 0, m_zoo: 0, m_mier: 0 }, n0).intervals;
    const active = activeMode === "bayes" ? bayes : { ...cox, intervals: newsIntervals };

    const totalVotes = (votes.ja || 0) + (votes.nee || 0);
    const jaPct = totalVotes > 0 ? ((votes.ja || 0) / totalVotes) * 100 : 0;
    const neePct = totalVotes > 0 ? ((votes.nee || 0) / totalVotes) * 100 : 0;
    const voteRec = normalizeVoterRecord(voterStatus);
    const hasVoted = Boolean(voteRec);

    const driverMeta = [
      { label: "Governance-rem", val: drivers.gov, color: "#6EE7B7" },
      { label: "Kooi-druk", val: drivers.zoo, color: "#FDE68A" },
      { label: "Mierenhoop", val: drivers.mier, color: "#E9EBEE" },
      { label: "Crash-druk", val: drivers.doom, color: "#FECACA" }
    ];

    const sharePayload = buildSharePayload({ group, cox, bayes, votes, voteRecord: voteRec });
    const diffPt = jaPct - cox.probs.doom * 100;

    const editNote = hasVoted
      ? voterStatus.canEdit
        ? `Wijzigen kan nog <span id="homeEditCountdown" class="mono">${fmtRemainingMs(voterStatus.remainingEditMs)}</span>.`
        : "Stem is vergrendeld voor 24 uur (anti-spam actief)."
      : "";

    const heroMount = document.getElementById("homeHeroMount");
    heroMount.innerHTML = `
      <div class="syntra-hero">
        <div class="hero-main">
          <div class="hero-badges">
            <span class="credit-pill">Initiatief van cursisten Full stack &amp; AI automation developer · SyntraPXL</span>
            <span class="gov-pill ${escapeHtml(active.govLevel.code)}">
              <span class="dot" style="background:${dotColorMap[active.govLevel.code] || "#FBBA00"};"></span>
              <span>${escapeHtml(active.govLevel.label)}</span>
            </span>
          </div>

          <div>
            <h1 class="hero-headline">Hoelang behoudt de mens de regie over AI?</h1>
            <div class="clock-row">
              <div class="clock-big">${active.t50.toFixed(1)} JAAR</div>
              <div class="clock-sub">
                T50 = mediaan kantelpunt (50% kans op regieverlies voor <strong style="color:#FFFFFF;" class="mono">ca. ${t50CalendarYear(active.t50)}</strong>)<br />
                90%-tijdvenster: <span class="mono">${active.t05.toFixed(1)}j - ${Math.round(active.t95)}j</span> &middot;
                <span class="mono">5j p(doom): ${fmtPct(active.p5Doom)} · 5j p(zoo): ${fmtPct(active.p5Zoo)}</span>
              </div>
            </div>
          </div>

          <div>
            <div class="hero-mode-bar" role="group" aria-label="Databron">
              <button type="button" class="hero-mode-btn ${activeMode === "news" ? "active" : ""}" data-hero-mode="news">Nieuwsmodel</button>
              <button type="button" class="hero-mode-btn ${activeMode === "bayes" ? "active" : ""}" data-hero-mode="bayes">+ Stem van het Volk (<span class="mono">${totalVotes}</span>)</button>
            </div>
          </div>

          ${renderCompassCard({ newsDoomProb: cox.probs.doom, userJaPct: jaPct, hasVoted, n0, totalVotes })}

          <div class="driver-strip">
            ${driverMeta.map((d) => `
              <div class="driver-mini">
                <span class="driver-mini-label">${d.label}</span>
                <span class="driver-mini-val mono" style="color:${d.color};">${fmtSigned(d.val)}</span>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="hero-stack">
          <div class="cta-card-red">
            <div>
              <div class="volk-kicker">
                De Stem van het Volk · Live Peiling (n = <span class="mono">${totalVotes}</span> · N0 = <span class="mono">${n0}</span>)
              </div>
              <h2 class="volk-title">Wordt AI het einde van de mensheid?</h2>
              <div class="volk-score-row">
                <div>
                  <div class="volk-big-pct">${jaPct.toFixed(1)}% JA</div>
                  <div class="mono" style="font-size:12px; opacity:0.92;">${votes.ja || 0} stemmen</div>
                </div>
                <div style="text-align:right;">
                  <div class="volk-big-pct" style="opacity:0.92;">${neePct.toFixed(1)}% NEE</div>
                  <div class="mono" style="font-size:12px; opacity:0.92;">${votes.nee || 0} stemmen</div>
                </div>
              </div>
              <div class="volk-bar" aria-label="Publieksverdeling JA versus NEE">
                <div class="volk-bar-ja" style="width:${jaPct.toFixed(1)}%;"></div>
                <div class="volk-bar-nee" style="width:${neePct.toFixed(1)}%;"></div>
              </div>
            </div>

            <div style="display:flex; flex-direction:column; gap:10px;">
              <input id="homeHoneypot" class="sr-honeypot" type="text" name="website_url" tabindex="-1" autocomplete="off" aria-hidden="true" />
              <div class="volk-btn-row">
                <button type="button" class="btn-volk-ja ${voteRec && voteRec.vote === "ja" ? "selected" : ""}" data-home-yn="ja">JA, EINDE MENSHEID</button>
                <button type="button" class="btn-volk-nee ${voteRec && voteRec.vote === "nee" ? "selected" : ""}" data-home-yn="nee">NEE, WE OVERLEVEN</button>
              </div>

              ${!hasVoted ? `
                <div class="vote-teaser">
                  <span class="vote-teaser-badge">I VOTED</span>
                  <span>Stem met 1 klik en ontgrendel je "I VOTED" social badge &amp; deelkaart.</span>
                </div>
              ` : `
                <div class="feedback-pill">
                  <strong>${escapeHtml(lastVoteFeedback || `Jouw stem (${voteRec.vote.toUpperCase()}) telt mee!`)}</strong>
                  Publieke p(doom): <span class="mono">${fmtPct(bayes.probs.doom)}</span> · T50: <span class="mono">${bayes.t50.toFixed(1)}j</span>.
                  <span style="opacity:0.9;">${editNote}</span>
                </div>
                ${voteRec.vote === "nee" ? `
                  <div class="nuance-box">
                    <div style="font-weight:700;">Optioneel na NEE: hoe zie je die overleving? (overslaan mag)</div>
                    <div class="nuance-chips">
                      <button type="button" class="nuance-pill ${voteRec.survivalScenario === "regie" ? "active" : ""}" data-home-nuance="regie">1. Menselijke Regie</button>
                      <button type="button" class="nuance-pill ${voteRec.survivalScenario === "zoo" ? "active" : ""}" data-home-nuance="zoo">2. Gouden Kooi p(zoo)</button>
                      <button type="button" class="nuance-pill ${voteRec.survivalScenario === "mier" ? "active" : ""}" data-home-nuance="mier">3. De Mierenhoop</button>
                    </div>
                    <div class="theme-select-inline">
                      <label for="homeTopThemeSelect" style="font-weight:700;">Grootste AI-thema (optioneel):</label>
                      <select id="homeTopThemeSelect">
                        <option value="">Geen voorkeur</option>
                        ${THEMES.map((t) => `<option value="${escapeHtml(t.id)}" ${voteRec.topThemeId === t.id ? "selected" : ""}>${escapeHtml(t.name)}</option>`).join("")}
                      </select>
                    </div>
                  </div>
                ` : ""}
                <div id="homeShareBoxMount">${renderShareBoxHtml(sharePayload, { variant: "dark" })}</div>
              `}
            </div>
          </div>

          <div class="cta-card-crimson">
            <div>
              <div class="volk-kicker">Volk vs. Nieuwsmodel</div>
              <div style="font-size:15px; line-height:1.45; margin-top:4px;">
                Het publiek schat <strong class="mono">${jaPct.toFixed(1)}% JA</strong>, terwijl ons nieuwsmodel vandaag op
                <strong class="mono">${fmtPct(cox.probs.doom)} p(doom)</strong> staat
                <span class="mono" style="opacity:0.9;">(${diffPt >= 0 ? "+" : ""}${diffPt.toFixed(1)} pt)</span>.
              </div>
            </div>
            <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
              <button id="homeQuickSwitchBtn" class="btn-white-ghost" type="button">
                ${activeMode === "bayes" ? "-> Toon puur Nieuwsmodel" : "-> Schakel '+ Stem van het Volk'"}
              </button>
              <a class="btn-white-ghost" href="${withBase("/stem")}" data-link>QR-stemming</a>
              <a class="btn-white-ghost" href="${withBase("/stem/algemeen/live")}" data-link>Klasbord</a>
            </div>
          </div>
        </div>
      </div>
    `;

    // Scenarios section
    const kSum = (active.probs.regie + active.probs.zoo + active.probs.mier + active.probs.doom) * 100;
    const cardsMeta = [
      { key: "regie", color: "var(--color-green)", title: "1. Menselijke Regie", sub: "Geen ASI binnen 10j of gecontroleerde Slowdown onder menselijk toezicht" },
      { key: "zoo", color: "var(--color-amber)", title: "2. p(zoo) - Gouden Kooi", sub: "Verzorgde machteloosheid zonder zeggenschap (Vie McCoy, dec 2026)" },
      { key: "mier", color: "var(--color-slate)", title: "3. De Mierenhoop", sub: "Totale onverschilligheid; mens in de marges" },
      { key: "doom", color: "var(--color-accent-1)", title: "4. p(doom) - Uitsterving", sub: "Onomkeerbare crash (AI-2027 Race Ending)" }
    ];

    document.getElementById("homeScenariosMount").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap;">
        <div>
          <div class="section-eyebrow">Cox Competing-Risks + Beta-Binomial (H = 10 jaar · Exact 90% Beta-BI)</div>
          <h2 class="section-h2">Vier toekomstscenario's in één oogopslag</h2>
        </div>
        <div class="mono" style="font-size:13px; color:var(--color-basic-5);">
          Kolmogorov-som: <strong style="color:var(--color-basic-2);">${kSum.toFixed(2)}%</strong> ·
          Modus: <strong>${activeMode === "bayes" ? "Nieuws + Volk (Bayes)" : "Nieuwsmodel"}</strong>
        </div>
      </div>

      <div class="prop-bar" aria-label="100% Proportiebalk">
        <div class="prop-seg" style="background:var(--color-green); width:${(active.probs.regie * 100).toFixed(2)}%;"></div>
        <div class="prop-seg" style="background:var(--color-amber); width:${(active.probs.zoo * 100).toFixed(2)}%;"></div>
        <div class="prop-seg" style="background:var(--color-slate); width:${(active.probs.mier * 100).toFixed(2)}%;"></div>
        <div class="prop-seg" style="background:var(--color-accent-1); width:${(active.probs.doom * 100).toFixed(2)}%;"></div>
      </div>

      <div class="scenario-grid">
        ${cardsMeta.map((c) => {
          const iv = active.intervals[c.key];
          const deltaVsNews = (active.probs[c.key] - cox.probs[c.key]) * 100;
          const badgeText = activeMode === "bayes"
            ? `${deltaVsNews >= 0 ? "+" : ""}${deltaVsNews.toFixed(1)} pt`
            : "Nieuws";
          return `
            <div class="sc-card">
              <div class="sc-head">
                <span class="sc-badge"><span class="dot" style="background:${c.color};"></span>${c.title}</span>
                <span class="mono" style="font-size:12px; font-weight:700; color:var(--color-basic-5);">${badgeText}</span>
              </div>
              <div class="sc-pct">${fmtPct(active.probs[c.key])}</div>
              <div class="sc-bi mono">90% Beta-BI: ${Math.round(iv[0] * 100)}% - ${Math.round(iv[1] * 100)}%</div>
              <div class="sc-desc">${c.sub}</div>
            </div>
          `;
        }).join("")}
      </div>
    `;

    // Bind hero interactions
    heroMount.querySelectorAll("[data-hero-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeMode = btn.getAttribute("data-hero-mode");
        appState.activeMode = activeMode;
        if (teaserHandle && typeof teaserHandle.update === "function") {
          teaserHandle.update({ mode: activeMode, group: activeGroup });
        }
        renderDashboardViews(false);
      });
    });

    document.getElementById("homeQuickSwitchBtn")?.addEventListener("click", () => {
      activeMode = activeMode === "bayes" ? "news" : "bayes";
      appState.activeMode = activeMode;
      if (teaserHandle && typeof teaserHandle.update === "function") {
        teaserHandle.update({ mode: activeMode, group: activeGroup });
      }
      renderDashboardViews(false);
    });

    heroMount.querySelectorAll("[data-home-yn]").forEach((btn) => {
      btn.addEventListener("click", () => submitVote(btn.getAttribute("data-home-yn"), undefined, undefined));
    });

    heroMount.querySelectorAll("[data-home-nuance]").forEach((btn) => {
      btn.addEventListener("click", () => submitVote("nee", btn.getAttribute("data-home-nuance"), undefined));
    });

    document.getElementById("homeTopThemeSelect")?.addEventListener("change", (e) => {
      if (voteRec) {
        submitVote(voteRec.vote, voteRec.survivalScenario, e.target.value || null);
      }
    });

    const shareMount = document.getElementById("homeShareBoxMount");
    if (shareMount) {
      if (!triggerStickerPop) {
        shareMount.querySelector(".voted-sticker")?.classList.remove("pop");
      }
      bindShareBoxEvents(shareMount, sharePayload);
    }

    if (teaserHandle && typeof teaserHandle.update === "function") {
      teaserHandle.update({ mode: activeMode, group: activeGroup, dashboard });
    }
  }

  async function submitVote(choice, nuanceOverride, themeOverride) {
    if (!dashboard) return;
    const prevRec = normalizeVoterRecord(dashboard.voterStatus);
    const survivalScenario =
      choice === "ja"
        ? null
        : nuanceOverride !== undefined
          ? nuanceOverride
          : prevRec ? prevRec.survivalScenario : null;
    const topThemeId =
      themeOverride !== undefined
        ? themeOverride
        : prevRec ? prevRec.topThemeId : null;
    const honeypot = document.getElementById("homeHoneypot")?.value || "";

    try {
      const res = await castPublicVote({
        groupSlug: activeGroup,
        vote: choice,
        survivalScenario,
        topThemeId,
        honeypot
      });
      activeMode = "bayes";
      appState.activeMode = "bayes";
      track("vote_cast", {
        vote: choice,
        vote_group: activeGroup,
        survival_scenario: survivalScenario || "",
        top_theme: topThemeId || "",
        edited: Boolean(res.edited)
      });
      lastVoteFeedback = res.edited
        ? "Stem aangepast binnen het 10-minuten wijzigingsvenster!"
        : `Jouw stem (${choice.toUpperCase()}) telt mee!`;
      dashboard = await fetchDashboard(activeGroup);
      if (teaserHandle && typeof teaserHandle.update === "function") {
        teaserHandle.update({ mode: activeMode, group: activeGroup });
      }
      renderDashboardViews(true);
      showToast(res.edited ? "Stem bijgewerkt!" : "Stem geregistreerd! Je 'I VOTED' kaart staat klaar.");
    } catch (err) {
      showToast(err.message || "Stem kon niet worden verwerkt.");
    }
  }

  function renderThemesList() {
    if (destroyed) return;
    const metaEl = document.getElementById("homeSearchMeta");
    const listEl = document.getElementById("homeThemeList");
    if (!metaEl || !listEl) return;

    const items = Array.isArray(eventsResult.items) ? eventsResult.items : [];
    const modeLabel = eventsResult.mode === "meilisearch" ? "Meilisearch" : "Hybride SQLite (FTS5 + Embeddings)";
    metaEl.innerHTML = `
      <span>Zoekmachine: <strong class="mono">${escapeHtml(modeLabel)}</strong></span>
      <span class="mono">${items.length} gebeurtenis${items.length === 1 ? "" : "sen"} gevonden</span>
    `;

    const visibleThemes = filters.theme === "all"
      ? THEMES
      : THEMES.filter((t) => t.id === filters.theme);

    const hasSearchOrFilter =
      filters.q.trim().length > 0 ||
      filters.driver !== "all" ||
      filters.period !== "all" ||
      filters.tier !== "all" ||
      filters.theme !== "all";

    listEl.innerHTML = visibleThemes.map((theme) => {
      const themeItems = items.filter((ev) => (ev.theme_slug || ev.theme) === theme.id);
      const isOpen = openThemes.has(theme.id) || (hasSearchOrFilter && themeItems.length > 0);

      const agg = themeItems.reduce(
        (acc, ev) => {
          acc.doom += Number(ev.doom_score || 0);
          acc.zoo += Number(ev.zoo_score || 0);
          acc.mier += Number(ev.mier_score || 0);
          acc.gov += Number(ev.gov_score || 0);
          return acc;
        },
        { gov: 0, zoo: 0, mier: 0, doom: 0 }
      );

      const sumTags = [
        agg.doom !== 0 ? `<span class="tag doom">Doom ${agg.doom > 0 ? "+" : ""}${agg.doom}</span>` : "",
        agg.zoo !== 0 ? `<span class="tag zoo">Zoo ${agg.zoo > 0 ? "+" : ""}${agg.zoo}</span>` : "",
        agg.mier !== 0 ? `<span class="tag mier">Mier ${agg.mier > 0 ? "+" : ""}${agg.mier}</span>` : "",
        agg.gov !== 0 ? `<span class="tag gov">Gov ${agg.gov > 0 ? "+" : ""}${agg.gov}</span>` : ""
      ].filter(Boolean).join("") || `<span class="tag muted">Neutraal</span>`;

      const bodyHtml = isOpen
        ? `<div class="theme-body">
            ${themeItems.length === 0
              ? `<div style="font-size:13.5px; color:var(--color-intro-label);">Geen gebeurtenissen binnen deze selectie voor ${escapeHtml(theme.name)}.</div>`
              : themeItems.map((ev) => {
                  const tierLabel = SOURCE_LABELS[ev.source_tier] || ev.source_tier || "Bron";
                  const confPct = `${Math.round(Number(ev.confidence || 0) * 100)}%`;
                  const showMatch = filters.q.trim().length > 0 && ev.match_type && ev.match_type !== "filter";
                  const matchClass = `match-${ev.match_type}`;
                  return `
                    <div class="event-item">
                      <div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                          <a class="event-title" href="${withBase("/gebeurtenis/" + encodeURIComponent(ev.slug))}" data-link>${escapeHtml(ev.title_nl || ev.title)}</a>
                          ${ev.status === "manual_override" ? `<span class="tag override">Handmatig gecorrigeerd</span>` : ""}
                          ${showMatch ? `<span class="tag ${escapeHtml(matchClass)}">${escapeHtml(ev.match_type)} · ${Math.round(Number(ev.relevance_pct || 0))}%</span>` : ""}
                        </div>
                        <div class="event-meta mono">
                          ${escapeHtml(fmtDateShort(ev.occurred_at))} · ${escapeHtml(tierLabel)} (w=${Number(ev.max_source_weight || 0.5).toFixed(2)}) ·
                          ${ev.articles_count || 1} artikel${(ev.articles_count || 1) === 1 ? "" : "en"} · Zekerheid: ${confPct}
                        </div>
                        <div class="event-rationale">${escapeHtml(ev.rationale_nl || ev.summary_nl || "")}</div>
                      </div>
                      <div class="tag-row">
                        ${ev.doom_score ? `<span class="tag doom">Doom ${ev.doom_score > 0 ? "+" : ""}${ev.doom_score}</span>` : ""}
                        ${ev.zoo_score ? `<span class="tag zoo">Zoo ${ev.zoo_score > 0 ? "+" : ""}${ev.zoo_score}</span>` : ""}
                        ${ev.mier_score ? `<span class="tag mier">Mier ${ev.mier_score > 0 ? "+" : ""}${ev.mier_score}</span>` : ""}
                        ${ev.gov_score ? `<span class="tag gov">Gov ${ev.gov_score > 0 ? "+" : ""}${ev.gov_score}</span>` : ""}
                      </div>
                    </div>
                  `;
                }).join("")
            }
          </div>`
        : "";

      return `
        <div class="theme-card">
          <button type="button" class="theme-trigger" data-toggle-theme="${escapeHtml(theme.id)}">
            <div>
              <span class="theme-title">${escapeHtml(theme.name)}</span>
              <span class="theme-count mono">${themeItems.length} gebeurtenis${themeItems.length === 1 ? "" : "sen"}</span>
            </div>
            <div class="tag-row">
              ${sumTags}
              <span class="mono" style="font-size:12px; color:var(--color-basic-5); margin-left:4px;">${isOpen ? "&#9650;" : "&#9660;"}</span>
            </div>
          </button>
          ${bodyHtml}
        </div>
      `;
    }).join("");

    listEl.querySelectorAll("[data-toggle-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-toggle-theme");
        if (openThemes.has(id)) openThemes.delete(id);
        else openThemes.add(id);
        renderThemesList();
      });
    });
  }

  let searchDebounce = null;
  async function loadEvents() {
    try {
      eventsResult = await fetchEvents({
        q: filters.q,
        theme: filters.theme,
        driver: filters.driver,
        period: filters.period,
        tier: filters.tier,
        limit: 120
      });
      renderThemesList();
    } catch (err) {
      showToast(err.message || "Kon gebeurtenissen niet laden.");
    }
  }

  // Bind static sections
  document.getElementById("homeOpenMotorkapBtn")?.addEventListener("click", () => {
    navigate(`/motorkap?mode=${encodeURIComponent(activeMode)}&groep=${encodeURIComponent(activeGroup)}`);
  });

  document.getElementById("homeSimRaceBtn")?.addEventListener("click", () => {
    appState.methodePreset = "crisis";
    navigate("/methode");
  });

  mainEl.querySelectorAll("[data-video]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-video");
      const meta = FEATURED_VIDEOS[id];
      if (!meta || id === activeVideoId) return;
      activeVideoId = id;
      mainEl.querySelectorAll("[data-video]").forEach((b) => b.classList.toggle("active", b === btn));
      const frame = document.getElementById("kurzgesagtFrame");
      const channelEl = document.getElementById("videoChannelLabel");
      const cap = document.getElementById("videoCaption");
      const link = document.getElementById("videoFallbackLink");
      if (channelEl) channelEl.textContent = meta.channel;
      if (frame) {
        frame.src = `https://www.youtube-nocookie.com/embed/${id}`;
        frame.title = `${meta.channel}: ${meta.title}`;
      }
      if (cap) cap.innerHTML = `<strong>${escapeHtml(meta.title)}</strong> (${escapeHtml(meta.desc)})`;
      if (link) link.href = `https://www.youtube.com/watch?v=${id}`;
    });
  });

  const searchInput = document.getElementById("homeSearchInput");
  searchInput?.addEventListener("input", () => {
    filters.q = searchInput.value;
    appState.searchQuery = filters.q;
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(loadEvents, 180);
  });

  document.getElementById("homeThemeFilter")?.addEventListener("change", (e) => {
    filters.theme = e.target.value;
    loadEvents();
  });
  document.getElementById("homeDriverFilter")?.addEventListener("change", (e) => {
    filters.driver = e.target.value;
    loadEvents();
  });
  document.getElementById("homePeriodFilter")?.addEventListener("change", (e) => {
    filters.period = e.target.value;
    loadEvents();
  });
  document.getElementById("homeTierFilter")?.addEventListener("change", (e) => {
    filters.tier = e.target.value;
    loadEvents();
  });

  const onHeaderSearch = (ev) => {
    const val = (ev.detail && ev.detail.query) || "";
    filters.q = val;
    if (searchInput) searchInput.value = val;
    loadEvents();
    document.getElementById("dossierSection")?.scrollIntoView({ behavior: "smooth" });
  };
  window.addEventListener("pdoom:header-search", onHeaderSearch);

  // Lazy-mount 3D Motorkap Teaser ONLY on desktop viewports (>= 900px) so mobile never loads Three.js
  const teaserMount = document.getElementById("motorkapTeaserMount");
  let teaserMounting = false;
  const desktop3dMq = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(min-width: 900px)")
    : null;

  async function syncTeaserForViewport() {
    if (destroyed || !teaserMount) return;
    if (!isDesktop3dViewport()) {
      if (teaserHandle && typeof teaserHandle.destroy === "function") {
        teaserHandle.destroy();
        teaserHandle = null;
      }
      teaserMount.innerHTML = "";
      return;
    }
    if (teaserHandle || teaserMounting) return;
    teaserMounting = true;
    try {
      const { mountMotorkapTeaser } = await import("../three/motorkap-teaser.js");
      if (destroyed || !isDesktop3dViewport()) return;
      teaserHandle = mountMotorkapTeaser(teaserMount, {
        onOpenFull: ({ focusSlug = "", hillSlug = "" } = {}) => {
          const qs = new URLSearchParams({ mode: activeMode, groep: activeGroup });
          if (focusSlug) qs.set("focus", focusSlug);
          if (hillSlug) qs.set("hill", hillSlug);
          navigate(`/motorkap?${qs.toString()}`);
        },
        mode: activeMode,
        group: activeGroup,
        dashboard
      });
    } catch {
      if (!destroyed && isDesktop3dViewport()) {
        teaserMount.innerHTML = `<div class="gray-card">3D Motorkap preview kon niet geladen worden. <a href="${withBase("/motorkap")}" data-link>Open 3D pagina</a>.</div>`;
      }
    } finally {
      teaserMounting = false;
    }
  }

  syncTeaserForViewport();
  if (desktop3dMq && desktop3dMq.addEventListener) {
    desktop3dMq.addEventListener("change", syncTeaserForViewport);
  }

  // Initial fetch
  try {
    const [dashData, evData] = await Promise.all([
      fetchDashboard(activeGroup),
      fetchEvents({ q: filters.q, limit: 120 })
    ]);
    if (!destroyed) {
      dashboard = dashData;
      eventsResult = evData;
      renderDashboardViews(false);
      renderThemesList();
    }
  } catch (err) {
    if (!destroyed) {
      document.getElementById("homeHeroMount").innerHTML = `
        <div class="white-card" style="margin-top:18px;">
          <strong>Kon live dashboard niet laden:</strong> ${escapeHtml(err.message)}
        </div>
      `;
    }
  }

  // Subscribe to SSE vote updates
  unsubscribeStream = subscribeVoteStream(activeGroup, async () => {
    try {
      const fresh = await fetchDashboard(activeGroup);
      if (!destroyed) {
        dashboard = fresh;
        renderDashboardViews(false);
        if (teaserHandle && typeof teaserHandle.update === "function") {
          teaserHandle.update({ mode: activeMode, group: activeGroup });
        }
      }
    } catch {
      // Ignore transient stream refresh error
    }
  });

  // 1-second timer for 10-min edit countdown without re-rendering full DOM
  editCountdownTimer = setInterval(() => {
    if (!dashboard || !dashboard.voterStatus || !dashboard.voterStatus.canEdit) return;
    dashboard.voterStatus.remainingEditMs = Math.max(0, (dashboard.voterStatus.remainingEditMs || 0) - 1000);
    const el = document.getElementById("homeEditCountdown");
    if (el) {
      el.textContent = fmtRemainingMs(dashboard.voterStatus.remainingEditMs);
    }
    if (dashboard.voterStatus.remainingEditMs <= 0) {
      dashboard.voterStatus.canEdit = false;
      renderDashboardViews(false);
    }
  }, 1000);

  return {
    destroy() {
      destroyed = true;
      clearTimeout(searchDebounce);
      clearInterval(editCountdownTimer);
      window.removeEventListener("pdoom:header-search", onHeaderSearch);
      if (desktop3dMq && desktop3dMq.removeEventListener) {
        desktop3dMq.removeEventListener("change", syncTeaserForViewport);
      }
      if (typeof unsubscribeStream === "function") unsubscribeStream();
      if (teaserHandle && typeof teaserHandle.destroy === "function") {
        teaserHandle.destroy();
      }
    }
  };
}
