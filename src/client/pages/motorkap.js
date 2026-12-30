import { THEMES, SOURCE_LABELS } from "../../shared/schema.js";
import { computeCox, CURRENT_DRIVERS, t50CalendarYear } from "../../shared/risk-engine.js";
import { withBase } from "../base-path.js";
import { isDesktop3dViewport, syncShellChromeForRoute } from "../components/layout.js";
import { NEURAL_LINKS } from "../three/motorkap-constants.js";

const LENS_OPTIONS = [
  { id: "all", label: "Alles", kind: "neutral" },
  { id: "rsi", label: "RSI-netwerk", kind: "amber" },
  { id: "recent", label: "Nieuwe artikels", kind: "red" },
  { id: "doom", label: "DOOM", kind: "red" },
  { id: "zoo", label: "ZOO", kind: "amber" },
  { id: "mier", label: "MIER", kind: "neutral" },
  { id: "gov", label: "GOV", kind: "green" }
];

const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]));

function injectMotorkapPageStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById("pdoom-motorkap-page-css")) return;

  const style = document.createElement("style");
  style.id = "pdoom-motorkap-page-css";
  style.textContent = `
    .mk-page {
      position: relative;
      width: 100%;
      height: calc(100vh - 115px);
      min-height: 540px;
      background: #12151B;
      color: #FFFFFF;
      overflow: hidden;
      font-family: "Lato", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .mk-canvas-layer {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 1;
    }
    .mk-hud-top {
      position: absolute;
      top: 14px;
      left: 16px;
      right: 16px;
      z-index: 10;
      display: flex;
      flex-direction: column;
      gap: 8px;
      pointer-events: none;
    }
    .mk-hud-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .mk-hud-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      pointer-events: auto;
    }
    .mk-pill-btn {
      appearance: none;
      border: 1px solid #343943;
      background: #1A1D22;
      color: #FFFFFF;
      border-radius: 6px;
      padding: 7px 13px;
      font-family: "Lato", sans-serif;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      transition: background 0.15s ease, border-color 0.15s ease;
    }
    .mk-pill-btn:hover {
      background: #22262D;
      border-color: #8C95A6;
    }
    .mk-segmented {
      display: inline-flex;
      background: #1A1D22;
      border: 1px solid #343943;
      border-radius: 6px;
      padding: 3px;
      gap: 2px;
      pointer-events: auto;
      flex-wrap: wrap;
    }
    .mk-seg-btn {
      appearance: none;
      border: 0;
      background: transparent;
      color: #8C95A6;
      border-radius: 4px;
      padding: 5px 11px;
      font-family: "Lato", sans-serif;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .mk-seg-btn:hover {
      color: #FFFFFF;
    }
    .mk-seg-btn.is-active {
      background: #FF3521;
      color: #FFFFFF;
    }
    .mk-seg-btn.is-active-amber {
      background: #FBBA00;
      color: #12151B;
    }
    .mk-seg-btn.is-active-green {
      background: #009B48;
      color: #FFFFFF;
    }
    .mk-seg-btn.is-active-light {
      background: #FFFFFF;
      color: #12151B;
    }
    .mk-brand-badge {
      background: #1A1D22;
      border: 1px solid #343943;
      border-radius: 6px;
      padding: 6px 12px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 11.5px;
      color: #D0D3D8;
      display: inline-flex;
      align-items: center;
      gap: 7px;
    }
    .mk-sub-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      pointer-events: none;
    }
    .mk-hills-strip {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 2px;
      pointer-events: auto;
      scrollbar-width: none;
      max-width: 100%;
    }
    .mk-hills-strip::-webkit-scrollbar {
      display: none;
    }
    .mk-hill-pill {
      appearance: none;
      flex: 0 0 auto;
      border: 1px solid #343943;
      background: #1A1D22;
      color: #D0D3D8;
      border-radius: 6px;
      padding: 5px 10px;
      font-family: "Lato", sans-serif;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.15s ease;
    }
    .mk-hill-pill.is-rsi-pill {
      border-color: #FBBA00;
      color: #FDE68A;
    }
    .mk-hill-pill:hover {
      background: #22262D;
      border-color: #8C95A6;
      color: #FFFFFF;
    }
    .mk-hill-pill.is-active {
      background: #22262D;
      border-color: #FBBA00;
      color: #FFFFFF;
    }
    .mk-hill-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .mk-hill-count {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      color: #8C95A6;
    }

    /* Bottom-left Flight & Driver Telemetry HUD */
    .mk-instrument-hud {
      position: absolute;
      left: 16px;
      bottom: 16px;
      z-index: 10;
      width: 344px;
      max-width: calc(100vw - 32px);
      background: #1A1D22;
      border: 1px solid #343943;
      border-radius: 12px;
      padding: 14px 16px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
      pointer-events: auto;
    }
    .mk-inst-top {
      display: flex;
      align-items: center;
      gap: 13px;
      margin-bottom: 10px;
    }
    .mk-compass-wrap {
      width: 60px;
      height: 60px;
      flex-shrink: 0;
      position: relative;
    }
    .mk-inst-metrics {
      flex: 1;
      min-width: 0;
    }
    .mk-gov-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    .mk-gov-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
    }
    .mk-gov-badge.is-green { color: #6EE7B7; }
    .mk-gov-badge.is-green .mk-gov-dot { background: #009B48; }
    .mk-gov-badge.is-orange { color: #FBBA00; }
    .mk-gov-badge.is-orange .mk-gov-dot { background: #FBBA00; }
    .mk-gov-badge.is-red { color: #FF6253; }
    .mk-gov-badge.is-red .mk-gov-dot { background: #FF3521; }
    .mk-t50-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mk-t50-line {
      font-family: "Barlow Condensed", "Lato", sans-serif;
      font-size: 24px;
      font-weight: 700;
      line-height: 1.05;
      color: #FFFFFF;
      letter-spacing: 0.02em;
    }
    .mk-t50-toggle {
      appearance: none;
      background: transparent;
      border: 0;
      padding: 0;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      font-weight: 600;
      color: #8C95A6;
      text-decoration: underline;
      cursor: pointer;
    }
    .mk-t50-toggle:hover {
      color: #FFFFFF;
    }
    .mk-lambda-line {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 10.5px;
      color: #D0D3D8;
      margin-top: 3px;
      line-height: 1.35;
    }
    .mk-t50-help {
      background: #12151B;
      border: 1px solid #343943;
      border-radius: 8px;
      padding: 9px 10px;
      margin-bottom: 10px;
      font-size: 11.5px;
      line-height: 1.45;
      color: #D0D3D8;
    }
    .mk-t50-help-link {
      appearance: none;
      background: transparent;
      border: 0;
      padding: 0;
      margin-top: 5px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      font-weight: 700;
      color: #FBBA00;
      cursor: pointer;
      display: inline-block;
    }
    .mk-t50-help-link:hover {
      text-decoration: underline;
    }
    .mk-drivers-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }
    .mk-driver-cell {
      appearance: none;
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 6px 6px;
      text-align: center;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .mk-driver-cell:hover {
      border-color: #8C95A6;
    }
    .mk-driver-cell.is-lens-active {
      border-color: #FBBA00;
      background: #22262D;
    }
    .mk-driver-lbl {
      display: block;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 9.5px;
      color: #8C95A6;
      letter-spacing: 0.06em;
    }
    .mk-driver-val {
      display: block;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 12.5px;
      font-weight: 700;
      color: #FFFFFF;
      margin-top: 1px;
    }
    .mk-inst-foot {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid #2A2F38;
      font-size: 11.5px;
      color: #D0D3D8;
    }
    .mk-inst-hill {
      font-weight: 700;
      color: #FBBA00;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mk-inst-counts {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      color: #8C95A6;
      flex-shrink: 0;
    }
    .mk-flight-hint {
      margin-top: 6px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      color: #8C95A6;
    }

    /* Bottom-right Nieuwste Artikels Live Dock */
    .mk-recent-dock {
      position: absolute;
      right: 16px;
      bottom: 16px;
      z-index: 10;
      width: 340px;
      max-width: calc(100vw - 32px);
      background: #1A1D22;
      border: 1px solid #343943;
      border-radius: 12px;
      padding: 13px 14px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
      pointer-events: auto;
      transition: opacity 0.2s ease, transform 0.22s ease;
    }
    .mk-recent-dock.is-hidden-for-drawer {
      opacity: 0;
      pointer-events: none;
      transform: translateY(14px);
    }
    .mk-dock-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }
    .mk-dock-title {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #FBBA00;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .mk-pulse-btn {
      appearance: none;
      border: 1px solid #FF3521;
      background: #22262D;
      color: #FFFFFF;
      border-radius: 4px;
      padding: 4px 9px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 700;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .mk-pulse-btn:hover {
      background: #FF3521;
      color: #FFFFFF;
    }
    .mk-dock-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .mk-dock-item {
      appearance: none;
      width: 100%;
      text-align: left;
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 7px 10px;
      color: #FFFFFF;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 3px;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .mk-dock-item:hover {
      border-color: #FBBA00;
      background: #22262D;
    }
    .mk-dock-item-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 9.5px;
      color: #8C95A6;
    }
    .mk-dock-item-title {
      font-size: 12px;
      font-weight: 700;
      line-height: 1.28;
      color: #FFFFFF;
    }

    /* Hover Reticle Tooltip */
    .mk-hover-tip {
      position: absolute;
      z-index: 15;
      pointer-events: none;
      background: #12151B;
      border: 1px solid #4E5460;
      border-radius: 8px;
      padding: 8px 12px;
      max-width: 260px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      transform: translate(-50%, -118%);
      display: none;
    }

    /* Right Slide-in Inspector Drawer */
    .mk-drawer {
      position: absolute;
      top: 136px;
      right: 16px;
      bottom: 16px;
      width: 430px;
      max-width: calc(100vw - 32px);
      z-index: 20;
      background: #1A1D22;
      border: 1px solid #343943;
      border-radius: 12px;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.6);
      display: flex;
      flex-direction: column;
      transform: translateX(calc(100% + 28px));
      opacity: 0;
      pointer-events: none;
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
    }
    .mk-drawer.is-open {
      transform: translateX(0);
      opacity: 1;
      pointer-events: auto;
    }
    .mk-drawer-head {
      padding: 16px 18px 13px;
      border-bottom: 1px solid #2A2F38;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .mk-drawer-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 11px;
    }
    .mk-tag-solid {
      display: inline-flex;
      align-items: center;
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .mk-tag-solid.is-new {
      background: #FF3521;
      color: #FFFFFF;
    }
    .mk-tag-solid.is-override {
      background: #FBBA00;
      color: #12151B;
    }
    .mk-meta-theme {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .mk-meta-swatch {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      display: inline-block;
      flex-shrink: 0;
    }
    .mk-meta-inline {
      color: #8C95A6;
      font-weight: 500;
    }
    .mk-drawer-close {
      appearance: none;
      border: 1px solid #343943;
      background: #12151B;
      color: #FFFFFF;
      width: 30px;
      height: 30px;
      border-radius: 6px;
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
      flex-shrink: 0;
    }
    .mk-drawer-close:hover {
      background: #FF3521;
      border-color: #FF3521;
    }
    .mk-drawer-title {
      font-family: "Barlow Condensed", "Lato", sans-serif;
      font-size: 24px;
      font-weight: 700;
      line-height: 1.12;
      margin: 0;
      color: #FFFFFF;
    }
    .mk-drawer-body {
      padding: 15px 18px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 13px;
    }
    .mk-drawer-summary {
      font-size: 13.5px;
      line-height: 1.5;
      color: #D0D3D8;
      margin: 0;
    }
    .mk-override-note {
      background: #12151B;
      border: 1px solid #343943;
      border-radius: 8px;
      padding: 9px 12px;
      font-size: 12px;
      color: #D0D3D8;
      line-height: 1.45;
    }
    .mk-override-note strong {
      color: #FBBA00;
    }
    .mk-score-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 7px;
    }
    .mk-score-chip {
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 7px 5px;
      text-align: center;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
    }
    .mk-score-chip span {
      display: block;
      font-size: 9.5px;
      color: #8C95A6;
    }
    .mk-score-chip strong {
      font-size: 13.5px;
      color: #FFFFFF;
    }
    .mk-section-kicker {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #8C95A6;
      margin: 0;
    }
    .mk-neuron-list,
    .mk-article-list {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .mk-neuron-chip {
      appearance: none;
      width: 100%;
      text-align: left;
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 8px 11px;
      color: #FFFFFF;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 3px;
      transition: border-color 0.15s ease, background 0.15s ease;
    }
    .mk-neuron-chip:hover {
      border-color: #FBBA00;
      background: #22262D;
    }
    .mk-neuron-route {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 11px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .mk-neuron-desc {
      font-size: 12px;
      color: #D0D3D8;
      line-height: 1.35;
    }
    .mk-article-card {
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 9px 11px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .mk-article-meta {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      color: #8C95A6;
    }
    .mk-article-link {
      font-size: 12.5px;
      font-weight: 700;
      color: #FFFFFF;
      text-decoration: none;
      line-height: 1.3;
    }
    .mk-article-link:hover {
      color: #FBBA00;
      text-decoration: underline;
    }
    .mk-article-sum {
      font-size: 12px;
      color: #BFBFBF;
      line-height: 1.4;
      margin: 0;
    }
    .mk-agreement-box {
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 9px 11px;
    }
    .mk-agreement-head {
      display: flex;
      justify-content: space-between;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 11px;
      margin-bottom: 5px;
    }
    .mk-agreement-bar {
      height: 6px;
      border-radius: 4px;
      background: #2A2F38;
      overflow: hidden;
    }
    .mk-agreement-fill {
      height: 100%;
      border-radius: 4px;
      transition: width 0.25s ease;
    }
    .mk-run-card {
      background: #12151B;
      border: 1px solid #2A2F38;
      border-radius: 8px;
      padding: 10px 12px;
    }
    .mk-run-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 5px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 11px;
    }
    .mk-run-scores {
      display: flex;
      gap: 7px;
      flex-wrap: wrap;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10.5px;
      color: #FBBA00;
      margin-bottom: 5px;
    }
    .mk-run-rationale {
      font-size: 12px;
      line-height: 1.45;
      color: #D0D3D8;
      margin: 0;
    }
    .mk-drawer-foot {
      padding: 12px 18px 16px;
      border-top: 1px solid #2A2F38;
      display: flex;
      gap: 10px;
    }
    .mk-dossier-btn {
      width: 100%;
      appearance: none;
      border: 0;
      border-radius: 8px;
      background: #FF3521;
      color: #FFFFFF;
      font-family: "Lato", sans-serif;
      font-size: 13.5px;
      font-weight: 900;
      padding: 11px 16px;
      cursor: pointer;
      transition: background 0.16s ease;
    }
    .mk-dossier-btn:hover {
      background: #FF6253;
    }
    @media (max-width: 900px) {
      .mk-recent-dock {
        display: none;
      }
    }
    @media (max-width: 720px) {
      .mk-page {
        height: calc(100vh - 96px);
        min-height: 500px;
      }
      .mk-instrument-hud {
        width: calc(100vw - 32px);
        padding: 11px 13px;
      }
      .mk-drawer {
        top: 16px;
        width: calc(100vw - 32px);
      }
    }
  `;
  document.head.appendChild(style);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtSigned(num, decimals = 2) {
  const n = Number.isFinite(num) ? num : 0;
  return (n >= 0 ? "+" : "") + n.toFixed(decimals);
}

function fmtIntSigned(num) {
  const n = Number.isFinite(num) ? Math.round(num) : 0;
  return (n > 0 ? "+" : "") + String(n);
}

function fmtDateShort(iso) {
  if (!iso) return "Recent";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const months = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  return `${String(d.getUTCDate()).padStart(2, "0")} ${months[d.getUTCMonth()] || ""}`.trim();
}

function normalizeBeaconRun(run, idx, fallbackBeacon) {
  let parsedRaw = null;
  if (run && typeof run.raw_json === "string") {
    try {
      parsedRaw = JSON.parse(run.raw_json);
    } catch (_e) {
      parsedRaw = null;
    }
  } else if (run && typeof run.raw_json === "object" && run.raw_json !== null) {
    parsedRaw = run.raw_json;
  }

  const scores = (run && run.scores)
    || (parsedRaw && parsedRaw.scores)
    || {
      gov: run && Number.isFinite(run.gov_score) ? run.gov_score : (fallbackBeacon.scores ? fallbackBeacon.scores.gov : 0),
      zoo: run && Number.isFinite(run.zoo_score) ? run.zoo_score : (fallbackBeacon.scores ? fallbackBeacon.scores.zoo : 0),
      mier: run && Number.isFinite(run.mier_score) ? run.mier_score : (fallbackBeacon.scores ? fallbackBeacon.scores.mier : 0),
      doom: run && Number.isFinite(run.doom_score) ? run.doom_score : (fallbackBeacon.scores ? fallbackBeacon.scores.doom : 0)
    };

  const rationale = (run && (run.rationale || run.rationale_nl))
    || (parsedRaw && parsedRaw.rationale)
    || fallbackBeacon.rationale_nl
    || "Geen afzonderlijke run-toelichting beschikbaar.";

  return {
    runIndex: (run && run.run_index) || (idx + 1),
    modelId: (run && run.model_id) || "llm-classificatie",
    scores,
    rationale
  };
}

function buildCompassSvg(headingDeg) {
  return `
    <svg viewBox="0 0 80 80" width="60" height="60" aria-hidden="true">
      <circle cx="40" cy="40" r="36" fill="#12151B" stroke="#4E5460" stroke-width="1.5" />
      <circle cx="40" cy="40" r="28" fill="none" stroke="rgba(255,255,255,0.12)" stroke-dasharray="2 4" />
      <text x="40" y="13" text-anchor="middle" fill="#FF3521" font-family="IBM Plex Mono, monospace" font-size="8" font-weight="700">N</text>
      <text x="68" y="43" text-anchor="middle" fill="#8C95A6" font-family="IBM Plex Mono, monospace" font-size="7">O</text>
      <text x="40" y="72" text-anchor="middle" fill="#8C95A6" font-family="IBM Plex Mono, monospace" font-size="7">Z</text>
      <text x="12" y="43" text-anchor="middle" fill="#8C95A6" font-family="IBM Plex Mono, monospace" font-size="7">W</text>
      <g data-role="compass-needle" transform="rotate(${headingDeg} 40 40)">
        <polygon points="40,16 44,40 40,36 36,40" fill="#FF3521" />
        <polygon points="40,64 44,40 40,44 36,40" fill="#8C95A6" />
        <circle cx="40" cy="40" r="3.2" fill="#FBBA00" />
      </g>
    </svg>
  `;
}

/**
 * Render a lightweight, non-WebGL summary card on mobile viewports (< 900px) so Three.js is never loaded.
 */
function renderMobileMotorkapFallback(containerEl, { go, currentMode, currentGroup, fallbackCox }) {
  syncShellChromeForRoute("motorkap");
  containerEl.innerHTML = `
    <div class="section-block" style="margin-top:20px;">
      <section class="faq-hero">
        <span class="credit-pill">DESKTOP-WEERGAVE · WEBGL UITGESCHAKELD OP MOBIEL</span>
        <h1 class="hero-headline" style="margin-top:12px;">3D Motorkap enkel op groter scherm</h1>
        <p style="color:var(--color-tertiary); max-width:640px; margin:10px 0 0; font-size:15px; line-height:1.6;">
          Voor een snelle, soepele mobiele ervaring en laag batterijverbruik wordt de interactieve Three.js 3D-weergave niet geladen op mobiele schermen. Alle live cijfers, gebeurtenissen, 3 LLM-runs en de simulator zijn hier wel volledig beschikbaar.
        </p>
        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:18px;">
          <button type="button" class="btn-pill" data-mk-mob-nav="/">Terug naar Live Index</button>
          <button type="button" class="btn-white-ghost" data-mk-mob-nav="/methode">Open Simulator &amp; Formules</button>
          <button type="button" class="btn-white-ghost" data-mk-mob-nav="/verloop">Bekijk Historisch Verloop</button>
        </div>
      </section>

      <div class="white-card" style="margin-top:18px;" data-role="mk-mob-telemetry">
        <div class="section-eyebrow">Actuele Modelstand (${currentMode === "bayes" ? "Nieuws + Stem van het Volk" : "Nieuwsmodel"})</div>
        <h2 class="display" style="font-size:28px; margin:4px 0 12px;" data-role="mk-mob-t50">
          T50 ${fallbackCox.t50.toFixed(2)} jaar · ca. ${t50CalendarYear(fallbackCox.t50)}
        </h2>
        <div class="sim-result-grid" data-role="mk-mob-drivers">
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">GOVERNANCE-REM</div>
            <div class="display" style="font-size:28px; color:var(--color-green);">${fmtSigned(CURRENT_DRIVERS.gov)}</div>
          </div>
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">KOOI-DRUK (ZOO)</div>
            <div class="display" style="font-size:28px; color:var(--color-amber-ink);">${fmtSigned(CURRENT_DRIVERS.zoo)}</div>
          </div>
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">MIERENHOOP (MIER)</div>
            <div class="display" style="font-size:28px; color:var(--color-slate);">${fmtSigned(CURRENT_DRIVERS.mier)}</div>
          </div>
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">CRASH-DRUK (DOOM)</div>
            <div class="display" style="font-size:28px; color:var(--color-accent-1);">${fmtSigned(CURRENT_DRIVERS.doom)}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  containerEl.querySelectorAll("[data-mk-mob-nav]").forEach((btn) => {
    btn.addEventListener("click", () => go(btn.getAttribute("data-mk-mob-nav") || "/"));
  });

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  fetch(
    withBase(`/api/v1/motorkap?group=${encodeURIComponent(currentGroup)}&mode=${encodeURIComponent(currentMode)}`),
    controller ? { signal: controller.signal } : undefined
  )
    .then((res) => (res.ok ? res.json() : null))
    .then((payload) => {
      if (!payload) return;
      const active = payload.activeResult || (currentMode === "bayes" ? payload.bayes : payload.cox) || fallbackCox;
      const drivers = payload.drivers || CURRENT_DRIVERS;
      const t50El = containerEl.querySelector('[data-role="mk-mob-t50"]');
      const drvEl = containerEl.querySelector('[data-role="mk-mob-drivers"]');
      if (t50El && Number.isFinite(active.t50)) {
        t50El.textContent = `T50 ${active.t50.toFixed(2)} jaar · ca. ${t50CalendarYear(active.t50)}`;
      }
      if (drvEl) {
        drvEl.innerHTML = `
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">GOVERNANCE-REM</div>
            <div class="display" style="font-size:28px; color:var(--color-green);">${fmtSigned(drivers.gov)}</div>
          </div>
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">KOOI-DRUK (ZOO)</div>
            <div class="display" style="font-size:28px; color:var(--color-amber-ink);">${fmtSigned(drivers.zoo)}</div>
          </div>
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">MIERENHOOP (MIER)</div>
            <div class="display" style="font-size:28px; color:var(--color-slate);">${fmtSigned(drivers.mier)}</div>
          </div>
          <div class="gray-card" style="padding:12px 14px;">
            <div class="mono" style="font-size:11px; color:var(--color-basic-5);">CRASH-DRUK (DOOM)</div>
            <div class="display" style="font-size:28px; color:var(--color-accent-1);">${fmtSigned(drivers.doom)}</div>
          </div>
        `;
      }
    })
    .catch(() => {});

  return {
    destroy() {
      if (controller) controller.abort();
      containerEl.innerHTML = "";
    }
  };
}

/**
 * Render the fullscreen 3D Neural Wave Motorkap HUD experience inside containerEl (desktop >= 900px only).
 */
export async function renderMotorkapPage(
  containerEl,
  { navigate, initialMode = "news", initialGroup = "algemeen", initialFocusSlug = "", initialHillSlug = "" } = {}
) {
  if (!containerEl) {
    throw new Error("renderMotorkapPage requires a container element.");
  }

  let currentMode = initialMode === "bayes" ? "bayes" : "news";
  const currentGroup = initialGroup || "algemeen";
  const fallbackCox = computeCox(CURRENT_DRIVERS);

  function go(path) {
    if (typeof navigate === "function") {
      navigate(path);
      return;
    }
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  // On mobile viewports (< 900px), never load Three.js or WebGL; render lightweight summary instead
  if (!isDesktop3dViewport()) {
    const mobileHandle = renderMobileMotorkapFallback(containerEl, {
      go,
      currentMode,
      currentGroup,
      fallbackCox
    });
    const mq = typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 900px)")
      : null;
    const onResizeToDesktop = (e) => {
      if (e.matches) {
        go(window.location.pathname + window.location.search);
      }
    };
    if (mq && mq.addEventListener) mq.addEventListener("change", onResizeToDesktop);
    return {
      destroy() {
        if (mq && mq.removeEventListener) mq.removeEventListener("change", onResizeToDesktop);
        mobileHandle.destroy();
      }
    };
  }

  syncShellChromeForRoute("motorkap");
  injectMotorkapPageStyles();

  let pendingFocusSlug = initialFocusSlug || "";
  let pendingHillSlug = initialHillSlug || "";
  let autopilot = true;
  let activeLens = "all";
  let activeHillId = "rsi";
  let selectedBeacon = null;
  let selectedHill = null;
  let currentPayload = null;
  let destroyed = false;
  let abortController = null;

  containerEl.innerHTML = `
    <div class="mk-page" style="display:flex;align-items:center;justify-content:center;">
      <span class="mono" style="color:#8C95A6;font-size:13px;">3D Motorkap laden...</span>
    </div>
  `;

  const { createMotorkapScene } = await import("../three/motorkap-scene.js");
  if (destroyed) return { destroy() {} };

  containerEl.innerHTML = "";
  const page = document.createElement("div");
  page.className = "mk-page";
  page.innerHTML = `
    <div class="mk-canvas-layer" data-role="canvas-layer"></div>

    <div class="mk-hud-top">
      <div class="mk-hud-row">
        <div class="mk-hud-group">
          <button type="button" class="mk-pill-btn" data-role="back-btn">
            <span aria-hidden="true">&lt;-</span>
            <span>Terug naar Nu</span>
          </button>
          <div class="mk-brand-badge">
            <span style="color:#FBBA00;font-weight:700;">p-doom.be</span>
            <span>·</span>
            <span>3D Neuraal Modelinzicht</span>
          </div>
        </div>

        <div class="mk-hud-group">
          <div class="mk-segmented" role="group" aria-label="Modelmodus">
            <button type="button" class="mk-seg-btn ${currentMode === "news" ? "is-active" : ""}" data-mode="news">Nieuwsmodel</button>
            <button type="button" class="mk-seg-btn ${currentMode === "bayes" ? "is-active-amber" : ""}" data-mode="bayes">+ Stem van het Volk</button>
          </div>

          <div class="mk-segmented" role="group" aria-label="Cameramodus">
            <button type="button" class="mk-seg-btn is-active-green" data-flight="auto">Rondvlucht</button>
            <button type="button" class="mk-seg-btn" data-flight="free">Vrij verkennen</button>
          </div>

          <button type="button" class="mk-pill-btn" data-role="reset-view-btn">Overzicht</button>
        </div>
      </div>

      <div class="mk-sub-row">
        <div class="mk-segmented" role="group" aria-label="Focuslens" data-role="lens-bar">
          ${LENS_OPTIONS.map((opt) => `
            <button type="button" class="mk-seg-btn ${opt.id === "all" ? "is-active-light" : ""}" data-lens="${escapeHtml(opt.id)}">${escapeHtml(opt.label)}</button>
          `).join("")}
        </div>
        <div class="mk-hills-strip" data-role="hills-strip"></div>
      </div>
    </div>

    <div class="mk-instrument-hud" data-role="instrument-hud">
      <div class="mk-inst-top">
        <div class="mk-compass-wrap" data-role="compass-wrap">
          ${buildCompassSvg(0)}
        </div>
        <div class="mk-inst-metrics">
          <div class="mk-gov-badge is-orange" data-role="gov-badge">
            <span class="mk-gov-dot"></span>
            <span data-role="gov-badge-text">${escapeHtml(fallbackCox.govLevel.shortLabel)}</span>
          </div>
          <div class="mk-t50-head">
            <div class="mk-t50-line" data-role="t50-line">T50 ${fallbackCox.t50.toFixed(2)}j · ca. ${t50CalendarYear(fallbackCox.t50)}</div>
            <button type="button" class="mk-t50-toggle" data-role="t50-toggle" aria-expanded="false">? Wat is T50?</button>
          </div>
          <div class="mk-lambda-line" data-role="lambda-line">50% kans op regieverlies binnen ${fallbackCox.t50.toFixed(2)}j · Lambda = ${fallbackCox.lambdaTotal.toFixed(4)}/j</div>
        </div>
      </div>

      <div class="mk-t50-help" data-role="t50-help" hidden>
        <div>
          <strong>T50</strong> is het mediane kantelpunt: het moment waarop de gecumuleerde kans op verlies van menselijke regie (p-zoo, mierenhoop en p-doom samen) exact 50% bereikt bij het huidige risicotempo Lambda(t) = ln(2) / T50.
        </div>
        <button type="button" class="mk-t50-help-link" data-role="t50-faq-link">Volledige uitleg in FAQ -&gt;</button>
      </div>

      <div class="mk-drivers-grid" data-role="drivers-grid">
        <button type="button" class="mk-driver-cell" data-driver-lens="gov"><span class="mk-driver-lbl">GOV</span><span class="mk-driver-val">${fmtSigned(CURRENT_DRIVERS.gov)}</span></button>
        <button type="button" class="mk-driver-cell" data-driver-lens="zoo"><span class="mk-driver-lbl">ZOO</span><span class="mk-driver-val">${fmtSigned(CURRENT_DRIVERS.zoo)}</span></button>
        <button type="button" class="mk-driver-cell" data-driver-lens="mier"><span class="mk-driver-lbl">MIER</span><span class="mk-driver-val">${fmtSigned(CURRENT_DRIVERS.mier)}</span></button>
        <button type="button" class="mk-driver-cell" data-driver-lens="doom"><span class="mk-driver-lbl">DOOM</span><span class="mk-driver-val">${fmtSigned(CURRENT_DRIVERS.doom)}</span></button>
      </div>

      <div class="mk-inst-foot">
        <span class="mk-inst-hill" data-role="active-hill-name">Recursieve Zelfverbetering (RSI)</span>
        <span class="mk-inst-counts" data-role="counts-line">9 gebeurtenissen</span>
      </div>
      <div class="mk-flight-hint" data-role="flight-hint">
        Sleep = draaien · Scroll = zoomen · Klik op ankerpunt of artikel
      </div>
    </div>

    <div class="mk-recent-dock" data-role="recent-dock">
      <div class="mk-dock-head">
        <span class="mk-dock-title">
          <span style="width:7px;height:7px;border-radius:50%;background:#FF3521;box-shadow:0 0 8px #FF3521;display:inline-block;"></span>
          <span>NIEUWSTE ARTIKELS</span>
        </span>
        <button type="button" class="mk-pulse-btn" data-role="pulse-recent-btn">Impuls naar RSI</button>
      </div>
      <div class="mk-dock-list" data-role="recent-dock-list"></div>
    </div>

    <div class="mk-hover-tip" data-role="hover-tip"></div>

    <aside class="mk-drawer" data-role="drawer" aria-hidden="true">
      <div class="mk-drawer-head">
        <div>
          <div class="mk-drawer-badges" data-role="drawer-badges"></div>
          <h2 class="mk-drawer-title" data-role="drawer-title">Selecteer een ankerpunt</h2>
        </div>
        <button type="button" class="mk-drawer-close" data-role="drawer-close" aria-label="Sluit paneel">x</button>
      </div>
      <div class="mk-drawer-body" data-role="drawer-body"></div>
      <div class="mk-drawer-foot" data-role="drawer-foot">
        <button type="button" class="mk-dossier-btn" data-role="dossier-btn">Open volledig dossier -&gt;</button>
      </div>
    </aside>
  `;
  containerEl.appendChild(page);

  const canvasLayer = page.querySelector('[data-role="canvas-layer"]');
  const hillsStrip = page.querySelector('[data-role="hills-strip"]');
  const compassWrap = page.querySelector('[data-role="compass-wrap"]');
  const govBadge = page.querySelector('[data-role="gov-badge"]');
  const govBadgeText = page.querySelector('[data-role="gov-badge-text"]');
  const t50Line = page.querySelector('[data-role="t50-line"]');
  const t50Toggle = page.querySelector('[data-role="t50-toggle"]');
  const t50Help = page.querySelector('[data-role="t50-help"]');
  const t50FaqLink = page.querySelector('[data-role="t50-faq-link"]');
  const lambdaLine = page.querySelector('[data-role="lambda-line"]');
  const driversGrid = page.querySelector('[data-role="drivers-grid"]');
  const activeHillNameEl = page.querySelector('[data-role="active-hill-name"]');
  const countsLine = page.querySelector('[data-role="counts-line"]');
  const flightHintEl = page.querySelector('[data-role="flight-hint"]');
  const recentDock = page.querySelector('[data-role="recent-dock"]');
  const recentDockList = page.querySelector('[data-role="recent-dock-list"]');
  const pulseRecentBtn = page.querySelector('[data-role="pulse-recent-btn"]');
  const resetViewBtn = page.querySelector('[data-role="reset-view-btn"]');
  const hoverTip = page.querySelector('[data-role="hover-tip"]');
  const drawer = page.querySelector('[data-role="drawer"]');
  const drawerBadges = page.querySelector('[data-role="drawer-badges"]');
  const drawerTitle = page.querySelector('[data-role="drawer-title"]');
  const drawerBody = page.querySelector('[data-role="drawer-body"]');
  const drawerFoot = page.querySelector('[data-role="drawer-foot"]');
  const drawerClose = page.querySelector('[data-role="drawer-close"]');
  const dossierBtn = page.querySelector('[data-role="dossier-btn"]');
  const backBtn = page.querySelector('[data-role="back-btn"]');

  const modeBtns = Array.from(page.querySelectorAll("[data-mode]"));
  const flightBtns = Array.from(page.querySelectorAll("[data-flight]"));
  const lensBtns = Array.from(page.querySelectorAll("[data-lens]"));

  function updateModeButtons() {
    modeBtns.forEach((btn) => {
      const m = btn.getAttribute("data-mode");
      btn.classList.remove("is-active", "is-active-amber");
      if (m === currentMode) {
        btn.classList.add(m === "bayes" ? "is-active-amber" : "is-active");
      }
    });
  }

  function updateFlightButtons() {
    flightBtns.forEach((btn) => {
      const f = btn.getAttribute("data-flight");
      btn.classList.toggle("is-active-green", (f === "auto" && autopilot) || (f === "free" && !autopilot));
    });
    if (flightHintEl) {
      flightHintEl.textContent = autopilot
        ? "Rondvlucht actief · Sleep = draaien · Klik op ankerpunt of artikel"
        : "Vrij verkennen · Sleep = draaien · Scroll = zoomen · WASD = bewegen";
    }
  }

  function updateLensButtons() {
    lensBtns.forEach((btn) => {
      const lid = btn.getAttribute("data-lens");
      btn.classList.remove("is-active", "is-active-amber", "is-active-green", "is-active-light");
      if (lid === activeLens) {
        const meta = LENS_OPTIONS.find((o) => o.id === lid);
        if (meta && meta.kind === "amber") btn.classList.add("is-active-amber");
        else if (meta && meta.kind === "red") btn.classList.add("is-active");
        else if (meta && meta.kind === "green") btn.classList.add("is-active-green");
        else btn.classList.add("is-active-light");
      }
    });

    if (driversGrid) {
      driversGrid.querySelectorAll("[data-driver-lens]").forEach((cell) => {
        const dl = cell.getAttribute("data-driver-lens");
        cell.classList.toggle("is-lens-active", dl === activeLens);
      });
    }
  }

  function setLens(nextLens) {
    activeLens = nextLens || "all";
    updateLensButtons();
    sceneCtrl.setLens(activeLens);
  }

  function renderHillsStrip() {
    const rawHills = (currentPayload && Array.isArray(currentPayload.hills) && currentPayload.hills.length > 0)
      ? currentPayload.hills
      : THEMES.map((t) => ({ id: t.id, slug: t.id, name: t.name, accentHex: t.accent_hex, eventCount: 0 }));

    // Put RSI first so the central core is always immediately accessible
    const hills = [...rawHills].sort((a, b) => {
      if (a.slug === "rsi") return -1;
      if (b.slug === "rsi") return 1;
      return 0;
    });

    hillsStrip.innerHTML = hills.map((h) => {
      const safeHex = h.slug === "rsi"
        ? "#FBBA00"
        : ((h.accentHex || "#8C95A6").toUpperCase() === "#22262D" ? "#8C95A6" : (h.accentHex || "#8C95A6"));
      const isActive = String(h.id) === String(activeHillId) || h.slug === activeHillId;
      const shortName = h.slug === "rsi" ? "RSI · Kern" : h.name.split("&")[0].split("(")[0].trim();
      const countText = Number.isFinite(h.eventCount) ? h.eventCount : 0;
      return `
        <button type="button" class="mk-hill-pill ${h.slug === "rsi" ? "is-rsi-pill" : ""} ${isActive ? "is-active" : ""}" data-hill-id="${escapeHtml(h.id)}">
          <span class="mk-hill-dot" style="background:${escapeHtml(safeHex)};"></span>
          <span>${escapeHtml(shortName)}</span>
          <span class="mk-hill-count">${countText}</span>
        </button>
      `;
    }).join("");
  }

  function renderRecentDock(payload) {
    if (!recentDockList) return;
    const beacons = (payload && Array.isArray(payload.beacons)) ? payload.beacons : [];
    const sorted = [...beacons].sort((a, b) => {
      const ta = a.occurred_at ? Date.parse(a.occurred_at) : 0;
      const tb = b.occurred_at ? Date.parse(b.occurred_at) : 0;
      return tb - ta;
    });
    const topItems = sorted.slice(0, 4);

    if (topItems.length === 0) {
      recentDockList.innerHTML = `<div style="font-size:12px;color:#8C95A6;">Geen recente artikels geladen.</div>`;
      return;
    }

    recentDockList.innerHTML = topItems.map((b, idx) => {
      const artCount = Array.isArray(b.articles) && b.articles.length > 0 ? b.articles.length : 1;
      const isNew = idx < 3 || b.is_live;
      return `
        <button type="button" class="mk-dock-item" data-recent-slug="${escapeHtml(b.slug)}">
          <div class="mk-dock-item-top">
            <span style="display:inline-flex;align-items:center;gap:5px;color:${isNew ? "#FBBA00" : "#8C95A6"};font-weight:700;">
              <span style="width:6px;height:6px;border-radius:50%;background:${escapeHtml(b.colorHex || "#FF3521")};display:inline-block;"></span>
              <span>${isNew ? "NIEUW" : "RECENT"} · ${escapeHtml(fmtDateShort(b.occurred_at))}</span>
            </span>
            <span>${artCount} art.</span>
          </div>
          <div class="mk-dock-item-title">${escapeHtml(b.title_nl || b.slug)}</div>
        </button>
      `;
    }).join("");
  }

  function updateInstrumentHud(payload) {
    if (!payload) return;
    const active = payload.activeResult || (currentMode === "bayes" ? payload.bayes : payload.cox) || fallbackCox;
    const drivers = payload.drivers || CURRENT_DRIVERS;
    const gov = active.govLevel || fallbackCox.govLevel;
    const t50 = Number.isFinite(active.t50) ? active.t50 : fallbackCox.t50;
    const lam = Number.isFinite(active.lambdaTotal) ? active.lambdaTotal : fallbackCox.lambdaTotal;

    if (govBadge) {
      const code = gov && gov.code ? gov.code : "orange";
      govBadge.className = `mk-gov-badge is-${code}`;
      if (govBadgeText) {
        govBadgeText.textContent = (gov && gov.label) ? gov.label : "STATUS: ORANJE";
      }
    }
    if (t50Line) {
      t50Line.textContent = `T50 ${t50.toFixed(2)}j · ca. ${t50CalendarYear(t50)}`;
    }
    if (lambdaLine) {
      lambdaLine.textContent = `50% kans op regieverlies binnen ${t50.toFixed(2)}j · Lambda = ${lam.toFixed(4)}/j`;
    }
    if (driversGrid) {
      driversGrid.innerHTML = `
        <button type="button" class="mk-driver-cell ${activeLens === "gov" ? "is-lens-active" : ""}" data-driver-lens="gov"><span class="mk-driver-lbl">GOV</span><span class="mk-driver-val">${fmtSigned(drivers.gov)}</span></button>
        <button type="button" class="mk-driver-cell ${activeLens === "zoo" ? "is-lens-active" : ""}" data-driver-lens="zoo"><span class="mk-driver-lbl">ZOO</span><span class="mk-driver-val">${fmtSigned(drivers.zoo)}</span></button>
        <button type="button" class="mk-driver-cell ${activeLens === "mier" ? "is-lens-active" : ""}" data-driver-lens="mier"><span class="mk-driver-lbl">MIER</span><span class="mk-driver-val">${fmtSigned(drivers.mier)}</span></button>
        <button type="button" class="mk-driver-cell ${activeLens === "doom" ? "is-lens-active" : ""}" data-driver-lens="doom"><span class="mk-driver-lbl">DOOM</span><span class="mk-driver-val">${fmtSigned(drivers.doom)}</span></button>
      `;
    }
    if (countsLine) {
      const evtCount = payload.stats && Number.isFinite(payload.stats.eventsCount)
        ? payload.stats.eventsCount
        : (Array.isArray(payload.beacons) ? payload.beacons.length : 0);
      const artCount = payload.stats && Number.isFinite(payload.stats.articlesCount)
        ? payload.stats.articlesCount
        : 0;
      countsLine.textContent = artCount > 0 ? `${evtCount} evt · ${artCount} art.` : `${evtCount} gebeurtenissen`;
    }
  }

  function updateActiveHillDisplay() {
    const hills = (currentPayload && currentPayload.hills) || THEMES;
    const found = hills.find((h) => String(h.id) === String(activeHillId) || h.slug === activeHillId);
    if (activeHillNameEl && found) {
      activeHillNameEl.textContent = found.name;
    }
    const pills = hillsStrip.querySelectorAll("[data-hill-id]");
    pills.forEach((pill) => {
      const hid = pill.getAttribute("data-hill-id");
      pill.classList.toggle("is-active", String(hid) === String(activeHillId));
    });
  }

  function getConnectedLinksForTheme(themeSlug) {
    const hills = (currentPayload && currentPayload.hills) || THEMES;
    return NEURAL_LINKS.filter((l) => l.from === themeSlug || l.to === themeSlug).map((l) => {
      const targetSlug = l.from === themeSlug ? l.to : l.from;
      const targetHill = hills.find((h) => h.slug === targetSlug) || THEME_BY_ID.get(targetSlug);
      return {
        ...l,
        direction: l.from === themeSlug ? "stuurt aan ->" : "<- gevoed door",
        targetSlug,
        targetName: targetHill ? targetHill.name.split("&")[0].split("(")[0].trim() : targetSlug
      };
    });
  }

  function openDrawer(beacon) {
    if (!beacon) return;
    selectedBeacon = beacon;
    selectedHill = null;
    activeHillId = beacon.hillId;
    updateActiveHillDisplay();

    const tierLabel = SOURCE_LABELS[beacon.source_tier] || beacon.source_tier || "Bron";
    const weight = Number.isFinite(beacon.max_source_weight) ? beacon.max_source_weight.toFixed(2) : "0.80";
    const dateLabel = beacon.occurred_at ? fmtDateShort(beacon.occurred_at) : "";
    const isOverride = beacon.status === "manual_override";
    const isRecent = Boolean(beacon.isRecent || beacon.is_live);
    const confidence = Number.isFinite(beacon.confidence) ? beacon.confidence : 1.0;
    const confPct = Math.round(confidence * 100);
    const agreeCount = confidence >= 0.9 ? "3/3" : (confidence >= 0.6 ? "2/3" : "1/3");
    const confColor = confidence >= 0.9 ? "#009B48" : (confidence >= 0.6 ? "#FBBA00" : "#FF3521");

    const scores = beacon.scores || { gov: 0, zoo: 0, mier: 0, doom: 0 };
    const articles = Array.isArray(beacon.articles) ? beacon.articles : [];
    const connections = getConnectedLinksForTheme(beacon.themeSlug);

    const rawRuns = Array.isArray(beacon.runs) && beacon.runs.length > 0
      ? beacon.runs
      : [
          { run_index: 1, model_id: "run-1", scores, rationale: beacon.rationale_nl },
          { run_index: 2, model_id: "run-2", scores, rationale: beacon.rationale_nl },
          { run_index: 3, model_id: "run-3", scores, rationale: beacon.rationale_nl }
        ];
    const runs = rawRuns.slice(0, 3).map((r, idx) => normalizeBeaconRun(r, idx, beacon));

    drawerBadges.innerHTML = `
      ${isRecent ? `<span class="mk-tag-solid is-new">NIEUW</span>` : ""}
      <span class="mk-meta-theme" style="color:${escapeHtml(beacon.colorHex || "#FBBA00")};">
        <span class="mk-meta-swatch" style="background:${escapeHtml(beacon.colorHex || "#FBBA00")};"></span>
        <span>${escapeHtml(beacon.themeName || beacon.themeSlug || "Thema")}</span>
      </span>
      <span class="mk-meta-inline">${escapeHtml(tierLabel)} · w=${weight}${dateLabel ? ` · ${escapeHtml(dateLabel)}` : ""}</span>
      ${isOverride ? `<span class="mk-tag-solid is-override">Handmatig gecorrigeerd</span>` : ""}
    `;

    drawerTitle.textContent = beacon.title_nl || beacon.slug || "Gebeurtenis";

    drawerBody.innerHTML = `
      <p class="mk-drawer-summary">${escapeHtml(beacon.summary_nl || beacon.rationale_nl || "")}</p>

      ${isOverride && beacon.override_note ? `
        <div class="mk-override-note">
          <strong>Redactie-audit:</strong> ${escapeHtml(beacon.override_note)}
        </div>
      ` : ""}

      <div class="mk-score-strip">
        <div class="mk-score-chip"><span>GOV</span><strong>${fmtIntSigned(scores.gov)}</strong></div>
        <div class="mk-score-chip"><span>ZOO</span><strong>${fmtIntSigned(scores.zoo)}</strong></div>
        <div class="mk-score-chip"><span>MIER</span><strong>${fmtIntSigned(scores.mier)}</strong></div>
        <div class="mk-score-chip"><span>DOOM</span><strong>${fmtIntSigned(scores.doom)}</strong></div>
      </div>

      <div>
        <p class="mk-section-kicker" style="margin-bottom:7px;">Onderliggende artikels (${articles.length})</p>
        ${articles.length > 0 ? `
          <div class="mk-article-list">
            ${articles.map((art) => {
              const pub = art.publisher || SOURCE_LABELS[art.source_category] || "Bron";
              const artDate = art.published_at ? fmtDateShort(art.published_at) : "";
              const safeUrl = art.canonical_url || art.url || "";
              return `
                <div class="mk-article-card">
                  <div class="mk-article-meta">
                    <span style="color:#FBBA00;font-weight:700;">${escapeHtml(pub)}</span>
                    <span>${escapeHtml(artDate)}</span>
                  </div>
                  ${safeUrl
                    ? `<a class="mk-article-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(art.title || "Lees artikel")} &#8599;</a>`
                    : `<div class="mk-article-link">${escapeHtml(art.title || "Artikel")}</div>`}
                  ${art.summary ? `<p class="mk-article-sum">${escapeHtml(art.summary)}</p>` : ""}
                </div>
              `;
            }).join("")}
          </div>
        ` : `<div style="font-size:12px;color:#8C95A6;">Geen afzonderlijke bronartikels gekoppeld.</div>`}
      </div>

      <div>
        <p class="mk-section-kicker" style="margin-bottom:7px;">Neurale verbindingen</p>
        <div class="mk-neuron-list">
          ${beacon.themeSlug !== "rsi" && (beacon.connectsToRsi || Number(scores.mier || 0) >= 1 || Number(scores.doom || 0) >= 2) ? `
            <button type="button" class="mk-neuron-chip" data-jump-hill="rsi">
              <div class="mk-neuron-route">
                <span style="color:#FBBA00;">-> RSI · Centrale Kern</span>
                <span style="color:#8C95A6;font-size:10px;">Spring over neuron</span>
              </div>
              <div class="mk-neuron-desc">Voedt rechtstreeks het signaal op Recursieve Zelfverbetering en versnellingsdruk.</div>
            </button>
          ` : ""}
          ${connections.slice(0, 3).map((c) => `
            <button type="button" class="mk-neuron-chip" data-jump-hill="${escapeHtml(c.targetSlug)}">
              <div class="mk-neuron-route">
                <span style="color:${escapeHtml(c.color)};">${escapeHtml(c.direction)} ${escapeHtml(c.targetName)}</span>
                <span style="color:#8C95A6;font-size:10px;">Bekijk knooppunt</span>
              </div>
              <div class="mk-neuron-desc">${escapeHtml(c.label)}</div>
            </button>
          `).join("")}
        </div>
      </div>

      <div class="mk-agreement-box">
        <div class="mk-agreement-head">
          <span>LLM-overeenstemming</span>
          <span style="color:${confColor};font-weight:700;">${confPct}% (${agreeCount} runs)</span>
        </div>
        <div class="mk-agreement-bar">
          <div class="mk-agreement-fill" style="width:${confPct}%;background:${confColor};"></div>
        </div>
      </div>

      <p class="mk-section-kicker">3 Onafhankelijke LLM-beoordelingen</p>
      ${runs.map((r) => `
        <div class="mk-run-card">
          <div class="mk-run-top">
            <strong style="color:#FFFFFF;">Run ${r.runIndex}</strong>
            <span style="color:#8C95A6;">${escapeHtml(r.modelId)}</span>
          </div>
          <div class="mk-run-scores">
            <span>gov ${fmtIntSigned(r.scores.gov)}</span>
            <span>·</span>
            <span>zoo ${fmtIntSigned(r.scores.zoo)}</span>
            <span>·</span>
            <span>mier ${fmtIntSigned(r.scores.mier)}</span>
            <span>·</span>
            <span>doom ${fmtIntSigned(r.scores.doom)}</span>
          </div>
          <p class="mk-run-rationale">${escapeHtml(r.rationale)}</p>
        </div>
      `).join("")}
    `;

    drawerFoot.style.display = "flex";
    dossierBtn.textContent = "Open volledig dossier ->";
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    if (recentDock) recentDock.classList.add("is-hidden-for-drawer");
  }

  function openHillDrawer(hill) {
    if (!hill) return;
    selectedHill = hill;
    selectedBeacon = null;
    activeHillId = hill.id;
    updateActiveHillDisplay();

    const isRsi = hill.slug === "rsi";
    const themeMeta = THEME_BY_ID.get(hill.slug);
    const desc = hill.description_nl || (themeMeta && themeMeta.description_nl) || "";
    const links = getConnectedLinksForTheme(hill.slug);
    const beacons = (currentPayload && Array.isArray(currentPayload.beacons) ? currentPayload.beacons : [])
      .filter((b) => String(b.hillId) === String(hill.id) || b.themeSlug === hill.slug);

    drawerBadges.innerHTML = `
      <span class="mk-meta-theme" style="color:${isRsi ? "#FBBA00" : escapeHtml(hill.accentHex || "#FBBA00")};">
        <span class="mk-meta-swatch" style="background:${isRsi ? "#FBBA00" : escapeHtml(hill.accentHex || "#FBBA00")};"></span>
        <span>${isRsi ? "RSI · CENTRALE KERN" : "THEMA-ANKERPUNT"}</span>
      </span>
      <span class="mk-meta-inline">Driver: ${escapeHtml(String(hill.dominantDriver || "doom").toUpperCase())} · ${beacons.length} gebeurtenis${beacons.length === 1 ? "" : "sen"}</span>
    `;

    drawerTitle.textContent = hill.name || (themeMeta && themeMeta.name) || "Thema";

    drawerBody.innerHTML = `
      <p class="mk-drawer-summary">${escapeHtml(desc)}</p>

      ${isRsi ? `
        <div class="mk-override-note">
          <strong>Centrale versneller:</strong> Wanneer AI zelf onderzoek en code verbetert, stijgen de impulsen naar misalignment, lab-race, cybersecurity en machtsovername gelijktijdig.
        </div>
      ` : ""}

      <div>
        <p class="mk-section-kicker" style="margin-bottom:7px;">Verbonden neuronen (${links.length} causale paden)</p>
        <div class="mk-neuron-list">
          ${links.map((c) => `
            <button type="button" class="mk-neuron-chip" data-jump-hill="${escapeHtml(c.targetSlug)}">
              <div class="mk-neuron-route">
                <span style="color:${escapeHtml(c.color)};">${escapeHtml(c.direction)} ${escapeHtml(c.targetName)}</span>
                <span style="color:#8C95A6;font-size:10px;">Vlieg langs synaps</span>
              </div>
              <div class="mk-neuron-desc">${escapeHtml(c.label)}</div>
            </button>
          `).join("")}
        </div>
      </div>

      <div>
        <p class="mk-section-kicker" style="margin-bottom:7px;">Verankerde gebeurtenissen &amp; artikels (${beacons.length})</p>
        ${beacons.length > 0 ? `
          <div class="mk-neuron-list">
            ${beacons.map((b) => {
              const artCount = Array.isArray(b.articles) && b.articles.length > 0 ? b.articles.length : 1;
              return `
                <button type="button" class="mk-neuron-chip" data-jump-beacon="${escapeHtml(b.slug)}">
                  <div class="mk-neuron-route">
                    <span style="color:${escapeHtml(b.colorHex || "#FBBA00")};">${escapeHtml(fmtDateShort(b.occurred_at))}</span>
                    <span style="color:#D0D3D8;font-size:10px;">${artCount} art. · Bekijk 3 LLM-runs</span>
                  </div>
                  <div class="mk-neuron-desc" style="color:#FFFFFF;font-weight:700;">${escapeHtml(b.title_nl || b.slug)}</div>
                </button>
              `;
            }).join("")}
          </div>
        ` : `<div style="font-size:12px;color:#8C95A6;">Nog geen gebeurtenissen verankerd op deze piek.</div>`}
      </div>
    `;

    drawerFoot.style.display = "flex";
    dossierBtn.textContent = isRsi ? "Activeer RSI-netwerk lens" : "Focus op overzicht";
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    if (recentDock) recentDock.classList.add("is-hidden-for-drawer");
  }

  function closeDrawer() {
    selectedBeacon = null;
    selectedHill = null;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    sceneCtrl.setSelectedSlug(null);
    if (recentDock) recentDock.classList.remove("is-hidden-for-drawer");
  }

  const sceneCtrl = createMotorkapScene(canvasLayer, {
    variant: "full",
    mode: currentMode,
    initialAutopilot: true,
    onHoverBeacon(beacon, pos) {
      if (!hoverTip) return;
      if (!beacon || !pos) {
        hoverTip.style.display = "none";
        return;
      }
      const artCount = Array.isArray(beacon.articles) && beacon.articles.length > 0 ? beacon.articles.length : 1;
      hoverTip.innerHTML = `
        <div style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:${escapeHtml(beacon.colorHex || "#FBBA00")};text-transform:uppercase;margin-bottom:2px;">
          ${escapeHtml(beacon.themeName || beacon.themeSlug)} · ${artCount} art.
        </div>
        <div style="font-size:12.5px;font-weight:700;color:#FFFFFF;line-height:1.3;">
          ${escapeHtml(beacon.title_nl || beacon.slug)}
        </div>
        <div style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:#8C95A6;margin-top:3px;">
          Klik voor artikels &amp; 3 LLM-runs
        </div>
      `;
      hoverTip.style.left = Math.max(140, Math.min(page.clientWidth - 140, pos.x)) + "px";
      hoverTip.style.top = Math.max(100, pos.y) + "px";
      hoverTip.style.display = "block";
    },
    onSelectBeacon(beacon) {
      openDrawer(beacon);
    },
    onSelectHill(hill) {
      openHillDrawer(hill);
    },
    onCameraStateChange(camState) {
      if (typeof camState.autopilot === "boolean" && camState.autopilot !== autopilot) {
        autopilot = camState.autopilot;
        updateFlightButtons();
      }
      if (camState.activeHillId && String(camState.activeHillId) !== String(activeHillId)) {
        activeHillId = camState.activeHillId;
        updateActiveHillDisplay();
      }
      if (Number.isFinite(camState.headingDeg) && compassWrap) {
        const needle = compassWrap.querySelector('[data-role="compass-needle"]');
        if (needle) {
          needle.setAttribute("transform", `rotate(${camState.headingDeg} 40 40)`);
        }
      }
    }
  });

  async function loadMotorkapData() {
    if (destroyed) return;
    if (abortController) abortController.abort();
    abortController = typeof AbortController !== "undefined" ? new AbortController() : null;

    const url = withBase(`/api/v1/motorkap?group=${encodeURIComponent(currentGroup)}&mode=${encodeURIComponent(currentMode)}`);
    try {
      const res = await fetch(url, abortController ? { signal: abortController.signal } : undefined);
      if (!res.ok) return;
      const payload = await res.json();
      if (destroyed) return;
      currentPayload = payload;
      sceneCtrl.setMode(currentMode);
      sceneCtrl.setData(payload);
      renderHillsStrip();
      renderRecentDock(payload);
      updateInstrumentHud(payload);
      updateActiveHillDisplay();

      // Handle initial deep-links (?focus=<slug> or ?hill=<slug>)
      if (pendingFocusSlug) {
        const targetBeacon = (payload.beacons || []).find((b) => b.slug === pendingFocusSlug);
        pendingFocusSlug = "";
        if (targetBeacon) {
          sceneCtrl.flyToBeacon(targetBeacon.slug);
          openDrawer(targetBeacon);
        }
      } else if (pendingHillSlug) {
        const targetHill = (payload.hills || []).find((h) => h.slug === pendingHillSlug || String(h.id) === String(pendingHillSlug));
        pendingHillSlug = "";
        if (targetHill) {
          sceneCtrl.flyToHill(targetHill.id);
          openHillDrawer(targetHill);
        }
      }
    } catch (_err) {
      // Remain operational with default fallback hills
    }
  }

  // Event wiring
  backBtn.addEventListener("click", () => go("/"));
  drawerClose.addEventListener("click", closeDrawer);
  if (t50Toggle && t50Help) {
    t50Toggle.addEventListener("click", () => {
      const nextHidden = !t50Help.hidden;
      t50Help.hidden = nextHidden;
      t50Toggle.setAttribute("aria-expanded", String(!nextHidden));
    });
  }
  if (t50FaqLink) {
    t50FaqLink.addEventListener("click", () => go("/faq"));
  }

  dossierBtn.addEventListener("click", () => {
    if (selectedBeacon && selectedBeacon.slug) {
      go("/gebeurtenis/" + encodeURIComponent(selectedBeacon.slug));
      return;
    }
    if (selectedHill && selectedHill.slug === "rsi") {
      setLens("rsi");
      closeDrawer();
      return;
    }
    closeDrawer();
    sceneCtrl.resetView();
  });

  resetViewBtn.addEventListener("click", () => {
    closeDrawer();
    setLens("all");
    sceneCtrl.resetView();
    autopilot = true;
    updateFlightButtons();
  });

  if (pulseRecentBtn) {
    pulseRecentBtn.addEventListener("click", () => {
      setLens("recent");
      sceneCtrl.triggerPulse("recent");
    });
  }

  if (recentDockList) {
    recentDockList.addEventListener("click", (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest("[data-recent-slug]") : null;
      if (!btn || !currentPayload) return;
      const slug = btn.getAttribute("data-recent-slug");
      const beacon = (currentPayload.beacons || []).find((b) => b.slug === slug);
      if (beacon) {
        sceneCtrl.flyToBeacon(beacon.slug);
        openDrawer(beacon);
      }
    });
  }

  drawerBody.addEventListener("click", (ev) => {
    const hillBtn = ev.target && ev.target.closest ? ev.target.closest("[data-jump-hill]") : null;
    if (hillBtn && currentPayload) {
      const hSlug = hillBtn.getAttribute("data-jump-hill");
      const hill = (currentPayload.hills || []).find((h) => h.slug === hSlug || String(h.id) === String(hSlug));
      if (hill) {
        sceneCtrl.flyToHill(hill.id);
        openHillDrawer(hill);
      }
      return;
    }
    const beaconBtn = ev.target && ev.target.closest ? ev.target.closest("[data-jump-beacon]") : null;
    if (beaconBtn && currentPayload) {
      const bSlug = beaconBtn.getAttribute("data-jump-beacon");
      const beacon = (currentPayload.beacons || []).find((b) => b.slug === bSlug);
      if (beacon) {
        sceneCtrl.flyToBeacon(beacon.slug);
        openDrawer(beacon);
      }
    }
  });

  modeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.getAttribute("data-mode") === "bayes" ? "bayes" : "news";
      if (nextMode === currentMode) return;
      currentMode = nextMode;
      updateModeButtons();
      sceneCtrl.setMode(currentMode);
      loadMotorkapData();
    });
  });

  flightBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextAuto = btn.getAttribute("data-flight") === "auto";
      autopilot = nextAuto;
      updateFlightButtons();
      sceneCtrl.setAutopilot(nextAuto);
    });
  });

  lensBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const lid = btn.getAttribute("data-lens") || "all";
      setLens(lid);
    });
  });

  if (driversGrid) {
    driversGrid.addEventListener("click", (ev) => {
      const cell = ev.target && ev.target.closest ? ev.target.closest("[data-driver-lens]") : null;
      if (!cell) return;
      const dl = cell.getAttribute("data-driver-lens");
      setLens(activeLens === dl ? "all" : dl);
    });
  }

  hillsStrip.addEventListener("click", (ev) => {
    const pill = ev.target && ev.target.closest ? ev.target.closest("[data-hill-id]") : null;
    if (!pill) return;
    const hillId = pill.getAttribute("data-hill-id");
    if (!hillId) return;
    activeHillId = hillId;
    autopilot = false;
    updateFlightButtons();
    updateActiveHillDisplay();
    sceneCtrl.flyToHill(hillId);

    if (currentPayload && Array.isArray(currentPayload.hills)) {
      const hill = currentPayload.hills.find((h) => String(h.id) === String(hillId) || h.slug === hillId);
      if (hill) openHillDrawer(hill);
    }
  });

  function onEscKey(ev) {
    if (ev.key === "Escape" && (selectedBeacon || selectedHill)) {
      closeDrawer();
    }
  }
  window.addEventListener("keydown", onEscKey);

  const desktopMq = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(min-width: 900px)")
    : null;
  const onShrinkToMobile = (e) => {
    if (!e.matches && !destroyed) {
      go(window.location.pathname + window.location.search);
    }
  };
  if (desktopMq && desktopMq.addEventListener) {
    desktopMq.addEventListener("change", onShrinkToMobile);
  }

  renderHillsStrip();
  updateModeButtons();
  updateFlightButtons();
  updateLensButtons();
  loadMotorkapData();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (abortController) {
        abortController.abort();
      }
      window.removeEventListener("keydown", onEscKey);
      if (desktopMq && desktopMq.removeEventListener) {
        desktopMq.removeEventListener("change", onShrinkToMobile);
      }
      sceneCtrl.destroy();
      containerEl.innerHTML = "";
    }
  };
}
