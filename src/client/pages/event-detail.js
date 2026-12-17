import { SOURCE_LABELS } from "../../shared/schema.js";
import { withBase } from "../base-path.js";
import { fetchEventDetail } from "../api.js";
import { escapeHtml } from "../components/layout.js";

function fmtDate(iso) {
  if (!iso) return "";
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

function parseRunJson(rawJson) {
  if (!rawJson) return {};
  if (typeof rawJson === "object") return rawJson;
  try {
    return JSON.parse(rawJson);
  } catch {
    return {};
  }
}

export async function renderEventDetailPage(mainEl, { params }) {
  const slug = params && params.slug ? params.slug : "";
  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:26px;">
      <div class="white-card" style="text-align:center; padding:42px;">
        <span class="mono" style="color:var(--color-basic-5);">Gebeurtenisdossier laden...</span>
      </div>
    </div>
  `;

  let detail;
  try {
    detail = await fetchEventDetail(slug);
  } catch (err) {
    mainEl.innerHTML = `
      <div class="section-block" style="margin-top:26px;">
        <div class="white-card">
          <h2 class="display" style="font-size:32px; margin:0 0 8px;">Gebeurtenis niet gevonden</h2>
          <p style="color:var(--color-basic-5);">${escapeHtml(err.message)}</p>
          <a href="${withBase("/cijfers")}" data-link class="btn-pill">Terug naar alle cijfers</a>
        </div>
      </div>
    `;
    return { destroy() {} };
  }

  const ev = detail.event || detail;
  if (typeof document !== "undefined" && ev.title_nl) {
    document.title = `${ev.title_nl} · p-doom.be`;
  }
  const articles = Array.isArray(detail.articles) ? detail.articles : [];
  const assessments = Array.isArray(detail.assessments) ? [...detail.assessments].sort((a, b) => a.run_index - b.run_index) : [];

  const confPct = Math.round(Number(ev.confidence || 0) * 100);
  const tierLabel = SOURCE_LABELS[ev.source_tier] || ev.source_tier || "Bron";
  const isOverridden = ev.status === "manual_override";

  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:24px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
        <a href="${withBase("/cijfers")}" data-link class="btn-pill-outline">&larr; Terug naar alle cijfers</a>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <a href="${withBase("/motorkap?focus=" + encodeURIComponent(ev.slug))}" data-link class="btn-pill-dark desktop-only-3d">Bekijk in 3D Motorkap</a>
        </div>
      </div>

      <div class="white-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div class="tag-row">
            <span class="tag" style="background:var(--color-basic-3); color:#FFFFFF;">${escapeHtml(ev.theme_name || ev.theme_slug)}</span>
            <span class="tag muted mono">${escapeHtml(fmtDate(ev.occurred_at))}</span>
            <span class="tag muted mono">${escapeHtml(tierLabel)} · w=${Number(ev.max_source_weight || 0.5).toFixed(2)}</span>
            ${isOverridden ? `<span class="tag override">Handmatig gecorrigeerd</span>` : ""}
          </div>
          <span class="mono" style="font-size:12px; color:var(--color-basic-5);">
            Model: ${escapeHtml(ev.model_id || "seed-simulator")} · Prompt ${escapeHtml(ev.prompt_version || "v1.0")}
          </span>
        </div>

        <h1 class="display event-detail-headline">
          ${escapeHtml(ev.title_nl)}
        </h1>

        <p style="font-size:16px; color:var(--color-basic-4); margin:0 0 16px; line-height:1.6;">
          ${escapeHtml(ev.summary_nl || ev.rationale_nl)}
        </p>

        <div class="gray-card" style="margin-bottom:16px;">
          <div style="font-size:12px; font-weight:900; text-transform:uppercase; color:var(--color-basic-5); margin-bottom:6px;">
            Geaggregeerde Mediaan-scores &amp; Motivering
          </div>
          <div class="tag-row" style="margin-bottom:10px;">
            <span class="tag gov">Gov ${ev.gov_score > 0 ? "+" : ""}${ev.gov_score}</span>
            <span class="tag zoo">Zoo ${ev.zoo_score > 0 ? "+" : ""}${ev.zoo_score}</span>
            <span class="tag mier">Mier ${ev.mier_score > 0 ? "+" : ""}${ev.mier_score}</span>
            <span class="tag doom">Doom ${ev.doom_score > 0 ? "+" : ""}${ev.doom_score}</span>
          </div>
          <p style="margin:0; font-size:14.5px; color:var(--color-basic-2);">${escapeHtml(ev.rationale_nl)}</p>
          ${isOverridden && ev.override_note ? `
            <div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--color-basic-6); font-size:13px; color:#7C5800;">
              <strong>Redactie audit-notitie:</strong> ${escapeHtml(ev.override_note)}
            </div>
          ` : ""}
        </div>

        <!-- Confidence Agreement Bar -->
        <div>
          <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:6px;">
            <strong>Overeenstemming tussen 3 onafhankelijke LLM-runs</strong>
            <span class="mono"><strong>${Number(ev.confidence || 0).toFixed(2)}</strong> (${confPct}%)</span>
          </div>
          <div class="confidence-track">
            <div class="confidence-fill" style="width:${Math.max(10, Math.min(100, confPct))}%; background:${confPct >= 90 ? "var(--color-green)" : confPct >= 60 ? "var(--color-amber)" : "var(--color-accent-1)"};"></div>
          </div>
        </div>
      </div>

      <!-- Alle 3 LLM-runs naast elkaar -->
      <div class="white-card" style="margin-top:20px;">
        <div class="section-eyebrow">Volledige LLM-transparantie (3x JSON-schema run)</div>
        <h2 class="display" style="font-size:28px; margin:4px 0 4px;">Drie onafhankelijke beoordelingen naast elkaar</h2>
        <div class="runs-grid">
          ${assessments.length === 0
            ? `<div style="color:var(--color-intro-label);">Geen afzonderlijke runs opgeslagen.</div>`
            : assessments.map((run) => {
                const raw = parseRunJson(run.raw_json);
                const rationale = raw.rationale || raw.rationale_nl || ev.rationale_nl;
                return `
                  <div class="run-card">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                      <strong class="display" style="font-size:22px;">Run #${run.run_index}</strong>
                      <span class="mono" style="font-size:11.5px; color:var(--color-basic-5);">
                        $${Number(run.cost_usd || 0).toFixed(4)}
                      </span>
                    </div>
                    <div class="mono" style="font-size:11.5px; color:var(--color-basic-5);">
                      ${escapeHtml(run.model_id)} · ${escapeHtml(run.prompt_version)}
                    </div>
                    <div class="tag-row">
                      <span class="tag gov">Gov ${run.gov_score > 0 ? "+" : ""}${run.gov_score}</span>
                      <span class="tag zoo">Zoo ${run.zoo_score > 0 ? "+" : ""}${run.zoo_score}</span>
                      <span class="tag mier">Mier ${run.mier_score > 0 ? "+" : ""}${run.mier_score}</span>
                      <span class="tag doom">Doom ${run.doom_score > 0 ? "+" : ""}${run.doom_score}</span>
                    </div>
                    <p style="margin:0; font-size:13.5px; color:var(--color-basic-4); line-height:1.5;">
                      ${escapeHtml(rationale)}
                    </p>
                  </div>
                `;
              }).join("")
          }
        </div>
      </div>

      <!-- Geclusterde Bronartikelen (72u) -->
      <div class="white-card" style="margin-top:20px;">
        <div class="section-eyebrow">72u Embedding-clustering · Brongewichten</div>
        <h2 class="display" style="font-size:28px; margin:4px 0 12px;">Samengevoegde bronartikelen (${articles.length})</h2>
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${articles.length === 0
            ? `<div style="color:var(--color-intro-label);">Geen gekoppelde artikelen gevonden.</div>`
            : articles.map((a) => {
                const catLabel = SOURCE_LABELS[a.source_category] || a.source_category || "Bron";
                return `
                  <div class="gray-card" style="padding:14px 16px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                      <a href="${escapeHtml(a.canonical_url)}" target="_blank" rel="noopener noreferrer" style="font-weight:700; font-size:15px; color:var(--color-basic-2);">
                        ${escapeHtml(a.title)} &#8599;
                      </a>
                      <span class="tag muted mono">${escapeHtml(catLabel)}</span>
                    </div>
                    <div class="mono" style="font-size:12px; color:var(--color-basic-5); margin-top:4px;">
                      ${escapeHtml(a.publisher || "Onbekende uitgever")} · ${escapeHtml(fmtDate(a.published_at))}
                    </div>
                    ${a.summary ? `<p style="margin:8px 0 0; font-size:13.5px; color:var(--color-basic-4);">${escapeHtml(a.summary)}</p>` : ""}
                  </div>
                `;
              }).join("")
          }
        </div>
      </div>
    </div>
  `;

  return { destroy() {} };
}
