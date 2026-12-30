import { THEMES } from "../../shared/schema.js";
import { MODEL, t50CalendarYear } from "../../shared/risk-engine.js";
import { withBase } from "../base-path.js";
import {
  fetchDashboard,
  fetchVoteGroups,
  castPublicVote,
  subscribeVoteStream,
  rotateVoterToken
} from "../api.js";
import { escapeHtml, showToast } from "../components/layout.js";
import { track } from "../analytics.js";
import { buildSharePayload, renderShareBoxHtml, bindShareBoxEvents } from "../components/share-studio.js";

function fmtPct(v) {
  return `${(Number(v || 0) * 100).toFixed(1)}%`;
}

function fmtRemainingMs(ms) {
  const totalSec = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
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

export async function renderStemPage(mainEl, { params, navigate, appState }) {
  let destroyed = false;
  const groupSlug = (params && params.groep) || "algemeen";
  appState.activeGroup = groupSlug;

  let dashboard = null;
  let groups = [];
  let lastImpactMsg = "";
  let unsubscribeStream = null;
  let countdownTimer = null;

  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("pdoom-voting-v1") : null;

  mainEl.innerHTML = `
    <div class="qr-shell" id="stemShellMount">
      <div class="qr-card" style="text-align:center; padding:48px;">
        <span class="mono" style="color:var(--color-basic-5);">Stembriefje laden...</span>
      </div>
    </div>
  `;

  function renderView(triggerPop = false) {
    if (destroyed || !dashboard) return;
    const { group, cox, bayes, voterStatus } = dashboard;
    const votes = dashboard.votes || group.votes || { ja: 0, nee: 0, m_regie: 0, m_zoo: 0, m_mier: 0 };
    const n0 = group.prior_n0_override || bayes.n0 || MODEL.priorN0;
    const total = (votes.ja || 0) + (votes.nee || 0);
    const jaPct = total > 0 ? ((votes.ja || 0) / total) * 100 : 0;
    const neePct = total > 0 ? ((votes.nee || 0) / total) * 100 : 0;

    const voteRec = normalizeVoterRecord(voterStatus);
    const hasVoted = Boolean(voteRec);
    const sharePayload = buildSharePayload({ group, cox, bayes, votes, voteRecord: voteRec });

    const editText = hasVoted
      ? voterStatus.canEdit
        ? `Wijzigen bij tikfout kan nog <strong id="stemEditCountdown" class="mono">${fmtRemainingMs(voterStatus.remainingEditMs)}</strong>.`
        : "Stem is vergrendeld voor 24 uur (anti-spam actief)."
      : "";

    const shell = document.getElementById("stemShellMount");
    shell.innerHTML = `
      <div class="qr-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <label class="group-select-pill">
            <span style="color:var(--color-accent-1);">Groep:</span>
            <select id="stemGroupSelect" aria-label="Kies stemgroep">
              ${(groups.length ? groups : [group]).map((g) => `
                <option value="${escapeHtml(g.slug)}" ${g.slug === group.slug ? "selected" : ""}>${escapeHtml(g.title)}</option>
              `).join("")}
            </select>
          </label>
          <span class="mono" style="font-size:12.5px; color:var(--color-basic-5);">
            N0 = ${n0} · Stemmen: <strong style="color:var(--color-basic-2);">${total}</strong>
          </span>
        </div>

        <h1 class="display stem-headline">
          Wordt AI het einde van de mensheid?
        </h1>
        <p style="font-size:14.5px; color:var(--color-basic-5); margin:0 0 18px;">
          Breng met 1 tik jouw stem uit voor groep <strong>${escapeHtml(group.title)}</strong>.
          Jouw stem stuurt live de publieke <span class="mono">p(doom)</span> en aftelklok <span class="mono">T50</span> bij.
        </p>

        <input id="stemHoneypot" class="sr-honeypot" type="text" name="website_url" tabindex="-1" autocomplete="off" aria-hidden="true" />

        <div class="volk-btn-row">
          <button type="button" class="btn-pill" data-stem-yn="ja" style="padding:15px 18px; font-size:16px; ${voteRec && voteRec.vote === "ja" ? "box-shadow:0 0 0 3px rgba(255,53,33,0.35);" : ""}">
            JA, EINDE MENSHEID
          </button>
          <button type="button" class="btn-pill-outline" data-stem-yn="nee" style="padding:15px 18px; font-size:16px; color:var(--color-green); border-color:var(--color-green); ${voteRec && voteRec.vote === "nee" ? "background:var(--color-green); color:#FFFFFF;" : ""}">
            NEE, WE OVERLEVEN
          </button>
        </div>

        ${hasVoted && voteRec.vote === "nee" ? `
          <div class="gray-card" style="margin-top:16px; padding:14px 16px;">
            <div style="font-size:13px; font-weight:700; margin-bottom:8px;">
              Optioneel na NEE: hoe zie je die overleving? (overslaan mag)
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="chip-btn ${voteRec.survivalScenario === "regie" ? "active" : ""}" data-stem-nuance="regie">1. Menselijke Regie</button>
              <button type="button" class="chip-btn ${voteRec.survivalScenario === "zoo" ? "active" : ""}" data-stem-nuance="zoo">2. De Gouden Kooi p(zoo)</button>
              <button type="button" class="chip-btn ${voteRec.survivalScenario === "mier" ? "active" : ""}" data-stem-nuance="mier">3. De Mierenhoop</button>
            </div>
            <div style="margin-top:12px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <label for="stemTopTheme" style="font-size:13px; font-weight:700;">Grootste AI-thema (optioneel):</label>
              <select id="stemTopTheme" class="pill-select stem-theme-select">
                <option value="">Geen voorkeur</option>
                ${THEMES.map((t) => `<option value="${escapeHtml(t.id)}" ${voteRec.topThemeId === t.id ? "selected" : ""}>${escapeHtml(t.name)}</option>`).join("")}
              </select>
            </div>
          </div>
        ` : ""}

        <div class="gray-card" style="margin-top:18px; padding:16px 18px;">
          <div style="display:flex; justify-content:space-between; font-size:12.5px; color:var(--color-basic-5);">
            <strong>Live Stand: ${escapeHtml(group.title)}</strong>
            <span class="mono">n = <strong>${total}</strong> · T50: <strong>${bayes.t50.toFixed(1)}j</strong></span>
          </div>
          <div class="prop-bar" style="margin:10px 0 8px; height:14px;">
            <div class="prop-seg" style="background:var(--color-accent-1); width:${jaPct.toFixed(1)}%;"></div>
            <div class="prop-seg" style="background:var(--color-green); width:${neePct.toFixed(1)}%;"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:13.5px; font-weight:700;">
            <span class="mono" style="color:var(--color-accent-1);">${jaPct.toFixed(1)}% JA (${votes.ja || 0})</span>
            <span class="mono" style="color:var(--color-green);">${neePct.toFixed(1)}% NEE (${votes.nee || 0})</span>
          </div>
        </div>

        ${hasVoted ? `
          <div style="margin-top:16px; padding:16px 18px; border-radius:20px; background:rgba(0, 155, 72, 0.08); border:1px solid rgba(0, 155, 72, 0.35);">
            <div style="font-weight:900; color:var(--color-green);">${escapeHtml(lastImpactMsg || `Bedankt, jouw stem (${voteRec.vote.toUpperCase()}) telt mee!`)}</div>
            <div style="font-size:13.5px; color:var(--color-basic-2); margin-top:4px;">
              Gecombineerde p(doom): <strong class="mono">${fmtPct(bayes.probs.doom)}</strong> (nieuwsmodel: ${fmtPct(cox.probs.doom)}) ·
              Publieke T50-klok: <strong class="mono">${bayes.t50.toFixed(1)} jaar</strong> (ca. ${t50CalendarYear(bayes.t50)}).
              <div style="margin-top:4px; font-size:12.5px; color:var(--color-basic-5);">${editText}</div>
            </div>
            <div id="stemShareMount">${renderShareBoxHtml(sharePayload, { variant: "light" })}</div>
          </div>
        ` : ""}

        <div style="margin-top:18px; display:flex; gap:10px; flex-wrap:wrap; justify-content:space-between; align-items:center;">
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <a class="btn-pill-dark" href="${withBase("/stem/" + encodeURIComponent(group.slug) + "/live")}" data-link>Open Klasbord &amp; QR</a>
            <a class="btn-pill-outline" href="${withBase("/")}" data-link>Bekijk op homepage</a>
          </div>
          <button id="stemNewVoterBtn" type="button" class="chip-btn" title="Genereer een nieuwe kiezer-token voor een klasgenoot op hetzelfde toestel">
            Demo: nieuwe kiezer
          </button>
        </div>
      </div>
    `;

    document.getElementById("stemGroupSelect")?.addEventListener("change", (e) => {
      navigate(`/stem/${encodeURIComponent(e.target.value)}`);
    });

    shell.querySelectorAll("[data-stem-yn]").forEach((btn) => {
      btn.addEventListener("click", () => submitVote(btn.getAttribute("data-stem-yn"), undefined, undefined));
    });

    shell.querySelectorAll("[data-stem-nuance]").forEach((btn) => {
      btn.addEventListener("click", () => submitVote("nee", btn.getAttribute("data-stem-nuance"), undefined));
    });

    document.getElementById("stemTopTheme")?.addEventListener("change", (e) => {
      if (voteRec) {
        submitVote(voteRec.vote, voteRec.survivalScenario, e.target.value || null);
      }
    });

    document.getElementById("stemNewVoterBtn")?.addEventListener("click", async () => {
      rotateVoterToken();
      dashboard = await fetchDashboard(groupSlug);
      renderView(false);
      showToast("Nieuwe kiezer-token actief voor klasdemo!");
    });

    const shareMount = document.getElementById("stemShareMount");
    if (shareMount) {
      if (!triggerPop) shareMount.querySelector(".voted-sticker")?.classList.remove("pop");
      bindShareBoxEvents(shareMount, sharePayload);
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
    const honeypot = document.getElementById("stemHoneypot")?.value || "";

    try {
      const beforeDoom = dashboard.bayes.probs.doom;
      const beforeT50 = dashboard.bayes.t50;
      const res = await castPublicVote({
        groupSlug,
        vote: choice,
        survivalScenario,
        topThemeId,
        honeypot
      });
      dashboard = await fetchDashboard(groupSlug);
      const afterDoom = dashboard.bayes.probs.doom;
      const afterT50 = dashboard.bayes.t50;
      const diffDoom = ((afterDoom - beforeDoom) * 100).toFixed(2);
      const diffT50 = (afterT50 - beforeT50).toFixed(2);
      lastImpactMsg = res.edited
        ? "Stem aangepast binnen het 10-minuten venster!"
        : `Bedankt! Jouw stem (${choice.toUpperCase()}) verschoof p(doom) met ${Number(diffDoom) >= 0 ? "+" : ""}${diffDoom} pt en T50 met ${Number(diffT50) >= 0 ? "+" : ""}${diffT50}j.`;
      appState.activeMode = "bayes";
      track("vote_cast", {
        vote: choice,
        vote_group: groupSlug,
        survival_scenario: survivalScenario || "",
        top_theme: topThemeId || "",
        edited: Boolean(res.edited)
      });
      if (bc) {
        try { bc.postMessage({ type: "VOTE_UPDATED", groupSlug }); } catch {}
      }
      renderView(true);
      showToast(res.edited ? "Stem bijgewerkt!" : "Stem geregistreerd!");
    } catch (err) {
      showToast(err.message || "Kon stem niet opslaan.");
    }
  }

  async function refresh() {
    try {
      const [dash, grpList] = await Promise.all([
        fetchDashboard(groupSlug),
        fetchVoteGroups().catch(() => [])
      ]);
      if (destroyed) return;
      dashboard = dash;
      groups = Array.isArray(grpList) ? grpList : (grpList.groups || []);
      renderView(false);
    } catch (err) {
      if (!destroyed) {
        document.getElementById("stemShellMount").innerHTML = `
          <div class="qr-card">
            <h2 class="display" style="font-size:30px; margin:0 0 8px;">Stemgroep niet gevonden</h2>
            <p style="color:var(--color-basic-5);">${escapeHtml(err.message)}</p>
            <a href="${withBase("/stem/algemeen")}" data-link class="btn-pill">Naar Algemeen Publiek</a>
          </div>
        `;
      }
    }
  }

  await refresh();

  unsubscribeStream = subscribeVoteStream(groupSlug, async () => {
    try {
      const fresh = await fetchDashboard(groupSlug);
      if (!destroyed) {
        dashboard = fresh;
        renderView(false);
      }
    } catch {}
  });

  countdownTimer = setInterval(() => {
    if (!dashboard || !dashboard.voterStatus || !dashboard.voterStatus.canEdit) return;
    dashboard.voterStatus.remainingEditMs = Math.max(0, (dashboard.voterStatus.remainingEditMs || 0) - 1000);
    const el = document.getElementById("stemEditCountdown");
    if (el) el.textContent = fmtRemainingMs(dashboard.voterStatus.remainingEditMs);
    if (dashboard.voterStatus.remainingEditMs <= 0) {
      dashboard.voterStatus.canEdit = false;
      renderView(false);
    }
  }, 1000);

  return {
    destroy() {
      destroyed = true;
      clearInterval(countdownTimer);
      if (typeof unsubscribeStream === "function") unsubscribeStream();
      if (bc) bc.close();
    }
  };
}
