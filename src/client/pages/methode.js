import { THEMES, SOURCE_WEIGHTS, SOURCE_LABELS } from "../../shared/schema.js";
import { MODEL, CURRENT_DRIVERS, computeCox } from "../../shared/risk-engine.js";
import { fetchDashboard, fetchBenchmarks } from "../api.js";
import { escapeHtml } from "../components/layout.js";

function fmtPct(val) {
  return `${(Number(val || 0) * 100).toFixed(1)}%`;
}

export async function renderMethodePage(mainEl, { appState }) {
  let destroyed = false;
  let liveDrivers = { ...CURRENT_DRIVERS };
  let benchmarks = [];
  let calibration = {
    totalItems: 180,
    itemsPerTheme: 20,
    humanRaters: 2,
    cohensKappa: 0.78,
    promptVersion: "v1.0",
    targetAgreementPct: 86.7,
    notes: "IJkset van 180 artikelen (20 per thema), dubbel menselijk gescoord voor validatie van LLM-promptversies."
  };

  try {
    const [dash, benchRes] = await Promise.all([
      fetchDashboard(appState.activeGroup || "algemeen"),
      fetchBenchmarks()
    ]);
    if (dash && dash.drivers) liveDrivers = dash.drivers;
    if (dash && dash.calibration) calibration = dash.calibration;
    if (benchRes && Array.isArray(benchRes.benchmarks)) benchmarks = benchRes.benchmarks;
    if (benchRes && benchRes.calibration) calibration = benchRes.calibration;
  } catch {
    // Fallback to shared baseline defaults if API is momentarily unavailable
  }

  if (destroyed) return { destroy() {} };

  const initialPreset = appState.methodePreset;
  appState.methodePreset = null;
  const startDrivers = initialPreset === "crisis"
    ? { gov: 0, zoo: 0, mier: 0, doom: 3 }
    : { ...liveDrivers };

  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:26px;">
      <div class="section-eyebrow">Over dit SyntraPXL-project &amp; het Competing-Risks Model</div>
      <h2 class="section-h2">Methode, Formules &amp; Interactieve Simulator</h2>
      <p style="max-width:860px; color:var(--color-basic-5); margin-top:8px;">
        <strong>p-doom.be</strong> wordt gebouwd door de cursisten van de opleiding <strong>Full stack &amp; AI automation developer</strong> van <strong>SyntraPXL</strong>.
        Het platform combineert dagelijkse geautomatiseerde AI-nieuwsanalyse (72u clustering + 3-run LLM-mediaan) met een wiskundig sluitend Cox Competing-Risks model en live Bayes-publiekspeiling.
      </p>

      <!-- Interactieve 4-Driver Simulator -->
      <div class="two-col" style="margin-top:20px;">
        <div class="white-card">
          <h3 class="display" style="font-size:26px; margin:0 0 14px;">Test de 4 driver z-scores (-3.5 tot +3.5)</h3>

          <div class="slider-row">
            <div class="slider-head">
              <span style="color:var(--color-green);">1A. Governance-rem (z_gov)</span>
              <span id="simValGov" class="mono">0.0</span>
            </div>
            <input id="simGov" type="range" min="-3.5" max="3.5" step="0.1" value="${startDrivers.gov}" />
          </div>

          <div class="slider-row">
            <div class="slider-head">
              <span style="color:var(--color-amber-ink);">1B. Kooi-druk (z_zoo)</span>
              <span id="simValZoo" class="mono">0.0</span>
            </div>
            <input id="simZoo" type="range" min="-3.5" max="3.5" step="0.1" value="${startDrivers.zoo}" />
          </div>

          <div class="slider-row">
            <div class="slider-head">
              <span style="color:var(--color-slate);">1C-M. Onverschilligheid (z_mier)</span>
              <span id="simValMier" class="mono">0.0</span>
            </div>
            <input id="simMier" type="range" min="-3.5" max="3.5" step="0.1" value="${startDrivers.mier}" />
          </div>

          <div class="slider-row">
            <div class="slider-head">
              <span style="color:var(--color-accent-1);">1C-D. Crash-druk (z_doom)</span>
              <span id="simValDoom" class="mono">0.0</span>
            </div>
            <input id="simDoom" type="range" min="-3.5" max="3.5" step="0.1" value="${startDrivers.doom}" />
          </div>

          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:14px;">
            <button class="chip-btn" data-sim-preset="baseline" type="button">Baseline (z = 0)</button>
            <button class="chip-btn" data-sim-preset="actueel" type="button">Actuele nieuwsstand</button>
            <button class="chip-btn" data-sim-preset="crisis" type="button">AI-2027 Race Ending</button>
            <button class="chip-btn" data-sim-preset="audit" type="button">AI-2027 Slowdown Ending</button>
          </div>
        </div>

        <div class="white-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
            <h3 class="display" style="font-size:26px; margin:0;">Live Simulator-uitkomst</h3>
            <span id="simGovPill" class="gov-pill gov-pill-light orange"></span>
          </div>

          <div class="sim-result-grid">
            <div class="sc-card" style="padding:14px 16px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-green);"></span>Menselijke Regie</div>
              <div id="simRegie" class="sc-pct sim-pct-value">35.0%</div>
            </div>
            <div class="sc-card" style="padding:14px 16px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-amber);"></span>p(zoo) - Kooi</div>
              <div id="simZooPct" class="sc-pct sim-pct-value">22.0%</div>
            </div>
            <div class="sc-card" style="padding:14px 16px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-slate);"></span>De Mierenhoop</div>
              <div id="simMierPct" class="sc-pct sim-pct-value">18.0%</div>
            </div>
            <div class="sc-card" style="padding:14px 16px;">
              <div class="sc-badge"><span class="dot" style="background:var(--color-accent-1);"></span>p(doom) - Crash</div>
              <div id="simDoomPct" class="sc-pct sim-pct-value">25.0%</div>
            </div>
          </div>

          <div class="mono" style="margin-top:16px; font-size:13px; color:var(--color-basic-5); line-height:1.7;">
            Kolmogorov-som: <strong id="simSum" style="color:var(--color-basic-2);">100.00%</strong> ·
            Aftelklok T50: <strong id="simT50" style="color:var(--color-accent-1);">6.6 jaar</strong><br />
            5j p(doom): <strong id="simP5Doom">15.7%</strong> ·
            5j p(zoo): <strong id="simP5Zoo">13.8%</strong> ·
            90%-venster: <strong id="simWindow">0.5j - 29j</strong>
          </div>
        </div>
      </div>

      <!-- Formules: Competing-Risks + Bayes -->
      <div class="two-col" style="margin-top:20px;">
        <div class="white-card">
          <div class="section-eyebrow">Wiskunde · Sectie 5 &amp; 6</div>
          <h3 class="display" style="font-size:24px; margin:4px 0 10px;">Cox Competing-Risks + Stoplicht</h3>
          <div class="formula-box">H = ${MODEL.horizonYears} jaar (2026 - 2036), P_0(regie) = 0.35
Lambda_0 = -ln(0.35) / 10 = 0.104982 / jaar (T50 = 6.60j)
lambda_k(t) = lambda_0,k * exp(0.25 * z_k - 0.20 * z_gov)  [k in {zoo, mier, doom}]
Lambda(t) = lambda_zoo(t) + lambda_mier(t) + lambda_doom(t)

P(regie, 10j) = exp(-Lambda(t) * 10)
P(k, 10j)     = (lambda_k(t) / Lambda(t)) * (1 - exp(-Lambda(t) * 10))
Kolmogorov:   P(regie) + P(zoo) + P(mier) + P(doom) === 1.0000

Aftelklok:    T50 = ln(2) / Lambda(t)
Stoplicht 5j: ROOD (P_5j(doom) >= 20% of T50 < 5.0j),
              ORANJE (P_5j(doom) >= 10% of P_5j(zoo) >= 12%), anders GROEN</div>
        </div>

        <div class="white-card">
          <div class="section-eyebrow">Publiekspeiling · Sectie 7</div>
          <h3 class="display" style="font-size:24px; margin:4px 0 10px;">Beta-Binomial + Conditionele Dirichlet</h3>
          <div class="formula-box">Prior-gewicht N_0 = ${MODEL.priorN0} (of groeps-override)
P_post(doom) = (N_0 * P_model(doom) + n_ja) / (N_0 + n_ja + n_nee)
P_post(niet_doom) = 1 - P_post(doom)

Voor k in {regie, zoo, mier}:
M_0 = N_0 * (1 - P_model(doom)),  m_tot = m_regie + m_zoo + m_mier
P_post(k) = P_post(niet_doom) * (N_0 * P_model(k) + m_k) / (M_0 + m_tot)

90% Beta-BI: exacte 5e & 95e percentielen via bisectie op I_x(alpha, beta)</div>
        </div>
      </div>

      <!-- 5-tier bronweging + 180-item IJkset -->
      <div class="two-col" style="margin-top:20px;">
        <div class="white-card">
          <div class="section-eyebrow">Audit · Sectie 4.3</div>
          <h3 class="display" style="font-size:24px; margin:4px 0 8px;">Vaste 5-tier bronweging</h3>
          <div class="table-scroll">
          <table>
            <thead>
              <tr><th>Tier</th><th>Label</th><th>Voorbeelden</th><th>Gewicht</th></tr>
            </thead>
            <tbody>
              ${Object.keys(SOURCE_WEIGHTS).map((key) => {
                const examples = {
                  official_policy: "EU AI Act, UK AISI, NIST",
                  research: "arXiv preprints, GovAI, Epoch AI",
                  quality_press: "Financial Times, De Tijd, De Standaard, Reuters",
                  newsletter_blog: "Zvi Mowshowitz, CAIS, OpenAI / DeepMind blog",
                  social_media: "Hacker News, geverifieerde onderzoekers"
                }[key] || "";
                return `
                  <tr>
                    <td class="mono">${escapeHtml(key)}</td>
                    <td><strong>${escapeHtml(SOURCE_LABELS[key] || key)}</strong></td>
                    <td>${escapeHtml(examples)}</td>
                    <td class="mono"><strong>${Number(SOURCE_WEIGHTS[key]).toFixed(1)}</strong></td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
          </div>
        </div>

        <div class="white-card">
          <div class="section-eyebrow">Kwaliteitsborging · Sectie 9</div>
          <h3 class="display" style="font-size:24px; margin:4px 0 8px;">180-artikel IJkset &amp; Kalibratie</h3>
          <p style="font-size:14px; color:var(--color-basic-5); margin:0 0 14px;">
            ${escapeHtml(calibration.notes)}
          </p>
          <div class="cal-metric-grid">
            <div class="gray-card" style="padding:14px;">
              <div style="font-size:12px; color:var(--color-basic-5);">Totaal ijk-items</div>
              <div class="display cal-metric-val">${calibration.totalItems} (${calibration.itemsPerTheme}/thema)</div>
            </div>
            <div class="gray-card" style="padding:14px;">
              <div style="font-size:12px; color:var(--color-basic-5);">Inter-rater Cohen's kappa</div>
              <div class="display cal-metric-val" style="color:var(--color-green);">${Number(calibration.cohensKappa).toFixed(2)}</div>
            </div>
            <div class="gray-card" style="padding:14px;">
              <div style="font-size:12px; color:var(--color-basic-5);">Promptversie</div>
              <div class="display cal-metric-val">${escapeHtml(calibration.promptVersion)}</div>
            </div>
            <div class="gray-card" style="padding:14px;">
              <div style="font-size:12px; color:var(--color-basic-5);">Doel-overeenstemming</div>
              <div class="display cal-metric-val">${Number(calibration.targetAgreementPct).toFixed(1)}%</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Externe Benchmarks (niet als nieuwsinput) -->
      <div class="white-card" style="margin-top:20px;">
        <div class="section-eyebrow">Externe Referenties (nooit als nieuwsinput gebruikt)</div>
        <h3 class="display" style="font-size:26px; margin:4px 0 10px;">Externe Benchmarks: Metaculus, Polymarket &amp; AI-2027</h3>
        <div class="table-scroll">
        <table>
          <thead>
            <tr><th>Bron</th><th>Maatstaf</th><th>p(doom) / Jaar</th><th>Toelichting</th></tr>
          </thead>
          <tbody>
            ${benchmarks.map((b) => `
              <tr>
                <td>
                  <a href="${escapeHtml(b.source_url)}" target="_blank" rel="noopener noreferrer" style="font-weight:700; color:var(--color-accent-2);">
                    ${escapeHtml(b.name)} &#8599;
                  </a>
                </td>
                <td>${escapeHtml(b.metric_label)}</td>
                <td class="mono">
                  ${b.p_doom_pct != null ? `${Number(b.p_doom_pct).toFixed(1)}%` : "n.v.t."} · ca. ${b.median_year || "-"}
                </td>
                <td style="font-size:13px; color:var(--color-basic-5);">${escapeHtml(b.horizon_note)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
        </div>
      </div>

      <!-- 9 Thema's overzicht -->
      <div class="white-card" style="margin-top:20px;">
        <div class="section-eyebrow">Taxonomie · 1 Hoofdthema per gebeurtenis</div>
        <h3 class="display" style="font-size:26px; margin:4px 0 10px;">De 9 vaste AI-risicothema's</h3>
        <div class="table-scroll">
        <table>
          <thead>
            <tr><th>Slug</th><th>Naam</th><th>Primaire drivers</th><th>Omschrijving</th></tr>
          </thead>
          <tbody>
            ${THEMES.map((t) => `
              <tr>
                <td class="mono">${escapeHtml(t.id)}</td>
                <td><strong>${escapeHtml(t.name)}</strong></td>
                <td class="mono">${escapeHtml(t.primary_drivers.join(", "))}</td>
                <td style="font-size:13px; color:var(--color-basic-5);">${escapeHtml(t.description_nl)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  `;

  function updateSimulator() {
    const z = {
      gov: parseFloat(document.getElementById("simGov").value),
      zoo: parseFloat(document.getElementById("simZoo").value),
      mier: parseFloat(document.getElementById("simMier").value),
      doom: parseFloat(document.getElementById("simDoom").value)
    };

    document.getElementById("simValGov").textContent = (z.gov >= 0 ? "+" : "") + z.gov.toFixed(1);
    document.getElementById("simValZoo").textContent = (z.zoo >= 0 ? "+" : "") + z.zoo.toFixed(1);
    document.getElementById("simValMier").textContent = (z.mier >= 0 ? "+" : "") + z.mier.toFixed(1);
    document.getElementById("simValDoom").textContent = (z.doom >= 0 ? "+" : "") + z.doom.toFixed(1);

    const res = computeCox(z);
    document.getElementById("simRegie").textContent = fmtPct(res.probs.regie);
    document.getElementById("simZooPct").textContent = fmtPct(res.probs.zoo);
    document.getElementById("simMierPct").textContent = fmtPct(res.probs.mier);
    document.getElementById("simDoomPct").textContent = fmtPct(res.probs.doom);

    const sum = res.probs.regie + res.probs.zoo + res.probs.mier + res.probs.doom;
    document.getElementById("simSum").textContent = `${(sum * 100).toFixed(2)}%`;
    document.getElementById("simT50").textContent = `${res.t50.toFixed(1)} jaar`;
    document.getElementById("simP5Doom").textContent = fmtPct(res.p5Doom);
    document.getElementById("simP5Zoo").textContent = fmtPct(res.p5Zoo);
    document.getElementById("simWindow").textContent = `${res.t05.toFixed(1)}j - ${Math.round(res.t95)}j`;

    const pill = document.getElementById("simGovPill");
    const dotColors = { green: "#009B48", orange: "#FBBA00", red: "#FF3521" };
    pill.className = `gov-pill gov-pill-light ${res.govLevel.code}`;
    pill.innerHTML = `<span class="dot" style="background:${dotColors[res.govLevel.code]};"></span><span>${escapeHtml(res.govLevel.label)}</span>`;
  }

  ["simGov", "simZoo", "simMier", "simDoom"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", updateSimulator);
  });

  mainEl.querySelectorAll("[data-sim-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.getAttribute("data-sim-preset");
      const presets = {
        baseline: { gov: 0, zoo: 0, mier: 0, doom: 0 },
        actueel: { ...liveDrivers },
        crisis: { gov: 0, zoo: 0, mier: 0, doom: 3 },
        audit: { gov: 3, zoo: -2, mier: -2, doom: -2 }
      };
      const vals = presets[p] || presets.baseline;
      document.getElementById("simGov").value = vals.gov;
      document.getElementById("simZoo").value = vals.zoo;
      document.getElementById("simMier").value = vals.mier;
      document.getElementById("simDoom").value = vals.doom;
      updateSimulator();
    });
  });

  updateSimulator();

  return {
    destroy() {
      destroyed = true;
    }
  };
}
