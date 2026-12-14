import { THEMES } from "../../shared/schema.js";
import { fullUrl, withBase } from "../base-path.js";
import {
  fetchAdminSession,
  loginAdmin,
  logoutAdmin,
  fetchAdminOverview,
  runAdminPipeline,
  createAdminMilestone,
  updateAdminMilestone,
  deleteAdminMilestone,
  overrideAdminEvent,
  createAdminGroup,
  deleteAdminGroup
} from "../api.js";
import { escapeHtml, showToast } from "../components/layout.js";
import { downloadQrPosterPng } from "../components/qr-poster.js";

function fmtDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("nl-BE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function safeExternalUrl(url) {
  const trimmed = String(url || "").trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export async function renderAdminPage(mainEl) {
  let destroyed = false;
  let activeTab = "pipeline"; // pipeline | events | articles | milestones | groups
  let eventsSort = "fetched"; // fetched | occurred
  let articlesFilter = "";
  let overview = null;
  let lastPipelineSummary = null;

  mainEl.innerHTML = `
    <div id="adminMount" style="margin-top:24px;">
      <div class="white-card" style="text-align:center; padding:48px;">
        <span class="mono" style="color:var(--color-basic-5);">Beheerpaneel laden...</span>
      </div>
    </div>
  `;

  function renderLogin() {
    if (destroyed) return;
    document.getElementById("adminMount").innerHTML = `
      <div class="qr-shell" style="max-width:480px;">
        <div class="white-card" style="border-radius:32px; padding:32px;">
          <div class="section-eyebrow">Beveiligde Redactietoegang</div>
          <h1 class="display" style="font-size:36px; margin:4px 0 8px;">p-doom.be Beheer</h1>
          <p style="font-size:14px; color:var(--color-basic-5); margin:0 0 18px;">
            Meld je aan met het beheerderswachtwoord (<span class="mono">ADMIN_PASSWORD</span>) om nieuws op te halen, gebeurtenissen te corrigeren en mijlpalen of QR-groepen te beheren.
          </p>
          <form id="adminLoginForm" style="display:flex; flex-direction:column; gap:12px;">
            <div>
              <label for="adminPasswordInput" style="font-size:13px; font-weight:700; display:block; margin-bottom:4px;">Beheerderswachtwoord</label>
              <input id="adminPasswordInput" class="input-pill" type="password" autocomplete="current-password" placeholder="Voer wachtwoord in..." required />
            </div>
            <button type="submit" class="btn-pill" style="align-self:flex-start;">Inloggen</button>
          </form>
        </div>
      </div>
    `;

    document.getElementById("adminLoginForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pw = document.getElementById("adminPasswordInput").value;
      try {
        await loginAdmin(pw);
        showToast("Ingelogd in het beheerpaneel.");
        await loadOverview();
      } catch (err) {
        showToast(err.message || "Ongeldig wachtwoord.");
      }
    });
  }

  function openOverrideModal(ev) {
    const existing = document.getElementById("overrideModalBackdrop");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "overrideModalBackdrop";
    backdrop.className = "modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.innerHTML = `
      <div class="modal-card" style="max-width:560px;">
        <div class="modal-head">
          <h3 class="display" style="font-size:28px; margin:0;">Gebeurtenis handmatig corrigeren</h3>
          <button type="button" class="modal-close" data-ov-close aria-label="Sluiten">&times;</button>
        </div>
        <div style="font-weight:700; font-size:15px;">${escapeHtml(ev.title_nl)}</div>
        <p style="font-size:13px; color:var(--color-basic-5); margin:0;">
          Na opslaan krijgt deze gebeurtenis publiekelijk de audit-badge <span class="tag override">Handmatig gecorrigeerd</span>.
        </p>
        <form id="overrideForm" style="display:flex; flex-direction:column; gap:12px;">
          <div class="form-grid-4">
            <div>
              <label for="ovGov" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Gov (-2..2)</label>
              <input id="ovGov" class="input-pill mono" type="number" min="-2" max="2" step="1" value="${ev.gov_score}" required />
            </div>
            <div>
              <label for="ovZoo" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Zoo (-2..2)</label>
              <input id="ovZoo" class="input-pill mono" type="number" min="-2" max="2" step="1" value="${ev.zoo_score}" required />
            </div>
            <div>
              <label for="ovMier" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Mier (-2..2)</label>
              <input id="ovMier" class="input-pill mono" type="number" min="-2" max="2" step="1" value="${ev.mier_score}" required />
            </div>
            <div>
              <label for="ovDoom" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Doom (-2..2)</label>
              <input id="ovDoom" class="input-pill mono" type="number" min="-2" max="2" step="1" value="${ev.doom_score}" required />
            </div>
          </div>
          <div>
            <label for="ovNote" style="font-size:13px; font-weight:700; display:block; margin-bottom:4px;">Redactionele audit-notitie</label>
            <textarea id="ovNote" class="textarea-box" rows="3" placeholder="Waarom wijkt de redactie af van de 3-run LLM-mediaan?" required>${escapeHtml(ev.override_note || "")}</textarea>
          </div>
          <div style="display:flex; gap:10px; justify-content:flex-end;">
            <button type="button" class="btn-pill-outline" data-ov-close>Annuleren</button>
            <button type="submit" class="btn-pill">Opslaan als manual_override</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelectorAll("[data-ov-close]").forEach((b) => b.addEventListener("click", close));

    backdrop.querySelector("#overrideForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await overrideAdminEvent(ev.id, {
          gov_score: parseInt(backdrop.querySelector("#ovGov").value, 10),
          zoo_score: parseInt(backdrop.querySelector("#ovZoo").value, 10),
          mier_score: parseInt(backdrop.querySelector("#ovMier").value, 10),
          doom_score: parseInt(backdrop.querySelector("#ovDoom").value, 10),
          override_note: backdrop.querySelector("#ovNote").value.trim()
        });
        close();
        showToast("Gebeurtenis handmatig gecorrigeerd en snapshot herberekend.");
        await loadOverview();
      } catch (err) {
        showToast(err.message || "Override opslaan mislukt.");
      }
    });
  }

  function openMilestoneModal(existingMs = null) {
    const existing = document.getElementById("msModalBackdrop");
    if (existing) existing.remove();

    const isEdit = Boolean(existingMs);
    const backdrop = document.createElement("div");
    backdrop.id = "msModalBackdrop";
    backdrop.className = "modal-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.innerHTML = `
      <div class="modal-card" style="max-width:600px;">
        <div class="modal-head">
          <h3 class="display" style="font-size:28px; margin:0;">${isEdit ? "Mijlpaal bewerken" : "Nieuwe mijlpaal (Laag 1)"}</h3>
          <button type="button" class="modal-close" data-ms-close aria-label="Sluiten">&times;</button>
        </div>
        <form id="msForm" style="display:flex; flex-direction:column; gap:10px;">
          <div>
            <label for="msTitle" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Titel (NL)</label>
            <input id="msTitle" class="input-pill" type="text" value="${escapeHtml(existingMs?.title_nl || "")}" placeholder="bv. Dec 2026 · Internationaal Compute Verdrag" required />
          </div>
          <div class="form-grid-2-asym">
            <div>
              <label for="msTheme" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Thema</label>
              <select id="msTheme" class="pill-select">
                ${THEMES.map((t, idx) => `<option value="${idx + 1}" ${existingMs && Number(existingMs.theme_id) === idx + 1 ? "selected" : ""}>${escapeHtml(t.name)}</option>`).join("")}
              </select>
            </div>
            <div>
              <label for="msDate" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Datum (YYYY-MM-DD)</label>
              <input id="msDate" class="input-pill mono" type="date" value="${escapeHtml((existingMs?.occurred_on || "2026-12-12").slice(0, 10))}" required />
            </div>
          </div>
          <div class="form-grid-4">
            <div>
              <label for="msDGov" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">d_gov</label>
              <input id="msDGov" class="input-pill mono" type="number" min="-0.5" max="0.5" step="0.05" value="${existingMs?.d_gov ?? 0}" required />
            </div>
            <div>
              <label for="msDZoo" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">d_zoo</label>
              <input id="msDZoo" class="input-pill mono" type="number" min="-0.5" max="0.5" step="0.05" value="${existingMs?.d_zoo ?? 0}" required />
            </div>
            <div>
              <label for="msDMier" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">d_mier</label>
              <input id="msDMier" class="input-pill mono" type="number" min="-0.5" max="0.5" step="0.05" value="${existingMs?.d_mier ?? 0}" required />
            </div>
            <div>
              <label for="msDDoom" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">d_doom</label>
              <input id="msDDoom" class="input-pill mono" type="number" min="-0.5" max="0.5" step="0.05" value="${existingMs?.d_doom ?? 0}" required />
            </div>
          </div>
          <div>
            <label for="msDesc" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Toelichting</label>
            <textarea id="msDesc" class="textarea-box" rows="2" required>${escapeHtml(existingMs?.description_nl || "")}</textarea>
          </div>
          <div>
            <label for="msUrl" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Bron-URL (optioneel)</label>
            <input id="msUrl" class="input-pill" type="url" value="${escapeHtml(existingMs?.source_url || "")}" placeholder="https://..." />
          </div>
          <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:6px;">
            <button type="button" class="btn-pill-outline" data-ms-close>Annuleren</button>
            <button type="submit" class="btn-pill">${isEdit ? "Wijzigingen opslaan" : "Mijlpaal toevoegen"}</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelectorAll("[data-ms-close]").forEach((b) => b.addEventListener("click", close));

    backdrop.querySelector("#msForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title_nl = backdrop.querySelector("#msTitle").value.trim();
      const themeIdx = parseInt(backdrop.querySelector("#msTheme").value, 10);
      const slug = existingMs?.slug || `m-${backdrop.querySelector("#msDate").value}-${title_nl.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32)}`;
      const payload = {
        slug,
        title_nl,
        theme_id: themeIdx,
        occurred_on: backdrop.querySelector("#msDate").value,
        d_gov: parseFloat(backdrop.querySelector("#msDGov").value),
        d_zoo: parseFloat(backdrop.querySelector("#msDZoo").value),
        d_mier: parseFloat(backdrop.querySelector("#msDMier").value),
        d_doom: parseFloat(backdrop.querySelector("#msDDoom").value),
        description_nl: backdrop.querySelector("#msDesc").value.trim(),
        source_url: backdrop.querySelector("#msUrl").value.trim() || null,
        is_active: true
      };
      try {
        if (isEdit) {
          await updateAdminMilestone(existingMs.id, payload);
          showToast("Mijlpaal bijgewerkt.");
        } else {
          await createAdminMilestone(payload);
          showToast("Nieuwe mijlpaal opgeslagen.");
        }
        close();
        await loadOverview();
      } catch (err) {
        showToast(err.message || "Kon mijlpaal niet opslaan.");
      }
    });
  }

  function renderDashboard() {
    if (destroyed || !overview) return;
    const counts = overview.counts || {};
    const runs = overview.pipeline_runs || overview.pipelineRuns || [];
    const sources = overview.sources || [];
    const events = overview.events || [];
    const articles = overview.articles || [];
    const milestones = overview.milestones || [];
    const groups = overview.groups || [];
    const totalCost = overview.totalCostUsd ?? overview.total_cost_usd ?? 0;
    const sched = overview.schedulerStatus || {};

    let tabBody = "";

    if (activeTab === "pipeline") {
      tabBody = `
        <div class="white-card">
          <div class="section-eyebrow">Live Nieuws-pipeline (Fetch -> 72u Cluster -> 3x LLM -> FTS5)</div>
          <h2 class="display" style="font-size:28px; margin:4px 0 8px;">Haal live nieuws op</h2>
          <p style="font-size:13.5px; color:var(--color-basic-5); margin:0 0 14px;">
            Haal recente artikelen op via Google News RSS, arXiv cs.AI/cs.CY, Hacker News Algolia, The Guardian &amp; labs,
            cluster binnen 72u en classificeer met 3 onafhankelijke runs (OpenRouter, Gemini, OpenAI of Anthropic). Zonder API-sleutel wordt automatisch de deterministische simulator gebruikt.
          </p>

          <form id="adminRunPipelineForm" class="admin-pipeline-form">
            <div>
              <label for="plProvider" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">LLM Provider</label>
              <select id="plProvider" class="pill-select">
                <option value="auto">Auto (Env sleutels)</option>
                <option value="openrouter">OpenRouter</option>
                <option value="gemini">Gemini</option>
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="simulator">Simulator (offline)</option>
              </select>
            </div>
            <div>
              <label for="plQuery" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Thema / Zoekfilter (optioneel)</label>
              <input id="plQuery" class="input-pill" type="text" placeholder="bv. AI safety OR alignment OR compute" />
            </div>
            <div>
              <label for="plLimit" style="font-size:12px; font-weight:700; display:block; margin-bottom:4px;">Max artikelen</label>
              <input id="plLimit" class="input-pill mono" type="number" min="1" max="20" value="6" />
            </div>
            <button id="plRunBtn" type="submit" class="btn-pill">Haal live nieuws op</button>
          </form>

          <label style="display:inline-flex; align-items:center; gap:8px; margin-top:10px; font-size:13px; color:var(--color-basic-5); cursor:pointer;">
            <input id="plPresetFallback" type="checkbox" checked />
            <span>Gebruik ingebouwde demo-batch als live RSS/netwerk niet bereikbaar is</span>
          </label>

          ${lastPipelineSummary ? `
            <div class="gray-card" style="margin-top:14px; border-color:var(--color-green);">
              <strong>Laatste handmatige run:</strong>
              Provider <span class="mono">${escapeHtml(lastPipelineSummary.provider || "-")}</span> (${escapeHtml(lastPipelineSummary.model || "-")}) ·
              Opgehaald: <strong class="mono">${lastPipelineSummary.articles_fetched ?? 0}</strong> ·
              Gededupliceerd: <strong class="mono">${lastPipelineSummary.articles_deduped ?? 0}</strong> ·
              Nieuwe events: <strong class="mono">${lastPipelineSummary.events_created ?? 0}</strong> ·
              Bijgewerkt: <strong class="mono">${lastPipelineSummary.events_updated ?? 0}</strong> ·
              Kost: <strong class="mono">$${Number(lastPipelineSummary.total_cost_usd || 0).toFixed(4)}</strong>
              ${lastPipelineSummary.fallback_reason ? `<div style="font-size:12.5px; color:var(--color-amber-ink); margin-top:4px;">Fallback: ${escapeHtml(lastPipelineSummary.fallback_reason)}</div>` : ""}
            </div>
          ` : ""}
        </div>

        <div class="two-col" style="margin-top:18px;">
          <div class="white-card">
            <h3 class="display" style="font-size:24px; margin:0 0 8px;">Recente Pipeline Runs</h3>
            <div style="font-size:12.5px; color:var(--color-basic-5); margin-bottom:10px;">
              Scheduler: <strong>${sched.enabled ? "Actief (04:30 CET)" : "Uitgeschakeld"}</strong>
              ${sched.lastRunAt ? ` · Laatste dagelijkse run: ${escapeHtml(fmtDate(sched.lastRunAt))}` : ""}
            </div>
            <div class="table-scroll">
            <table>
              <thead><tr><th>Type / Model</th><th>Status</th><th>Artikelen / Events</th><th>Kost</th><th>Start</th></tr></thead>
              <tbody>
                ${runs.length === 0
                  ? `<tr><td colspan="5" style="color:var(--color-intro-label);">Nog geen runs geregistreerd.</td></tr>`
                  : runs.map((r) => {
                    let details = {};
                    try {
                      details = r.details_json ? JSON.parse(r.details_json) : {};
                    } catch {
                      details = {};
                    }
                    const providerModel = [details.provider, details.model].filter(Boolean).join(" · ");
                    return `
                    <tr>
                      <td>
                        <div class="mono">${escapeHtml(r.run_type)}</div>
                        ${providerModel ? `<div class="mono" style="font-size:11px; color:var(--color-basic-5);">${escapeHtml(providerModel)}</div>` : ""}
                        ${details.fallback_reason ? `<div style="font-size:11px; color:var(--color-amber-ink); margin-top:2px;">${escapeHtml(details.fallback_reason)}</div>` : ""}
                      </td>
                      <td><span class="badge-tag ${r.status === "completed" ? "badge-ok" : "badge-warn"}">${escapeHtml(r.status)}</span></td>
                      <td class="mono">${r.articles_fetched ?? 0} art -> ${r.events_created ?? 0} nieuw</td>
                      <td class="mono">$${Number(r.total_cost_usd || 0).toFixed(4)}</td>
                      <td class="mono" style="font-size:12px;">${escapeHtml(fmtDate(r.started_at))}</td>
                    </tr>
                  `;
                  }).join("")
                }
              </tbody>
            </table>
            </div>
          </div>

          <div class="white-card">
            <h3 class="display" style="font-size:24px; margin:0 0 8px;">Geconfigureerde Bronnen (${sources.length})</h3>
            <div class="table-scroll">
            <table>
              <thead><tr><th>Bron</th><th>Tier</th><th>Gewicht</th><th>Status</th></tr></thead>
              <tbody>
                ${sources.map((s) => `
                  <tr>
                    <td><strong>${escapeHtml(s.name)}</strong><div class="mono" style="font-size:11px; color:var(--color-basic-5);">${escapeHtml(s.type)}</div></td>
                    <td class="mono">${escapeHtml(s.tier)}</td>
                    <td class="mono">${Number(s.weight).toFixed(1)}</td>
                    <td><span class="badge-tag ${s.is_active ? "badge-ok" : "badge-err"}">${s.is_active ? "Actief" : "Uit"}</span></td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      `;
    } else if (activeTab === "events") {
      const sortedEvents = [...events].sort((a, b) => {
        const aTime = eventsSort === "fetched"
          ? Date.parse(a.fetched_at || a.occurred_at || 0)
          : Date.parse(a.occurred_at || 0);
        const bTime = eventsSort === "fetched"
          ? Date.parse(b.fetched_at || b.occurred_at || 0)
          : Date.parse(b.occurred_at || 0);
        const diff = (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
        return diff !== 0 ? diff : Number(b.id) - Number(a.id);
      });

      tabBody = `
        <div class="white-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap; margin-bottom:16px;">
            <div>
              <div class="section-eyebrow">Audit &amp; Handmatige Correcties</div>
              <h2 class="display" style="font-size:28px; margin:4px 0 0;">Gebeurtenissen (${sortedEvents.length})</h2>
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              <span style="font-size:12px; color:var(--color-basic-5); font-weight:700;">Sortering:</span>
              <button type="button" class="chip-btn ${eventsSort === "fetched" ? "active" : ""}" data-events-sort="fetched">Nieuwst opgehaald</button>
              <button type="button" class="chip-btn ${eventsSort === "occurred" ? "active" : ""}" data-events-sort="occurred">Publicatiedatum</button>
            </div>
          </div>
          <div class="table-scroll">
          <table>
            <thead>
              <tr><th>Gebeurtenis</th><th>Scores (G/Z/M/D)</th><th>Status</th><th>Actie</th></tr>
            </thead>
            <tbody>
              ${sortedEvents.map((ev) => `
                <tr>
                  <td>
                    <a href="${withBase("/gebeurtenis/" + encodeURIComponent(ev.slug))}" data-link style="font-weight:700;">${escapeHtml(ev.title_nl)}</a>
                    <div class="mono" style="font-size:11.5px; color:var(--color-basic-5); margin-top:2px;">
                      Opgehaald: ${escapeHtml(fmtDate(ev.fetched_at))} · Pub: ${escapeHtml(fmtDate(ev.occurred_at))} · Zekerheid ${Math.round(Number(ev.confidence || 0) * 100)}%
                    </div>
                    <div class="mono" style="font-size:11px; color:var(--color-basic-5); margin-top:2px;">
                      Model: ${escapeHtml(ev.model_id || "-")}${ev.is_live ? " · live" : " · seed"}
                    </div>
                  </td>
                  <td class="mono">${ev.gov_score} / ${ev.zoo_score} / ${ev.mier_score} / ${ev.doom_score}</td>
                  <td>
                    ${ev.status === "manual_override"
                      ? `<span class="tag override">Handmatig gecorrigeerd</span>`
                      : `<span class="badge-tag badge-ok">${escapeHtml(ev.status || "scored")}</span>`
                    }
                  </td>
                  <td>
                    <button type="button" class="chip-btn" data-admin-override="${ev.id}">Corrigeer</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
          </div>
        </div>
      `;
    } else if (activeTab === "articles") {
      const q = articlesFilter.trim().toLowerCase();
      const filteredArticles = q
        ? articles.filter((a) =>
            [a.title, a.publisher, a.source_category, a.event_title_nl, a.event_model_id, a.canonical_url]
              .some((v) => String(v || "").toLowerCase().includes(q))
          )
        : articles;

      tabBody = `
        <div class="white-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap; margin-bottom:16px;">
            <div>
              <div class="section-eyebrow">Bronartikelen &amp; Dedup-archief</div>
              <h2 class="display" style="font-size:28px; margin:4px 0 0;">Opgehaalde Artikelen (${filteredArticles.length}/${articles.length})</h2>
            </div>
            <div style="min-width:0; flex:1 1 240px; max-width:380px;">
              <input id="adminArticlesFilter" class="input-pill" type="search" value="${escapeHtml(articlesFilter)}" placeholder="Filter op titel, uitgever, tier of gebeurtenis..." />
            </div>
          </div>
          <div class="table-scroll">
          <table>
            <thead>
              <tr><th>Artikel &amp; Bron</th><th>Brontier</th><th>Gekoppelde gebeurtenis</th><th>Opgehaald / Gepubliceerd</th></tr>
            </thead>
            <tbody>
              ${filteredArticles.length === 0
                ? `<tr><td colspan="4" style="color:var(--color-intro-label);">Geen artikelen gevonden voor deze filter.</td></tr>`
                : filteredArticles.map((a) => {
                  const extUrl = safeExternalUrl(a.canonical_url);
                  let urlLabel = a.canonical_url || "";
                  try {
                    if (extUrl) {
                      const u = new URL(extUrl);
                      urlLabel = u.hostname.replace(/^www\./, "") + (u.pathname.length > 36 ? u.pathname.slice(0, 36) + "..." : u.pathname);
                    }
                  } catch {
                    urlLabel = String(a.canonical_url || "").slice(0, 56);
                  }
                  return `
                    <tr>
                      <td>
                        ${extUrl
                          ? `<a href="${escapeHtml(extUrl)}" target="_blank" rel="noopener noreferrer" style="font-weight:700;">${escapeHtml(a.title)}</a>`
                          : `<strong>${escapeHtml(a.title)}</strong>`
                        }
                        <div class="mono" style="font-size:11px; color:var(--color-basic-5); margin-top:2px;">
                          ${escapeHtml(a.publisher || "-")} · ${escapeHtml(urlLabel)}
                        </div>
                      </td>
                      <td class="mono" style="font-size:12px;">${escapeHtml(a.source_category || "-")}</td>
                      <td>
                        ${a.event_slug
                          ? `<a href="${withBase("/gebeurtenis/" + encodeURIComponent(a.event_slug))}" data-link style="font-weight:600;">${escapeHtml(a.event_title_nl || a.event_slug)}</a>
                             <div class="mono" style="font-size:11px; color:var(--color-basic-5); margin-top:2px;">${escapeHtml(a.event_model_id || "-")}</div>`
                          : `<span style="color:var(--color-basic-5);">Niet gekoppeld</span>`
                        }
                      </td>
                      <td class="mono" style="font-size:11.5px;">
                        <div><strong>Opgehaald:</strong> ${escapeHtml(fmtDate(a.fetched_at))}</div>
                        <div style="color:var(--color-basic-5); margin-top:2px;">Pub: ${escapeHtml(fmtDate(a.published_at))}</div>
                      </td>
                    </tr>
                  `;
                }).join("")
              }
            </tbody>
          </table>
          </div>
        </div>
      `;
    } else if (activeTab === "milestones") {
      tabBody = `
        <div class="white-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
            <div>
              <div class="section-eyebrow">Laag 1 Structurele Kantelpunten</div>
              <h2 class="display" style="font-size:28px; margin:4px 0 0;">Mijlpalen (${milestones.length})</h2>
            </div>
            <button id="adminAddMsBtn" type="button" class="btn-pill">+ Nieuwe mijlpaal</button>
          </div>
          <div class="table-scroll">
          <table>
            <thead>
              <tr><th>Datum</th><th>Titel</th><th>Deltas (G / Z / M / D)</th><th>Acties</th></tr>
            </thead>
            <tbody>
              ${milestones.map((m) => `
                <tr>
                  <td class="mono">${escapeHtml(m.occurred_on)}</td>
                  <td><strong>${escapeHtml(m.title_nl)}</strong><div style="font-size:12px; color:var(--color-basic-5);">${escapeHtml(m.description_nl)}</div></td>
                  <td class="mono">${Number(m.d_gov).toFixed(2)} / ${Number(m.d_zoo).toFixed(2)} / ${Number(m.d_mier).toFixed(2)} / ${Number(m.d_doom).toFixed(2)}</td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="chip-btn" data-ms-edit="${m.id}">Bewerk</button>
                    <button type="button" class="chip-btn" style="color:var(--color-accent-1);" data-ms-del="${m.id}">Verwijder</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
          </div>
        </div>
      `;
    } else if (activeTab === "groups") {
      tabBody = `
        <div class="two-col">
          <div class="white-card">
            <div class="section-eyebrow">VoteGroup Beheer</div>
            <h2 class="display" style="font-size:28px; margin:4px 0 12px;">Stemgroepen &amp; QR-posters (${groups.length})</h2>
            <div class="table-scroll">
            <table>
              <thead><tr><th>Groep</th><th>Prior N0</th><th>Acties</th></tr></thead>
              <tbody>
                ${groups.map((g) => {
                  const stemUrl = fullUrl(`/stem/${encodeURIComponent(g.slug)}`);
                  return `
                    <tr>
                      <td>
                        <strong>${escapeHtml(g.title)}</strong>
                        <div class="mono" style="font-size:11.5px; color:var(--color-basic-5);">/stem/${escapeHtml(g.slug)}</div>
                      </td>
                      <td class="mono">${g.prior_n0_override || 50}</td>
                      <td style="display:flex; gap:6px; flex-wrap:wrap;">
                        <a class="chip-btn" href="${withBase("/stem/" + encodeURIComponent(g.slug) + "/live")}" data-link style="text-decoration:none;">Klasbord</a>
                        <button type="button" class="chip-btn" data-grp-poster="${escapeHtml(g.slug)}" data-grp-title="${escapeHtml(g.title)}" data-grp-url="${escapeHtml(stemUrl)}">QR-poster PNG</button>
                        ${g.slug !== "algemeen" ? `<button type="button" class="chip-btn" style="color:var(--color-accent-1);" data-grp-del="${g.id}">Verwijder</button>` : ""}
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
            </div>
          </div>

          <div class="white-card">
            <div class="section-eyebrow">Nieuwe Campagne of Klas</div>
            <h3 class="display" style="font-size:26px; margin:4px 0 12px;">Maak stemgroep aan</h3>
            <form id="adminCreateGroupForm" style="display:flex; flex-direction:column; gap:10px;">
              <div>
                <label for="admGrpTitle" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Titel</label>
                <input id="admGrpTitle" class="input-pill" type="text" placeholder="bv. De Standaard Lezers" required />
              </div>
              <div class="form-grid-2-asym">
                <div>
                  <label for="admGrpSlug" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Slug (optioneel)</label>
                  <input id="admGrpSlug" class="input-pill mono" type="text" placeholder="bv. standaard-2026" />
                </div>
                <div>
                  <label for="admGrpN0" style="font-size:12.5px; font-weight:700; display:block; margin-bottom:4px;">Prior N0</label>
                  <input id="admGrpN0" class="input-pill mono" type="number" min="5" max="250" value="30" />
                </div>
              </div>
              <button type="submit" class="btn-pill" style="align-self:flex-start; margin-top:4px;">Groep aanmaken</button>
            </form>
          </div>
        </div>
      `;
    }

    document.getElementById("adminMount").innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
        <div>
          <div class="section-eyebrow">Redactie &amp; Pipeline Beheer</div>
          <h1 class="section-h2">Beheerpaneel · p-doom.be</h1>
        </div>
        <button id="adminLogoutBtn" type="button" class="btn-pill-outline">Uitloggen</button>
      </div>

      <div class="admin-stat-grid" style="margin-top:18px;">
        <div class="white-card" style="padding:18px 20px;">
          <div style="font-size:12px; color:var(--color-basic-5); font-weight:700;">Gebeurtenissen</div>
          <div class="display" style="font-size:40px; margin-top:2px;">${counts.events ?? events.length}</div>
        </div>
        <div class="white-card" style="padding:18px 20px;">
          <div style="font-size:12px; color:var(--color-basic-5); font-weight:700;">Artikelen</div>
          <div class="display" style="font-size:40px; margin-top:2px;">${counts.articles ?? "-"}</div>
        </div>
        <div class="white-card" style="padding:18px 20px;">
          <div style="font-size:12px; color:var(--color-basic-5); font-weight:700;">Mijlpalen (Laag 1)</div>
          <div class="display" style="font-size:40px; margin-top:2px;">${counts.milestones ?? milestones.length}</div>
        </div>
        <div class="white-card" style="padding:18px 20px;">
          <div style="font-size:12px; color:var(--color-basic-5); font-weight:700;">Totale LLM-kost</div>
          <div class="display" style="font-size:40px; color:var(--color-accent-1); margin-top:2px;">$${Number(totalCost).toFixed(4)}</div>
        </div>
      </div>

      <div class="admin-tabs">
        <button type="button" class="chip-btn ${activeTab === "pipeline" ? "active" : ""}" data-adm-tab="pipeline">Pipeline &amp; Bronnen</button>
        <button type="button" class="chip-btn ${activeTab === "events" ? "active" : ""}" data-adm-tab="events">Gebeurtenissen (Override)</button>
        <button type="button" class="chip-btn ${activeTab === "articles" ? "active" : ""}" data-adm-tab="articles">Artikelen (${counts.articles ?? articles.length})</button>
        <button type="button" class="chip-btn ${activeTab === "milestones" ? "active" : ""}" data-adm-tab="milestones">Mijlpalen (Laag 1)</button>
        <button type="button" class="chip-btn ${activeTab === "groups" ? "active" : ""}" data-adm-tab="groups">Stemgroepen &amp; QR</button>
      </div>

      ${tabBody}
    `;

    // Bind global admin controls
    document.getElementById("adminLogoutBtn")?.addEventListener("click", async () => {
      await logoutAdmin().catch(() => {});
      overview = null;
      showToast("Uitgelogd.");
      renderLogin();
    });

    document.querySelectorAll("[data-adm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.getAttribute("data-adm-tab");
        renderDashboard();
      });
    });

    // Pipeline form
    document.getElementById("adminRunPipelineForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("plRunBtn");
      btn.disabled = true;
      btn.textContent = "Bezig met ophalen & scoren...";
      try {
        const res = await runAdminPipeline({
          provider: document.getElementById("plProvider").value,
          themeQuery: document.getElementById("plQuery").value.trim(),
          limit: parseInt(document.getElementById("plLimit").value, 10) || 6,
          usePresetFallback: document.getElementById("plPresetFallback").checked
        });
        const summary = res?.run || res || {};
        lastPipelineSummary = summary;
        showToast(`Pipeline voltooid: ${summary.events_created ?? 0} nieuw, ${summary.events_updated ?? 0} bijgewerkt.`);
        await loadOverview();
      } catch (err) {
        showToast(err.message || "Pipeline uitvoeren mislukt.");
        btn.disabled = false;
        btn.textContent = "Haal live nieuws op";
      }
    });

    // Event sort & overrides
    document.querySelectorAll("[data-events-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        eventsSort = btn.getAttribute("data-events-sort") || "fetched";
        renderDashboard();
      });
    });

    document.getElementById("adminArticlesFilter")?.addEventListener("input", (e) => {
      articlesFilter = e.target.value;
      const pos = e.target.selectionStart ?? articlesFilter.length;
      renderDashboard();
      const inputEl = document.getElementById("adminArticlesFilter");
      if (inputEl) {
        inputEl.focus();
        inputEl.setSelectionRange(pos, pos);
      }
    });

    document.querySelectorAll("[data-admin-override]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.getAttribute("data-admin-override"));
        const ev = events.find((item) => Number(item.id) === id);
        if (ev) openOverrideModal(ev);
      });
    });

    // Milestones CRUD
    document.getElementById("adminAddMsBtn")?.addEventListener("click", () => openMilestoneModal(null));
    document.querySelectorAll("[data-ms-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.getAttribute("data-ms-edit"));
        const ms = milestones.find((m) => Number(m.id) === id);
        if (ms) openMilestoneModal(ms);
      });
    });
    document.querySelectorAll("[data-ms-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.getAttribute("data-ms-del"));
        try {
          await deleteAdminMilestone(id);
          showToast("Mijlpaal verwijderd.");
          await loadOverview();
        } catch (err) {
          showToast(err.message || "Verwijderen mislukt.");
        }
      });
    });

    // Groups CRUD + QR poster
    document.getElementById("adminCreateGroupForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await createAdminGroup({
          title: document.getElementById("admGrpTitle").value.trim(),
          slug: document.getElementById("admGrpSlug").value.trim() || undefined,
          priorN0Override: parseInt(document.getElementById("admGrpN0").value, 10) || 30
        });
        showToast("Stemgroep aangemaakt.");
        await loadOverview();
      } catch (err) {
        showToast(err.message || "Groep aanmaken mislukt.");
      }
    });

    document.querySelectorAll("[data-grp-poster]").forEach((btn) => {
      btn.addEventListener("click", () => {
        downloadQrPosterPng({
          slug: btn.getAttribute("data-grp-poster"),
          title: btn.getAttribute("data-grp-title"),
          url: btn.getAttribute("data-grp-url")
        });
      });
    });

    document.querySelectorAll("[data-grp-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-grp-del");
        try {
          await deleteAdminGroup(id);
          showToast("Stemgroep verwijderd.");
          await loadOverview();
        } catch (err) {
          showToast(err.message || "Verwijderen mislukt.");
        }
      });
    });
  }

  async function loadOverview() {
    try {
      const data = await fetchAdminOverview();
      if (destroyed) return;
      overview = data;
      renderDashboard();
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        renderLogin();
      } else {
        showToast(err.message || "Overzicht laden mislukt.");
      }
    }
  }

  try {
    const sess = await fetchAdminSession();
    if (destroyed) return { destroy() {} };
    if (sess && sess.authenticated) {
      await loadOverview();
    } else {
      renderLogin();
    }
  } catch {
    renderLogin();
  }

  return {
    destroy() {
      destroyed = true;
    }
  };
}
