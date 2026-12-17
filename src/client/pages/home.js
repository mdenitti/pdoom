import { withBase } from "../base-path.js";
import { track } from "../analytics.js";
import { SYNTRAPXL_COURSE_URL } from "../data/team.js";
import { fetchDashboard, castPublicVote, subscribeVoteStream } from "../api.js";
import { escapeHtml, showToast } from "../components/layout.js";
import { buildSharePayload, renderShareBoxHtml, bindShareBoxEvents } from "../components/share-studio.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_YEAR = 365.2425 * MS_PER_DAY;

const DUTCH_MONTHS_UPPER = [
  "JANUARI",
  "FEBRUARI",
  "MAART",
  "APRIL",
  "MEI",
  "JUNI",
  "JULI",
  "AUGUSTUS",
  "SEPTEMBER",
  "OKTOBER",
  "NOVEMBER",
  "DECEMBER"
];

const DUTCH_CLOCK_WORDS = {
  1: "één",
  2: "twee",
  3: "drie",
  4: "vier",
  5: "vijf",
  6: "zes",
  7: "zeven",
  8: "acht",
  9: "negen",
  10: "tien",
  11: "elf",
  12: "twaalf"
};

function fmtRemainingMs(ms) {
  const totalSec = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function fmtTodayDutch(date = new Date()) {
  return date.toLocaleDateString("nl-BE", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function computeTargetTimestamp(t50Years, now = new Date()) {
  const safeYears = Math.max(0.1, Number(t50Years) || 5);
  const dayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  return dayStartMs + safeYears * MS_PER_YEAR;
}

function formatTargetDateParts(targetMs) {
  const d = new Date(targetMs);
  const day = d.getDate();
  const month = DUTCH_MONTHS_UPPER[d.getMonth()] || "";
  const year = d.getFullYear();
  return {
    dayMonth: `${day} ${month}`,
    year: String(year)
  };
}

function formatClockPhrase(t50Years) {
  const years = Number(t50Years) || 0;
  if (years < 1) return "minder dan één voor twaalf";
  const rounded = Math.max(1, Math.round(years));
  const word = DUTCH_CLOCK_WORDS[rounded] || String(rounded);
  return `${word} voor twaalf`;
}

function capitalizeFirst(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function computeCountdownParts(targetMs, nowMs = Date.now()) {
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return {
    days: days.toLocaleString("nl-BE"),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0"),
    seconds: String(seconds).padStart(2, "0")
  };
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

function renderBrandArcSvg() {
  return `
    <svg class="home-brand-arc" viewBox="0 0 28 28" width="24" height="24" fill="none" aria-hidden="true">
      <path d="M19.8 6.8A9.5 9.5 0 1 0 19.8 21.2" stroke="#FF3521" stroke-width="3" stroke-linecap="round" />
    </svg>
  `;
}

function renderChartIconSvg() {
  return `
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.5 13.5H13.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      <rect x="3.5" y="8" width="2.2" height="4" rx="0.5" fill="currentColor" />
      <rect x="6.9" y="5" width="2.2" height="7" rx="0.5" fill="currentColor" />
      <rect x="10.3" y="2.8" width="2.2" height="9.2" rx="0.5" fill="currentColor" />
    </svg>
  `;
}

/**
 * Render the analog Doomsday Clock SVG where 1 minute before midnight = 1 year of T50.
 */
function renderDoomsdayClockSvg(t50Years) {
  const cx = 110;
  const cy = 110;
  const outerR = 96;
  const wedgeR = 86;

  // 1 minute = 1 year = 6 degrees before 12 o'clock (clamped to keep clock readable)
  const minutesBefore = Math.max(0.5, Math.min(15, Number(t50Years) || 5));
  const minuteDeg = -minutesBefore * 6;
  const hourDeg = -minutesBefore * 0.5;

  const toRad = (degFromTop) => ((degFromTop - 90) * Math.PI) / 180;

  const wedgeStartRad = toRad(minuteDeg);
  const wedgeStartX = (cx + wedgeR * Math.cos(wedgeStartRad)).toFixed(2);
  const wedgeStartY = (cy + wedgeR * Math.sin(wedgeStartRad)).toFixed(2);
  const wedgeEndX = cx.toFixed(2);
  const wedgeEndY = (cy - wedgeR).toFixed(2);

  const minuteRad = toRad(minuteDeg);
  const minX = (cx + 72 * Math.cos(minuteRad)).toFixed(2);
  const minY = (cy + 72 * Math.sin(minuteRad)).toFixed(2);

  const hourRad = toRad(hourDeg);
  const hourX = (cx + 46 * Math.cos(hourRad)).toFixed(2);
  const hourY = (cy + 46 * Math.sin(hourRad)).toFixed(2);

  const ticks = [];
  for (let i = 0; i < 12; i++) {
    const rad = toRad(i * 30);
    const isMajor = i % 3 === 0;
    const innerR = isMajor ? 81 : 85;
    const x1 = (cx + outerR * Math.cos(rad)).toFixed(2);
    const y1 = (cy + outerR * Math.sin(rad)).toFixed(2);
    const x2 = (cx + innerR * Math.cos(rad)).toFixed(2);
    const y2 = (cy + innerR * Math.sin(rad)).toFixed(2);
    ticks.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#E9EBEE" stroke-width="${isMajor ? 2.4 : 1.5}" stroke-linecap="round" />`
    );
  }

  return `
    <svg class="home-clock-svg" viewBox="0 0 220 220" role="img" aria-label="Aftelklok op ${escapeHtml(formatClockPhrase(t50Years))}">
      <circle cx="${cx}" cy="${cy}" r="${outerR}" fill="#181B20" stroke="#E9EBEE" stroke-width="2" />
      <path d="M ${cx} ${cy} L ${wedgeStartX} ${wedgeStartY} A ${wedgeR} ${wedgeR} 0 0 1 ${wedgeEndX} ${wedgeEndY} Z" fill="#E13526" />
      ${ticks.join("")}
      <line x1="${cx}" y1="${cy}" x2="${minX}" y2="${minY}" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" />
      <line x1="${cx}" y1="${cy}" x2="${hourX}" y2="${hourY}" stroke="#FFFFFF" stroke-width="4.2" stroke-linecap="round" />
      <circle cx="${cx}" cy="${cy}" r="5.5" fill="#FFFFFF" />
      <circle cx="${cx}" cy="${cy}" r="2.2" fill="#FF3521" />
    </svg>
  `;
}

export async function renderHomePage(mainEl, { appState }) {
  let destroyed = false;
  const activeGroup = appState.activeGroup || "algemeen";
  let dashboard = null;
  let targetMs = null;
  let lastVoteFeedback = "";
  let submittingVote = false;
  let unsubscribeStream = null;
  let tickTimer = null;

  mainEl.innerHTML = `
    <div class="home-min-page">
      <header class="home-min-header">
        <div class="home-min-header-inner">
          <a class="home-min-brand" href="${withBase("/")}" data-link aria-label="p-doom.be home">
            ${renderBrandArcSvg()}
            <span class="home-min-wordmark">P-DOOM.BE</span>
          </a>

          <nav class="home-min-nav" aria-label="Snelle navigatie">
            <button type="button" class="home-min-vote-jump" id="homeJumpVoteBtn">Stem mee</button>
            <a class="home-min-cijfers-btn" href="${withBase("/cijfers")}" data-link data-nav-key="cijfers">Alle cijfers</a>
          </nav>
        </div>
      </header>

      <section class="home-hero-band" id="homeHeroMount" aria-label="Aftelklok menselijke controle over AI">
        <div class="home-min-inner home-loading-state">
          <span class="mono">Live AI-risico-index laden...</span>
        </div>
      </section>

      <section class="home-vote-band" aria-label="Publiekspeiling en verdieping">
        <div class="home-min-inner">
          <div id="homeVoteCardMount"></div>

          <div class="home-more-wrap">
            <a class="home-more-btn" href="${withBase("/cijfers")}" data-link data-nav-key="cijfers">
              ${renderChartIconSvg()}
              <span>Toon de cijfers achter de klok</span>
            </a>
            <p class="home-more-caption">
              <span class="home-more-caption-desktop">Kansmodel, scenario's, nieuwsbronnen en methode, voor wie het naadje van de kous wil weten.</span>
              <span class="home-more-caption-mobile">Kansmodel, scenario's, nieuws en methode</span>
            </p>
          </div>
        </div>
      </section>

      <footer class="home-min-footer">
        <div class="home-min-footer-inner">
          <span>Geen voorspelling, wel een indicator op basis van AI-nieuws.</span>
          <span class="home-min-footer-right">
            Een project van cursisten Full stack &amp; AI automation developer &middot;
            <a class="home-min-footer-brand" href="${SYNTRAPXL_COURSE_URL}" target="_blank" rel="noopener noreferrer">SyntraPXL</a>
            &middot;
            <a class="home-min-footer-link" href="${withBase("/team")}" data-link>Team</a>
            &middot;
            <a class="home-min-footer-link" href="#" data-cookie-settings>Cookies</a>
          </span>
        </div>
      </footer>
    </div>
  `;

  document.getElementById("homeJumpVoteBtn")?.addEventListener("click", () => {
    const card = document.getElementById("homeVoteCard");
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });

  function updateCountdownDigits() {
    if (destroyed || !targetMs) return;
    const cd = computeCountdownParts(targetMs, Date.now());
    const dEl = document.getElementById("homeCdDays");
    const hEl = document.getElementById("homeCdHours");
    const mEl = document.getElementById("homeCdMin");
    const sEl = document.getElementById("homeCdSec");
    if (dEl) dEl.textContent = cd.days;
    if (hEl) hEl.textContent = cd.hours;
    if (mEl) mEl.textContent = cd.minutes;
    if (sEl) sEl.textContent = cd.seconds;
  }

  function renderViews(triggerStickerPop = false) {
    if (destroyed || !dashboard) return;

    const { group, cox, bayes, voterStatus } = dashboard;
    const votes = dashboard.votes || group.votes || { ja: 0, nee: 0, m_regie: 0, m_zoo: 0, m_mier: 0 };
    const totalVotes = (votes.ja || 0) + (votes.nee || 0);
    const jaPctExact = totalVotes > 0 ? ((votes.ja || 0) / totalVotes) * 100 : 0;
    const jaRounded = Math.round(jaPctExact);
    const neeRounded = Math.max(0, 100 - jaRounded);

    const voteRec = normalizeVoterRecord(voterStatus);
    const hasVoted = Boolean(voteRec);
    const sharePayload = buildSharePayload({ group, cox, bayes, votes, voteRecord: voteRec });

    const todayStr = fmtTodayDutch(new Date());
    const t50Years = cox.t50;
    targetMs = computeTargetTimestamp(t50Years, new Date());
    const dateParts = formatTargetDateParts(targetMs);
    const cd = computeCountdownParts(targetMs, Date.now());
    const clockPhrase = formatClockPhrase(t50Years);

    const heroMount = document.getElementById("homeHeroMount");
    if (heroMount) {
      heroMount.innerHTML = `
        <div class="home-min-inner home-hero-content">
          <div class="home-hero-eyebrow">
            <span class="home-eyebrow-desktop">AI-risico-index &middot; stand van ${escapeHtml(todayStr)}</span>
            <span class="home-eyebrow-mobile">Stand van ${escapeHtml(todayStr)}</span>
          </div>

          <h1 class="home-hero-title">Hoe lang houdt de mensheid AI nog onder controle?</h1>

          <div class="home-clock-stage">
            <div class="home-clock-col">
              ${renderDoomsdayClockSvg(t50Years)}
              <div class="home-clock-caption">
                <span class="home-clock-caption-desktop">Het is ${escapeHtml(clockPhrase)} &middot; 1 minuut = 1 jaar</span>
                <span class="home-clock-caption-mobile">${escapeHtml(capitalizeFirst(clockPhrase))} &middot; 1 minuut = 1 jaar</span>
              </div>
            </div>

            <div class="home-countdown-col">
              <div class="home-model-kicker">Volgens ons model rond</div>
              <div class="home-target-date display">
                ${escapeHtml(dateParts.dayMonth)}<br />${escapeHtml(dateParts.year)}
              </div>

              <div class="home-countdown-grid" aria-label="Aftelklok in dagen, uren, minuten en seconden">
                <div class="home-cd-tile home-cd-tile-days">
                  <span class="home-cd-val mono" id="homeCdDays">${escapeHtml(cd.days)}</span>
                  <span class="home-cd-lbl">DAGEN</span>
                </div>
                <div class="home-cd-tile">
                  <span class="home-cd-val mono" id="homeCdHours">${escapeHtml(cd.hours)}</span>
                  <span class="home-cd-lbl">UUR</span>
                </div>
                <div class="home-cd-tile">
                  <span class="home-cd-val mono" id="homeCdMin">${escapeHtml(cd.minutes)}</span>
                  <span class="home-cd-lbl">MIN</span>
                </div>
                <div class="home-cd-tile">
                  <span class="home-cd-val mono" id="homeCdSec">${escapeHtml(cd.seconds)}</span>
                  <span class="home-cd-lbl">SEC</span>
                </div>
              </div>
            </div>
          </div>

          <p class="home-hero-note">
            Rond die datum is de kans 50/50 dat de mens de regie over AI kwijt is. De datum schuift elke dag mee met het nieuws.
          </p>
        </div>
      `;
    }

    const editNote = hasVoted
      ? voterStatus.canEdit
        ? `Wijzigen kan nog <span id="homeEditCountdown" class="mono">${fmtRemainingMs(voterStatus.remainingEditMs)}</span>.`
        : "Je stem is 24 uur vergrendeld (anti-spam actief)."
      : "";

    const voteMount = document.getElementById("homeVoteCardMount");
    if (voteMount) {
      voteMount.innerHTML = `
        <div class="home-vote-card" id="homeVoteCard">
          <div class="home-vote-grid">
            <div class="home-vote-pct" aria-label="${jaRounded} procent">${jaRounded}%</div>

            <div class="home-vote-body">
              <h2 class="home-vote-title">Van de stemmers denkt dat AI het einde van de mensheid inluidt</h2>
              <p class="home-vote-sub">
                ${escapeHtml(totalVotes.toLocaleString("nl-BE"))} mensen stemden al op p-doom.be. De andere ${neeRounded}% denkt dat we het overleven.
              </p>

              <input id="homeHoneypot" class="sr-honeypot" type="text" name="website_url" tabindex="-1" autocomplete="off" aria-hidden="true" />

              <div class="home-vote-actions">
                <span class="home-vote-prompt">En jij?</span>
                <div class="home-vote-buttons">
                  <button type="button" class="home-btn-ja ${voteRec && voteRec.vote === "ja" ? "is-selected" : ""}" data-home-yn="ja">
                    ${voteRec && voteRec.vote === "ja" ? "&#10003; " : ""}Ja, AI wordt ons einde
                  </button>
                  <button type="button" class="home-btn-nee ${voteRec && voteRec.vote === "nee" ? "is-selected" : ""}" data-home-yn="nee">
                    ${voteRec && voteRec.vote === "nee" ? "&#10003; " : ""}Nee, we overleven het
                  </button>
                </div>
              </div>
            </div>
          </div>

          ${hasVoted ? `
            <div class="home-vote-after">
              <div class="home-vote-feedback">
                <strong>${escapeHtml(lastVoteFeedback || `Jouw stem (${voteRec.vote === "ja" ? "Ja, AI wordt ons einde" : "Nee, we overleven het"}) telt mee.`)}</strong>
                <span>${editNote}</span>
              </div>

              ${voteRec.vote === "nee" ? `
                <div class="home-nuance-row">
                  <span class="home-nuance-label">Optioneel: hoe zie je die overleving?</span>
                  <div class="home-nuance-buttons">
                    <button type="button" class="home-nuance-btn ${voteRec.survivalScenario === "regie" ? "is-active" : ""}" data-home-nuance="regie">Menselijke Regie</button>
                    <button type="button" class="home-nuance-btn ${voteRec.survivalScenario === "zoo" ? "is-active" : ""}" data-home-nuance="zoo">Gouden Kooi</button>
                    <button type="button" class="home-nuance-btn ${voteRec.survivalScenario === "mier" ? "is-active" : ""}" data-home-nuance="mier">De Mierenhoop</button>
                  </div>
                </div>
              ` : ""}

              <div id="homeShareBoxMount">${renderShareBoxHtml(sharePayload, { variant: "light" })}</div>
            </div>
          ` : ""}
        </div>
      `;

      voteMount.querySelectorAll("[data-home-yn]").forEach((btn) => {
        btn.addEventListener("click", () => {
          submitVote(btn.getAttribute("data-home-yn"), undefined);
        });
      });

      voteMount.querySelectorAll("[data-home-nuance]").forEach((btn) => {
        btn.addEventListener("click", () => {
          submitVote("nee", btn.getAttribute("data-home-nuance"));
        });
      });

      const shareMount = document.getElementById("homeShareBoxMount");
      if (shareMount) {
        if (!triggerStickerPop) {
          shareMount.querySelector(".voted-sticker")?.classList.remove("pop");
        }
        bindShareBoxEvents(shareMount, sharePayload);
      }
    }
  }

  async function submitVote(choice, nuanceOverride) {
    if (!dashboard || submittingVote) return;
    submittingVote = true;
    const prevRec = normalizeVoterRecord(dashboard.voterStatus);
    const survivalScenario =
      choice === "ja"
        ? null
        : nuanceOverride !== undefined
          ? nuanceOverride
          : prevRec ? prevRec.survivalScenario : null;
    const topThemeId = prevRec ? prevRec.topThemeId : null;
    const honeypot = document.getElementById("homeHoneypot")?.value || "";

    try {
      const res = await castPublicVote({
        groupSlug: activeGroup,
        vote: choice,
        survivalScenario,
        topThemeId,
        honeypot
      });
      track("vote_cast", {
        vote: choice,
        vote_group: activeGroup,
        survival_scenario: survivalScenario || "",
        top_theme: topThemeId || "",
        edited: Boolean(res.edited)
      });
      lastVoteFeedback = res.edited
        ? "Je stem werd aangepast binnen het wijzigingsvenster."
        : `Jouw stem (${choice === "ja" ? "Ja, AI wordt ons einde" : "Nee, we overleven het"}) telt mee.`;
      dashboard = await fetchDashboard(activeGroup);
      renderViews(true);
      showToast(res.edited ? "Stem bijgewerkt!" : "Bedankt voor je stem!");
    } catch (err) {
      showToast(err.message || "Stem kon niet worden verwerkt.");
    } finally {
      submittingVote = false;
    }
  }

  try {
    const dashData = await fetchDashboard(activeGroup);
    if (!destroyed) {
      dashboard = dashData;
      renderViews(false);
    }
  } catch (err) {
    if (!destroyed) {
      const heroMount = document.getElementById("homeHeroMount");
      if (heroMount) {
        heroMount.innerHTML = `
          <div class="home-min-inner home-loading-state">
            <strong>Kon live index niet laden:</strong> ${escapeHtml(err.message)}
          </div>
        `;
      }
    }
  }

  unsubscribeStream = subscribeVoteStream(activeGroup, async () => {
    try {
      const fresh = await fetchDashboard(activeGroup);
      if (!destroyed) {
        dashboard = fresh;
        renderViews(false);
      }
    } catch {
      // Ignore transient stream refresh error
    }
  });

  tickTimer = setInterval(() => {
    updateCountdownDigits();
    if (!dashboard || !dashboard.voterStatus || !dashboard.voterStatus.canEdit) return;
    dashboard.voterStatus.remainingEditMs = Math.max(0, (dashboard.voterStatus.remainingEditMs || 0) - 1000);
    const el = document.getElementById("homeEditCountdown");
    if (el) {
      el.textContent = fmtRemainingMs(dashboard.voterStatus.remainingEditMs);
    }
    if (dashboard.voterStatus.remainingEditMs <= 0) {
      dashboard.voterStatus.canEdit = false;
      renderViews(false);
    }
  }, 1000);

  return {
    destroy() {
      destroyed = true;
      clearInterval(tickTimer);
      if (typeof unsubscribeStream === "function") unsubscribeStream();
    }
  };
}
