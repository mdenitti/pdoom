import { withBase } from "../base-path.js";
import { escapeHtml } from "../components/layout.js";

const ORIGIN = typeof window !== "undefined" && window.location?.origin
  ? window.location.origin
  : "https://p-doom.be";

const ENDPOINTS = [
  {
    id: "index",
    method: "GET",
    path: "/api/v1/index",
    title: "Kerncijfers (compact)",
    description: "Lichtgewicht JSON-samenvatting met het actuele p(doom)-percentage, de vier scenario's op 10 jaar, T50-kantelpunt, governance-stoplicht en tellingen.",
    params: "Optioneel: ?group=algemeen (slug van een stemgroep).",
    curl: `curl -s ${ORIGIN}/api/v1/index | jq`
  },
  {
    id: "dashboard",
    method: "GET",
    path: "/api/v1/dashboard",
    title: "Volledig dashboard",
    description: "De volledige live toestand van de index: nieuwsmodel (Cox), publiekspeiling (Bayes-update), 9 risicothema's, driver-krachten en kalibratiesamenvatting.",
    params: "Optioneel: ?group=algemeen",
    curl: `curl -s "${ORIGIN}/api/v1/dashboard?group=algemeen"`
  },
  {
    id: "events",
    method: "GET",
    path: "/api/v1/events",
    title: "Geclusterde gebeurtenissen",
    description: "Doorzoek en filter geverifieerde AI-gebeurtenissen op trefwoord, thema, driver, periode of brontier.",
    params: "Optioneel: ?q=&theme=&driver=doom&period=30d&tier=1&limit=20",
    curl: `curl -s "${ORIGIN}/api/v1/events?limit=10"`
  },
  {
    id: "event-detail",
    method: "GET",
    path: "/api/v1/events/:slug",
    title: "Gebeurtenisdossier",
    description: "Haalt 1 specifieke gebeurtenis op inclusief alle gekoppelde bronartikelen en de 3 onafhankelijke LLM-beoordelingen met rationale.",
    params: "Padparameter: :slug of numerieke event-id.",
    curl: `curl -s ${ORIGIN}/api/v1/events/1`
  },
  {
    id: "timeline",
    method: "GET",
    path: "/api/v1/timeline",
    title: "Historisch verloop & mijlpalen",
    description: "Dagelijkse indexsnapshots en actieve structurele mijlpalen (sinds 2023 of het voorbije jaar).",
    params: "Optioneel: ?range=all of ?range=1y",
    curl: `curl -s "${ORIGIN}/api/v1/timeline?range=1y"`
  },
  {
    id: "benchmarks",
    method: "GET",
    path: "/api/v1/benchmarks",
    title: "Externe benchmarks",
    description: "Vergelijking met externe AI-risicorapporten en onderzoekerschattingen, inclusief modelkalibratie.",
    params: "Geen verplichte parameters.",
    curl: `curl -s ${ORIGIN}/api/v1/benchmarks`
  },
  {
    id: "motorkap",
    method: "GET",
    path: "/api/v1/motorkap",
    title: "3D Motorkap-data",
    description: "Themaheuvels, driver-krachten en gebeurtenisbakens die de 3D-visualisatie aansturen.",
    params: "Optioneel: ?group=algemeen&mode=news (of mode=bayes)",
    curl: `curl -s "${ORIGIN}/api/v1/motorkap?mode=news"`
  },
  {
    id: "health",
    method: "GET",
    path: "/api/v1/health",
    title: "Status & gezondheid",
    description: "Eenvoudige uptime- en zoekmodustest voor monitoring.",
    params: "Geen parameters.",
    curl: `curl -s ${ORIGIN}/api/v1/health`
  }
];

export async function renderApiPage(container, { showToast } = {}) {
  const baseBadgeUrl = `${ORIGIN}${withBase("/badge.svg")}`;
  const darkBadgeUrl = `${baseBadgeUrl}?style=dark`;
  const markdownSnippet = `[![p(doom)](${baseBadgeUrl})](${ORIGIN}/)`;
  const htmlSnippet = `<a href="${ORIGIN}/"><img src="${baseBadgeUrl}" alt="p(doom) AI Risico-index" height="24"></a>`;

  container.innerHTML = `
    <div style="max-width:960px; margin:0 auto; padding:32px 0 64px;">
      <section style="margin-bottom:32px;">
        <div class="mono" style="font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:var(--color-accent-1); margin-bottom:8px;">
          Open Data · JSON API &amp; Badge
        </div>
        <h1 class="display" style="font-size:clamp(34px, 4.4vw, 52px); line-height:1.04; margin:0 0 14px; color:var(--color-basic-2);">
          API &amp; Embeddable Badge
        </h1>
        <p style="font-size:16.5px; line-height:1.65; color:var(--color-basic-4); margin:0 0 16px; max-width:740px;">
          Gebruik de live cijfers van <strong>p-doom.be</strong> rechtstreeks in je eigen scripts, dashboards, cursistenprojecten of notebooks. Alle publieke lees-endpoints zijn gratis, vereisen geen API-key en sturen CORS-headers (<code class="mono">Access-Control-Allow-Origin: *</code>) mee.
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:12px; align-items:center;">
          <a class="btn-pill" href="#live-test" id="jumpLiveTestBtn">Live testen</a>
          <a class="btn-pill-outline" href="${withBase("/methode")}" data-link>Bekijk wiskunde &amp; methode</a>
        </div>
      </section>

      <section id="live-test" style="background:var(--color-gray-light); border:1px solid var(--color-basic-6); border-radius:8px; padding:22px; margin-bottom:32px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
          <div>
            <div class="mono" style="font-size:12px; font-weight:700; color:var(--color-basic-5);">LIVE RESPONSE PREVIEW</div>
            <div class="mono" style="font-size:14px; font-weight:700; color:var(--color-basic-2);">GET ${escapeHtml(withBase("/api/v1/index"))}</div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-pill-outline" id="refreshApiPreviewBtn" style="padding:6px 14px; font-size:13px;">Vernieuwen</button>
            <button type="button" class="btn-pill-outline" id="copyApiPreviewBtn" style="padding:6px 14px; font-size:13px;">Kopieer JSON</button>
          </div>
        </div>
        <pre id="apiLivePreview" class="mono" style="margin:0; padding:16px; background:var(--color-shark); color:#FFFFFF; border-radius:6px; font-size:12.5px; line-height:1.55; overflow-x:auto; max-height:360px;">Laden van live indexdata...</pre>
      </section>

      <section style="margin-bottom:36px;">
        <h2 class="display" style="font-size:28px; margin:0 0 16px;">Publieke Endpoints</h2>
        <div style="display:grid; gap:16px;">
          ${ENDPOINTS.map((ep) => `
            <article style="background:var(--color-basic-1); border:1px solid var(--color-basic-6); border-radius:8px; padding:20px;">
              <div style="display:flex; justify-content:space-between; align-items:baseline; gap:12px; flex-wrap:wrap; margin-bottom:8px;">
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                  <span class="mono" style="background:var(--color-basic-3); color:#FFFFFF; font-size:11px; font-weight:700; padding:3px 8px; border-radius:4px;">${escapeHtml(ep.method)}</span>
                  <code class="mono" style="font-size:14.5px; font-weight:700; color:var(--color-basic-2);">${escapeHtml(ep.path)}</code>
                </div>
                <span style="font-size:13px; font-weight:700; color:var(--color-basic-5);">${escapeHtml(ep.title)}</span>
              </div>
              <p style="margin:0 0 10px; font-size:14.5px; line-height:1.6; color:var(--color-basic-4);">${escapeHtml(ep.description)}</p>
              <div style="font-size:13px; color:var(--color-basic-5); margin-bottom:10px;">
                <strong>Parameters:</strong> ${escapeHtml(ep.params)}
              </div>
              <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:var(--color-gray-light); border:1px solid var(--color-basic-6); border-radius:6px; padding:10px 12px;">
                <code class="mono" style="font-size:12.5px; color:var(--color-basic-2); overflow-x:auto; white-space:nowrap;">${escapeHtml(ep.curl)}</code>
                <button type="button" class="btn-pill-outline copy-cmd-btn" data-copy="${escapeHtml(ep.curl)}" style="padding:4px 10px; font-size:12px; flex-shrink:0;">Kopieer</button>
              </div>
            </article>
          `).join("")}
        </div>
      </section>

      <section style="margin-bottom:36px;">
        <h2 class="display" style="font-size:28px; margin:0 0 12px;">Belangrijkste velden</h2>
        <div style="background:var(--color-basic-1); border:1px solid var(--color-basic-6); border-radius:8px; padding:20px;">
          <ul style="margin:0; padding-left:20px; display:grid; gap:10px; font-size:14.5px; line-height:1.6; color:var(--color-basic-4);">
            <li><code class="mono">p_doom_pct</code>, <code class="mono">p_zoo_pct</code>, <code class="mono">p_mier_pct</code>, <code class="mono">p_regie_pct</code>: de vier onderling uitsluitende 10-jaarskansen (tellen exact op tot 100.0%).</li>
            <li><code class="mono">probs</code>: dezelfde kansverdeling als decimale waarden tussen 0 en 1.</li>
            <li><code class="mono">t50_years</code>: het mediane kantelpunt (in jaren) waarop de kans op verlies van menselijke regie 50% bereikt bij het huidige risicotempo.</li>
            <li><code class="mono">governance_level</code>: huidig stoplichtniveau (<code class="mono">GROEN</code>, <code class="mono">ORANJE</code> of <code class="mono">ROOD</code>).</li>
            <li><code class="mono">drivers</code>: cumulatieve verschuivingen per kracht (<code class="mono">gov</code>, <code class="mono">zoo</code>, <code class="mono">mier</code>, <code class="mono">doom</code>).</li>
          </ul>
        </div>
      </section>

      <section style="margin-bottom:36px;">
        <h2 class="display" style="font-size:28px; margin:0 0 12px;">Live SVG-badge voor README of blog</h2>
        <p style="font-size:15px; line-height:1.6; color:var(--color-basic-4); margin:0 0 16px;">
          Embed het actuele <code class="mono">p(doom)</code>-percentage als lichte of donkere SVG-badge. De badge wordt automatisch bijgewerkt met de live index.
        </p>
        <div style="display:flex; flex-wrap:wrap; gap:16px; align-items:center; margin-bottom:18px;">
          <div style="padding:12px 16px; background:var(--color-basic-1); border:1px solid var(--color-basic-6); border-radius:6px; display:inline-flex; align-items:center; gap:10px;">
            <span class="mono" style="font-size:12px; color:var(--color-basic-5);">Light:</span>
            <img src="${escapeHtml(withBase("/badge.svg"))}" alt="p(doom) live badge light" height="24" />
          </div>
          <div style="padding:12px 16px; background:var(--color-shark); border:1px solid var(--color-basic-4); border-radius:6px; display:inline-flex; align-items:center; gap:10px;">
            <span class="mono" style="font-size:12px; color:#BFBFBF;">Dark:</span>
            <img src="${escapeHtml(withBase("/badge.svg?style=dark"))}" alt="p(doom) live badge dark" height="24" />
          </div>
        </div>

        <div style="display:grid; gap:14px;">
          <div>
            <div class="mono" style="font-size:12px; font-weight:700; color:var(--color-basic-5); margin-bottom:6px;">MARKDOWN</div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:var(--color-gray-light); border:1px solid var(--color-basic-6); border-radius:6px; padding:10px 12px;">
              <code class="mono" style="font-size:12.5px; overflow-x:auto; white-space:nowrap;">${escapeHtml(markdownSnippet)}</code>
              <button type="button" class="btn-pill-outline copy-cmd-btn" data-copy="${escapeHtml(markdownSnippet)}" style="padding:4px 10px; font-size:12px; flex-shrink:0;">Kopieer</button>
            </div>
          </div>
          <div>
            <div class="mono" style="font-size:12px; font-weight:700; color:var(--color-basic-5); margin-bottom:6px;">HTML</div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; background:var(--color-gray-light); border:1px solid var(--color-basic-6); border-radius:6px; padding:10px 12px;">
              <code class="mono" style="font-size:12.5px; overflow-x:auto; white-space:nowrap;">${escapeHtml(htmlSnippet)}</code>
              <button type="button" class="btn-pill-outline copy-cmd-btn" data-copy="${escapeHtml(htmlSnippet)}" style="padding:4px 10px; font-size:12px; flex-shrink:0;">Kopieer</button>
            </div>
          </div>
          <p style="margin:0; font-size:13.5px; color:var(--color-basic-5);">
            Voor donkere achtergronden voeg je <code class="mono">?style=dark</code> toe aan de badge-URL (<code class="mono">${escapeHtml(darkBadgeUrl)}</code>).
          </p>
        </div>
      </section>

      <section style="background:var(--color-gray-light); border:1px solid var(--color-basic-6); border-radius:8px; padding:20px;">
        <h2 class="display" style="font-size:24px; margin:0 0 8px;">Licentie &amp; Bronvermelding</h2>
        <p style="margin:0; font-size:14.5px; line-height:1.6; color:var(--color-basic-4);">
          De indexcijfers, tijdreeksen en geaggregeerde gebeurtenisdata worden aangeboden onder
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" style="font-weight:700; text-decoration:underline;">Creative Commons Attribution 4.0 (CC BY 4.0)</a>.
          Je mag ze vrij gebruiken (ook commercieel) met bronvermelding naar <strong>p-doom.be (SyntraPXL)</strong>. Nieuwsartikelen en citaten blijven eigendom van de respectieve auteurs en bronnen.
        </p>
      </section>
    </div>
  `;

  const previewEl = container.querySelector("#apiLivePreview");
  const refreshBtn = container.querySelector("#refreshApiPreviewBtn");
  const copyPreviewBtn = container.querySelector("#copyApiPreviewBtn");
  let lastJsonText = "";

  async function loadPreview() {
    if (!previewEl) return;
    previewEl.textContent = "Laden van live indexdata...";
    try {
      const res = await fetch(withBase("/api/v1/index"), {
        headers: { Accept: "application/json" }
      });
      const data = await res.json();
      lastJsonText = JSON.stringify(data, null, 2);
      previewEl.textContent = lastJsonText;
    } catch (err) {
      previewEl.textContent = `Kon live endpoint niet laden: ${err?.message || "onbekende fout"}`;
    }
  }

  const copyText = async (text) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (typeof showToast === "function") showToast("Gekopieerd naar klembord.");
    } catch {
      if (typeof showToast === "function") showToast("Kopiëren mislukt.");
    }
  };

  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadPreview);
  }
  if (copyPreviewBtn) {
    copyPreviewBtn.addEventListener("click", () => copyText(lastJsonText));
  }
  container.querySelectorAll(".copy-cmd-btn").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy") || ""));
  });

  await loadPreview();
  return {};
}
