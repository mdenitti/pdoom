import { fetchTimeline } from "../api.js";
import { escapeHtml, showToast } from "../components/layout.js";

function fmtSigned(val) {
  const num = Number(val || 0);
  return `${num >= 0 ? "+" : ""}${num.toFixed(2)}`;
}

export async function renderVerloopPage(mainEl) {
  let destroyed = false;
  let range = "all";
  let sourceMode = "news"; // "news" | "bayes"
  let selectedMilestoneSlug = null;
  let probChart = null;
  let t50Chart = null;
  let timelineData = { snapshots: [], milestones: [] };

  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:26px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:16px; flex-wrap:wrap;">
        <div>
          <div class="section-eyebrow">Historische Backfill (2023-01 tot heden) · Dagelijkse Snapshots</div>
          <h2 class="section-h2">Verloop van de 4 scenario's en T50</h2>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="chip-btn active" data-vl-mode="news" type="button">Nieuwsmodel</button>
          <button class="chip-btn" data-vl-mode="bayes" type="button">+ Stem van het Volk</button>
          <span class="chip-divider"></span>
          <button class="chip-btn" data-vl-range="1y" type="button">Laatste jaar</button>
          <button class="chip-btn active" data-vl-range="all" type="button">Sinds 2023</button>
        </div>
      </div>

      <div class="chart-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
          <strong style="font-size:15px;">10-jaarscenario's (% · som altijd 100.0%)</strong>
          <span class="mono" style="font-size:12px; color:var(--color-basic-5);">SyntraPXL kleurenpalet</span>
        </div>
        <div class="chart-canvas-wrap">
          <canvas id="verloopProbCanvas" aria-label="Tijdslijn van de vier toekomstscenario's"></canvas>
        </div>
      </div>

      <div class="chart-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
          <strong style="font-size:15px;">Verloop van de mediaan aftelklok T50 (jaren)</strong>
          <span class="mono" style="font-size:12px; color:var(--color-basic-5);">Onder 5.0 jaar = ROOD noodremdrempel</span>
        </div>
        <div class="chart-canvas-wrap" style="height:280px;">
          <canvas id="verloopT50Canvas" aria-label="Tijdslijn van T50 aftelklok in jaren"></canvas>
        </div>
      </div>

      <div class="white-card" style="margin-top:20px;">
        <div class="section-eyebrow">Laag 1 · Bevestigde Structurele Mijlpalen (klik om te inspecteren)</div>
        <div id="vlMilestoneChips" style="display:flex; flex-wrap:wrap; gap:8px; margin:14px 0;"></div>
        <div id="vlMilestoneDetail" class="gray-card" style="font-size:14.5px; color:var(--color-basic-5);"></div>
      </div>
    </div>
  `;

  function destroyCharts() {
    if (probChart) {
      probChart.destroy();
      probChart = null;
    }
    if (t50Chart) {
      t50Chart.destroy();
      t50Chart = null;
    }
  }

  let ChartCtor = null;

  async function renderCharts() {
    if (destroyed) return;
    if (!ChartCtor) {
      const mod = await import("chart.js/auto");
      ChartCtor = mod.default || mod.Chart || mod;
      if (destroyed) return;
    }
    destroyCharts();

    const snaps = timelineData.snapshots || [];
    const labels = snaps.map((s) => s.snapshot_date);
    const isBayes = sourceMode === "bayes";

    const regieData = snaps.map((s) => Number((((isBayes && s.post_p_regie != null ? s.post_p_regie : s.p_regie) || 0) * 100).toFixed(2)));
    const zooData = snaps.map((s) => Number((((isBayes && s.post_p_zoo != null ? s.post_p_zoo : s.p_zoo) || 0) * 100).toFixed(2)));
    const mierData = snaps.map((s) => Number((((isBayes && s.post_p_mier != null ? s.post_p_mier : s.p_mier) || 0) * 100).toFixed(2)));
    const doomData = snaps.map((s) => Number((((isBayes && s.post_p_doom != null ? s.post_p_doom : s.p_doom) || 0) * 100).toFixed(2)));
    const t50Data = snaps.map((s) => Number(((isBayes && s.post_t50_years != null ? s.post_t50_years : s.t50_years) || 0).toFixed(2)));

    const probCanvas = document.getElementById("verloopProbCanvas");
    if (probCanvas) {
      probChart = new ChartCtor(probCanvas.getContext("2d"), {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Menselijke Regie (%)",
              data: regieData,
              borderColor: "#009B48",
              backgroundColor: "rgba(0, 155, 72, 0.08)",
              borderWidth: 2.8,
              tension: 0.2,
              pointRadius: 2.5,
              pointHoverRadius: 5
            },
            {
              label: "p(zoo) - Gouden Kooi (%)",
              data: zooData,
              borderColor: "#FBBA00",
              backgroundColor: "rgba(251, 186, 0, 0.08)",
              borderWidth: 2.8,
              tension: 0.2,
              pointRadius: 2.5,
              pointHoverRadius: 5
            },
            {
              label: "De Mierenhoop (%)",
              data: mierData,
              borderColor: "#4E5460",
              backgroundColor: "rgba(78, 84, 96, 0.08)",
              borderWidth: 2.6,
              tension: 0.2,
              pointRadius: 2.5,
              pointHoverRadius: 5
            },
            {
              label: "p(doom) - Uitsterving (%)",
              data: doomData,
              borderColor: "#FF3521",
              backgroundColor: "rgba(255, 53, 33, 0.08)",
              borderWidth: 3,
              tension: 0.2,
              pointRadius: 2.8,
              pointHoverRadius: 5.5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: {
              position: "top",
              labels: { font: { family: "Lato", weight: "700" }, usePointStyle: true }
            }
          },
          scales: {
            x: { grid: { display: false }, ticks: { maxTicksLimit: window.innerWidth < 640 ? 6 : 12 } },
            y: {
              min: 0,
              max: 70,
              ticks: { callback: (val) => `${val}%` },
              grid: { color: "#E9EBEE" }
            }
          }
        }
      });
    }

    const t50Canvas = document.getElementById("verloopT50Canvas");
    if (t50Canvas) {
      t50Chart = new ChartCtor(t50Canvas.getContext("2d"), {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Aftelklok T50 (jaren)",
              data: t50Data,
              borderColor: "#FF3521",
              backgroundColor: "rgba(255, 53, 33, 0.10)",
              fill: true,
              borderWidth: 3,
              tension: 0.2,
              pointRadius: 2.8,
              pointHoverRadius: 5.5
            },
            {
              label: "Rode drempel (5.0 jaar)",
              data: labels.map(() => 5.0),
              borderColor: "#920000",
              borderDash: [6, 6],
              borderWidth: 1.8,
              pointRadius: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: {
              position: "top",
              labels: { font: { family: "Lato", weight: "700" }, usePointStyle: true }
            }
          },
          scales: {
            x: { grid: { display: false }, ticks: { maxTicksLimit: window.innerWidth < 640 ? 6 : 12 } },
            y: {
              suggestedMin: 3,
              suggestedMax: 14,
              ticks: { callback: (val) => `${val}j` },
              grid: { color: "#E9EBEE" }
            }
          }
        }
      });
    }
  }

  function renderMilestones() {
    if (destroyed) return;
    const list = timelineData.milestones || [];
    const chipsEl = document.getElementById("vlMilestoneChips");
    const detailEl = document.getElementById("vlMilestoneDetail");
    if (!chipsEl || !detailEl) return;

    if (list.length === 0) {
      chipsEl.innerHTML = `<span style="color:var(--color-intro-label);">Geen mijlpalen in dit bereik.</span>`;
      detailEl.innerHTML = "";
      return;
    }

    if (!selectedMilestoneSlug || !list.some((m) => m.slug === selectedMilestoneSlug)) {
      selectedMilestoneSlug = list[list.length - 1].slug;
    }

    chipsEl.innerHTML = list.map((m) => `
      <button type="button" class="chip-btn ${m.slug === selectedMilestoneSlug ? "active" : ""}" data-vl-ms="${escapeHtml(m.slug)}">
        ${escapeHtml(m.title_nl)}
      </button>
    `).join("");

    chipsEl.querySelectorAll("[data-vl-ms]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedMilestoneSlug = btn.getAttribute("data-vl-ms");
        renderMilestones();
      });
    });

    const activeMs = list.find((m) => m.slug === selectedMilestoneSlug) || list[0];
    detailEl.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
        <strong style="font-size:17px; color:var(--color-basic-2);">${escapeHtml(activeMs.title_nl)}</strong>
        <span class="mono" style="font-size:12px; color:var(--color-basic-5);">${escapeHtml(activeMs.occurred_on)} · ${escapeHtml(activeMs.confirmed_by || "Redactie p-doom.be")}</span>
      </div>
      <div class="tag-row" style="margin:10px 0;">
        <span class="tag gov">d_gov ${fmtSigned(activeMs.d_gov)}</span>
        <span class="tag zoo">d_zoo ${fmtSigned(activeMs.d_zoo)}</span>
        <span class="tag mier">d_mier ${fmtSigned(activeMs.d_mier)}</span>
        <span class="tag doom">d_doom ${fmtSigned(activeMs.d_doom)}</span>
      </div>
      <p style="margin:6px 0 8px; color:var(--color-basic-2);">${escapeHtml(activeMs.description_nl || "")}</p>
      ${activeMs.source_url ? `<a href="${escapeHtml(activeMs.source_url)}" target="_blank" rel="noopener noreferrer" class="btn-pill-outline" style="font-size:12px; padding:5px 12px;">Bekijk bron &#8599;</a>` : ""}
    `;
  }

  async function loadRange() {
    try {
      const data = await fetchTimeline(range);
      if (destroyed) return;
      timelineData = data;
      renderCharts();
      renderMilestones();
    } catch (err) {
      showToast(err.message || "Tijdslijn kon niet geladen worden.");
    }
  }

  mainEl.querySelectorAll("[data-vl-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      sourceMode = btn.getAttribute("data-vl-mode");
      mainEl.querySelectorAll("[data-vl-mode]").forEach((b) => b.classList.toggle("active", b === btn));
      renderCharts();
    });
  });

  mainEl.querySelectorAll("[data-vl-range]").forEach((btn) => {
    btn.addEventListener("click", () => {
      range = btn.getAttribute("data-vl-range");
      mainEl.querySelectorAll("[data-vl-range]").forEach((b) => b.classList.toggle("active", b === btn));
      loadRange();
    });
  });

  await loadRange();

  return {
    destroy() {
      destroyed = true;
      destroyCharts();
    }
  };
}
