import { THEMES } from "../../shared/schema.js";
import { MODEL, t50CalendarYear } from "../../shared/risk-engine.js";
import { fullUrl, withBase } from "../base-path.js";
import {
  fetchDashboard,
  fetchVoteGroups,
  createVoteGroup,
  simulateGroupVotes,
  subscribeVoteStream
} from "../api.js";
import { escapeHtml, showToast } from "../components/layout.js";
import { renderQrSvg, downloadQrPosterPng } from "../components/qr-poster.js";
import { copyTextToClipboard } from "../components/share-studio.js";

function fmtPct(v) {
  return `${(Number(v || 0) * 100).toFixed(1)}%`;
}

export async function renderKlasbordPage(mainEl, { params, navigate, appState }) {
  let destroyed = false;
  const groupSlug = (params && params.groep) || "algemeen";
  appState.activeGroup = groupSlug;

  let dashboard = null;
  let generalDash = null;
  let groups = [];
  let unsubscribeStream = null;
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("pdoom-voting-v1") : null;

  mainEl.innerHTML = `
    <div id="klasbordMount" style="margin-top:18px;">
      <div class="white-card" style="text-align:center; padding:48px;">
        <span class="mono" style="color:var(--color-basic-5);">Klasbord &amp; QR-projectie laden...</span>
      </div>
    </div>
  `;

  function getStemUrl(slug) {
    return fullUrl(`/stem/${encodeURIComponent(slug)}`);
  }

  function openNewGroupModal() {
    const existing = document.getElementById("newGroupModalBackdrop");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "newGroupModalBackdrop";
    backdrop.className = "modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.innerHTML = `
      <div class="modal-card" style="max-width:520px;">
        <div class="modal-head">
          <h3 class="display" style="font-size:28px; margin:0;">Nieuwe klas of krantenactie</h3>
          <button type="button" class="modal-close" data-kb-close aria-label="Sluiten">&times;</button>
        </div>
        <p style="font-size:13.5px; color:var(--color-basic-5); margin:0;">
          Maak meteen een aparte QR-stemgroep aan voor een klaslokaal, lezing of kranteneditie.
        </p>
        <form id="kbCreateGroupForm" style="display:flex; flex-direction:column; gap:12px;">
          <div>
            <label for="kbNewTitle" style="font-size:13px; font-weight:700; display:block; margin-bottom:4px;">Titel van de groep</label>
            <input id="kbNewTitle" class="input-pill" type="text" placeholder="bv. SyntraPXL Avondklas · AI 2026" required />
          </div>
          <div class="form-grid-2-asym">
            <div>
              <label for="kbNewSlug" style="font-size:13px; font-weight:700; display:block; margin-bottom:4px;">Slug (optioneel)</label>
              <input id="kbNewSlug" class="input-pill mono" type="text" placeholder="bv. syntra-avond" />
            </div>
            <div>
              <label for="kbNewN0" style="font-size:13px; font-weight:700; display:block; margin-bottom:4px;">Prior N0</label>
              <input id="kbNewN0" class="input-pill mono" type="number" min="5" max="250" value="25" />
            </div>
          </div>
          <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:4px;">
            <button type="button" class="btn-pill-outline" data-kb-close>Annuleren</button>
            <button type="submit" class="btn-pill">Maak QR-groep aan</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelectorAll("[data-kb-close]").forEach((b) => b.addEventListener("click", close));

    backdrop.querySelector("#kbCreateGroupForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = backdrop.querySelector("#kbNewTitle").value.trim();
      const slug = backdrop.querySelector("#kbNewSlug").value.trim();
      const priorN0Override = parseInt(backdrop.querySelector("#kbNewN0").value, 10) || 25;
      try {
        const res = await createVoteGroup({ title, slug, priorN0Override });
        const createdSlug = (res.group && res.group.slug) || res.slug || slug;
        close();
        showToast(`Stemgroep '${createdSlug}' aangemaakt!`);
        navigate(`/stem/${encodeURIComponent(createdSlug)}/live`);
      } catch (err) {
        showToast(err.message || "Kon stemgroep niet aanmaken.");
      }
    });
  }

  function renderView() {
    if (destroyed || !dashboard) return;
    const { group, cox, bayes } = dashboard;
    const votes = dashboard.votes || group.votes || { ja: 0, nee: 0, m_regie: 0, m_zoo: 0, m_mier: 0 };
    const n0 = group.prior_n0_override || bayes.n0 || MODEL.priorN0;
    const total = (votes.ja || 0) + (votes.nee || 0);
    const jaPct = total > 0 ? ((votes.ja || 0) / total) * 100 : 0;
    const neePct = total > 0 ? ((votes.nee || 0) / total) * 100 : 0;
    const stemUrl = getStemUrl(group.slug);

    const genVotes = (generalDash && (generalDash.votes || generalDash.group?.votes)) || votes;
    const genTot = (genVotes.ja || 0) + (genVotes.nee || 0);
    const genJaPct = genTot > 0 ? ((genVotes.ja || 0) / genTot) * 100 : 0;

    const themeCounts = group.themes || dashboard.groupThemes || {};
    const topThemes = Object.entries(themeCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    const compareRows = [
      { label: "Deze groep (JA)", val: jaPct, color: "var(--color-accent-1)" },
      { label: "Algemeen publiek", val: genJaPct, color: "var(--color-amber)" },
      { label: "Nieuwsmodel p(doom)", val: cox.probs.doom * 100, color: "var(--color-basic-3)" },
      { label: "Gecombineerd Bayes", val: bayes.probs.doom * 100, color: "var(--color-accent-2)" }
    ];

    const mount = document.getElementById("klasbordMount");
    mount.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
          <label class="group-select-pill">
            <span style="color:var(--color-accent-1);">Digibord groep:</span>
            <select id="kbGroupSwitch" aria-label="Wissel digibord stemgroep">
              ${(groups.length ? groups : [group]).map((g) => `
                <option value="${escapeHtml(g.slug)}" ${g.slug === group.slug ? "selected" : ""}>${escapeHtml(g.title)}</option>
              `).join("")}
            </select>
          </label>
          <a class="btn-pill-outline" href="${withBase("/stem/" + encodeURIComponent(group.slug))}" data-link>Mobiel stemformulier</a>
        </div>
        <button id="kbNewGroupBtn" class="btn-pill" type="button">+ Nieuwe QR-groep</button>
      </div>

      <div class="klasbord-hero">
        <div style="display:flex; flex-direction:column; gap:18px;">
          <div class="hero-badges">
            <span class="credit-pill">HOOG-CONTRAST KLASBORD · LIVE SSE SYNC</span>
            <span class="gov-pill ${escapeHtml(bayes.govLevel.code)}">${escapeHtml(bayes.govLevel.label)}</span>
          </div>

          <div>
            <div class="mono" style="font-size:13px; color:var(--color-tertiary);">/stem/${escapeHtml(group.slug)}/live · Prior N0 = ${n0}</div>
            <h1 class="hero-headline" style="font-size:44px; margin-top:4px;">${escapeHtml(group.title)}</h1>
          </div>

          <div style="background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.14); border-radius:20px; padding:18px 18px;">
            <div class="kb-score-grid">
              <div>
                <div style="font-size:12px; color:#FECACA; font-weight:900; text-transform:uppercase;">JA, EINDE MENSHEID</div>
                <div class="display kb-score-big" style="color:#FF6253;">${jaPct.toFixed(1)}%</div>
                <div class="mono" style="font-size:13px; color:var(--color-tertiary);">${votes.ja || 0} stemmen</div>
              </div>
              <div class="kb-score-col-center">
                <div style="font-size:12px; color:var(--color-tertiary); font-weight:700; text-transform:uppercase;">PUBLIEKE KLOK T50</div>
                <div class="display kb-score-t50" style="color:#FFFFFF;">${bayes.t50.toFixed(1)} JAAR</div>
                <div class="mono" style="font-size:13px; color:var(--color-tertiary);">Totaal n = ${total} · ca. ${t50CalendarYear(bayes.t50)}</div>
              </div>
              <div class="kb-score-col-right">
                <div style="font-size:12px; color:#6EE7B7; font-weight:900; text-transform:uppercase;">NEE, WE OVERLEVEN</div>
                <div class="display kb-score-big" style="color:#6EE7B7;">${neePct.toFixed(1)}%</div>
                <div class="mono" style="font-size:13px; color:var(--color-tertiary);">${votes.nee || 0} stemmen</div>
              </div>
            </div>
            <div class="prop-bar" style="height:18px; margin:14px 0 0; background:rgba(255,255,255,0.14);">
              <div class="prop-seg" style="background:var(--color-accent-1); width:${jaPct.toFixed(1)}%;"></div>
              <div class="prop-seg" style="background:var(--color-green); width:${neePct.toFixed(1)}%;"></div>
            </div>
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button id="kbSimClassBtn" class="btn-pill" type="button">+12 klasstemmen simuleren</button>
            <button id="kbCopyLinkBtn" class="btn-white-ghost" type="button">Kopieer stemlink</button>
            <a class="btn-white-ghost" href="${withBase("/stem/" + encodeURIComponent(group.slug))}" target="_blank" rel="noopener noreferrer">Open 2e tab (stemmen) &#8599;</a>
          </div>
        </div>

        <div class="qr-panel">
          <div style="font-size:12px; font-weight:900; text-transform:uppercase; color:var(--color-accent-1); letter-spacing:0.06em;">
            Scan &amp; Stem Live Mee
          </div>
          <div class="qr-svg-wrap">${renderQrSvg(stemUrl)}</div>
          <div class="mono" style="font-size:11.5px; color:var(--color-basic-5); word-break:break-all;">${escapeHtml(stemUrl)}</div>
          <button id="kbDownloadPosterBtn" class="btn-pill-dark" type="button" style="width:100%;">
            Download QR-poster (1200x1600 PNG)
          </button>
        </div>
      </div>

      <!-- Live 4-scenario breakdown + Comparison -->
      <div class="section-block two-col">
        <div class="white-card">
          <div class="section-eyebrow">Groepsvergelijking</div>
          <h2 class="display" style="font-size:28px; margin:4px 0 8px;">Klas vs. Algemeen vs. Nieuwsmodel</h2>
          ${compareRows.map((r) => `
            <div class="compare-row">
              <strong>${escapeHtml(r.label)}</strong>
              <div class="mini-track"><div class="mini-fill" style="width:${Math.min(100, r.val).toFixed(1)}%; background:${r.color};"></div></div>
              <span class="mono" style="text-align:right; font-weight:700;">${r.val.toFixed(1)}%</span>
            </div>
          `).join("")}

          <div style="margin-top:20px; padding-top:16px; border-top:1px solid var(--color-basic-7);">
            <div style="font-size:12.5px; font-weight:900; text-transform:uppercase; color:var(--color-basic-5); margin-bottom:8px;">
              Top-3 gekozen AI-thema's in deze groep
            </div>
            ${topThemes.length === 0
              ? `<span style="font-size:13.5px; color:var(--color-intro-label);">Nog geen voorkeursthema's gekozen in deze groep.</span>`
              : topThemes.map(([id, cnt], idx) => {
                  const tObj = THEMES.find((t) => t.id === id);
                  return `<div style="display:flex; justify-content:space-between; font-size:14px; margin-bottom:4px;"><span><strong>#${idx + 1}</strong> ${escapeHtml(tObj ? tObj.name : id)}</span><span class="mono">${cnt}x</span></div>`;
                }).join("")
            }
          </div>
        </div>

        <div class="white-card">
          <div class="section-eyebrow">Bayes Posterior (N0 = ${n0})</div>
          <h2 class="display" style="font-size:28px; margin:4px 0 10px;">4-Scenario Verdeling in deze groep</h2>
          <div class="prop-bar" style="margin-bottom:16px;">
            <div class="prop-seg" style="background:var(--color-green); width:${(bayes.probs.regie * 100).toFixed(2)}%;"></div>
            <div class="prop-seg" style="background:var(--color-amber); width:${(bayes.probs.zoo * 100).toFixed(2)}%;"></div>
            <div class="prop-seg" style="background:var(--color-slate); width:${(bayes.probs.mier * 100).toFixed(2)}%;"></div>
            <div class="prop-seg" style="background:var(--color-accent-1); width:${(bayes.probs.doom * 100).toFixed(2)}%;"></div>
          </div>
          <div class="kb-scenario-grid">
            <div class="gray-card" style="padding:12px 14px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-green);"></span>Menselijke Regie</div>
              <div class="display" style="font-size:32px; margin-top:4px;">${fmtPct(bayes.probs.regie)}</div>
            </div>
            <div class="gray-card" style="padding:12px 14px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-amber);"></span>p(zoo) - Kooi</div>
              <div class="display" style="font-size:32px; margin-top:4px;">${fmtPct(bayes.probs.zoo)}</div>
            </div>
            <div class="gray-card" style="padding:12px 14px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-slate);"></span>De Mierenhoop</div>
              <div class="display" style="font-size:32px; margin-top:4px;">${fmtPct(bayes.probs.mier)}</div>
            </div>
            <div class="gray-card" style="padding:12px 14px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-accent-1);"></span>p(doom) - Crash</div>
              <div class="display" style="font-size:32px; margin-top:4px;">${fmtPct(bayes.probs.doom)}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById("kbGroupSwitch")?.addEventListener("change", (e) => {
      navigate(`/stem/${encodeURIComponent(e.target.value)}/live`);
    });

    document.getElementById("kbNewGroupBtn")?.addEventListener("click", openNewGroupModal);

    document.getElementById("kbDownloadPosterBtn")?.addEventListener("click", () => {
      downloadQrPosterPng({ url: stemUrl, title: group.title, slug: group.slug });
    });

    document.getElementById("kbCopyLinkBtn")?.addEventListener("click", async () => {
      const ok = await copyTextToClipboard(stemUrl);
      showToast(ok ? "Stemlink gekopieerd!" : stemUrl);
    });

    document.getElementById("kbSimClassBtn")?.addEventListener("click", async () => {
      try {
        const res = await simulateGroupVotes(group.slug, 12);
        await refresh();
        if (bc) {
          try { bc.postMessage({ type: "VOTE_UPDATED", groupSlug: group.slug }); } catch {}
        }
        showToast(`+12 klasstemmen gesimuleerd (${res.addedJa ?? ""} JA / ${res.addedNee ?? ""} NEE)`);
      } catch (err) {
        showToast(err.message || "Simulatie mislukt.");
      }
    });
  }

  async function refresh() {
    try {
      const [dash, gen, grpList] = await Promise.all([
        fetchDashboard(groupSlug),
        groupSlug === "algemeen" ? Promise.resolve(null) : fetchDashboard("algemeen").catch(() => null),
        fetchVoteGroups().catch(() => [])
      ]);
      if (destroyed) return;
      dashboard = dash;
      generalDash = gen || dash;
      groups = Array.isArray(grpList) ? grpList : (grpList.groups || []);
      renderView();
    } catch (err) {
      if (!destroyed) {
        document.getElementById("klasbordMount").innerHTML = `
          <div class="white-card">
            <h2 class="display" style="font-size:30px; margin:0 0 8px;">Klasbord niet gevonden</h2>
            <p style="color:var(--color-basic-5);">${escapeHtml(err.message)}</p>
            <a href="${withBase("/stem/algemeen/live")}" data-link class="btn-pill">Naar Algemeen Klasbord</a>
          </div>
        `;
      }
    }
  }

  await refresh();

  unsubscribeStream = subscribeVoteStream(groupSlug, () => {
    refresh();
  });

  if (bc) {
    bc.onmessage = (ev) => {
      if (ev.data && ev.data.type === "VOTE_UPDATED") {
        refresh();
      }
    };
  }

  return {
    destroy() {
      destroyed = true;
      if (typeof unsubscribeStream === "function") unsubscribeStream();
      if (bc) bc.close();
    }
  };
}
