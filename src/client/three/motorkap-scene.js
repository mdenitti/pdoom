import * as THREE from "three";
import { THEMES } from "../../shared/schema.js";
import { computeCox, CURRENT_DRIVERS } from "../../shared/risk-engine.js";
import { createTextContourTexture, updateTextContourTexture } from "./text-contour-texture.js";
import { DEFAULT_HILL_COORDS, NEURAL_LINKS } from "./motorkap-constants.js";

export { DEFAULT_HILL_COORDS, NEURAL_LINKS };

const SYNTRA_SAFE_COLORS = [
  "#FF3521",
  "#FBBA00",
  "#009B48",
  "#8C95A6",
  "#FF6253",
  "#920000"
];

const THEME_BY_ID = new Map(THEMES.map((t) => [t.id, t]));

/**
 * Ensure any color used in 3D shaders/beacons stays strictly within the SyntraPXL palette (no purple, visible on dark #12151B).
 */
function sanitizeAccentHex(hex, fallbackIndex = 0) {
  if (typeof hex !== "string" || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return SYNTRA_SAFE_COLORS[fallbackIndex % SYNTRA_SAFE_COLORS.length];
  }
  const upper = hex.toUpperCase();
  if (upper === "#22262D" || upper === "#1A1D22" || upper === "#12151B" || upper === "#4E5460") {
    return "#8C95A6";
  }
  const r = parseInt(upper.slice(1, 3), 16);
  const g = parseInt(upper.slice(3, 5), 16);
  const b = parseInt(upper.slice(5, 7), 16);
  if (b > 95 && r > 70 && g < Math.min(r, b) * 0.75) {
    return SYNTRA_SAFE_COLORS[fallbackIndex % SYNTRA_SAFE_COLORS.length];
  }
  return upper;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateBadge(iso) {
  if (!iso) return "Recent";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const months = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  return `${String(d.getUTCDate()).padStart(2, "0")} ${months[d.getUTCMonth()] || ""}`.trim();
}

function getTopDriverChip(scores) {
  const s = scores || {};
  const entries = [
    { key: "DOOM", val: Number(s.doom || 0), color: "#FF3521" },
    { key: "ZOO", val: Number(s.zoo || 0), color: "#FBBA00" },
    { key: "MIER", val: Number(s.mier || 0), color: "#D0D3D8" },
    { key: "GOV", val: Number(s.gov || 0), color: "#009B48" }
  ];
  entries.sort((a, b) => Math.abs(b.val) - Math.abs(a.val));
  const top = entries[0];
  if (!top || top.val === 0) return { label: "NEUTRAAL", color: "#8C95A6" };
  return {
    label: `${top.key} ${top.val > 0 ? "+" : ""}${Math.round(top.val)}`,
    color: top.color
  };
}

function shortThemeTitle(name) {
  const raw = String(name || "").split("&")[0].split("(")[0].trim();
  return raw || "Thema";
}

function getDefaultCoordsForSlug(slug, idx = 0) {
  if (slug && DEFAULT_HILL_COORDS[slug]) {
    return DEFAULT_HILL_COORDS[slug];
  }
  const angle = (idx / 9) * Math.PI * 2;
  return { x: Math.cos(angle) * 30, z: Math.sin(angle) * 30 };
}

function buildDefaultHills(drivers = CURRENT_DRIVERS) {
  return THEMES.map((theme, idx) => {
    const pos = getDefaultCoordsForSlug(theme.id, idx);
    const dom = theme.primary_drivers[0] || "doom";
    const drvVal = Number.isFinite(drivers[dom]) ? drivers[dom] : 0.2;
    const baseHeight = (theme.id === "rsi" ? 10.5 : 7.5) + Math.max(0, drvVal) * 4.5 + (idx % 3) * 1.1;
    return {
      id: theme.id,
      slug: theme.id,
      name: theme.name,
      description_nl: theme.description_nl,
      accentHex: sanitizeAccentHex(theme.id === "rsi" ? "#FBBA00" : theme.accent_hex, idx),
      x: pos.x,
      z: pos.z,
      height: baseHeight,
      impact: drvVal,
      dominantDriver: dom,
      eventCount: 1,
      articleCount: 1
    };
  });
}

function normalizeData(rawData, forcedMode) {
  const data = rawData && typeof rawData === "object" ? rawData : {};
  const mode = forcedMode || data.mode || "news";
  const drivers = data.drivers || CURRENT_DRIVERS;
  const cox = data.cox || computeCox(drivers);
  const bayes = data.bayes || cox;
  const activeResult = data.activeResult || (mode === "bayes" ? bayes : cox);

  let hills = Array.isArray(data.hills) && data.hills.length > 0
    ? data.hills.map((h, idx) => {
        const slug = h.slug || (typeof h.id === "string" ? h.id : THEMES[idx % THEMES.length].id);
        const themeMeta = THEME_BY_ID.get(slug) || THEMES[idx % THEMES.length];
        const defPos = getDefaultCoordsForSlug(slug, idx);
        const rawAccent = slug === "rsi" ? "#FBBA00" : (h.accentHex || h.accent_hex || themeMeta.accent_hex);
        return {
          id: h.id || slug,
          slug,
          name: h.name || themeMeta.name,
          description_nl: h.description_nl || themeMeta.description_nl || "",
          accentHex: sanitizeAccentHex(rawAccent, idx),
          x: Number.isFinite(h.x) ? h.x : defPos.x,
          z: Number.isFinite(h.z) ? h.z : defPos.z,
          height: Number.isFinite(h.height) ? h.height : (slug === "rsi" ? 11.5 : 8.5),
          impact: Number.isFinite(h.impact) ? h.impact : 0.3,
          dominantDriver: h.dominantDriver || themeMeta.primary_drivers[0] || "doom",
          eventCount: Number.isFinite(h.eventCount) ? h.eventCount : 0,
          articleCount: 0
        };
      })
    : buildDefaultHills(drivers);

  // Normalize coordinate scale if compact coordinates are provided
  let maxAbsCoord = 0;
  for (let i = 0; i < hills.length; i++) {
    maxAbsCoord = Math.max(maxAbsCoord, Math.abs(hills[i].x), Math.abs(hills[i].z));
  }
  if (maxAbsCoord > 0 && maxAbsCoord <= 2.2) {
    hills = hills.map((h) => ({ ...h, x: h.x * 34, z: h.z * 34 }));
  } else if (maxAbsCoord > 2.2 && maxAbsCoord <= 14) {
    hills = hills.map((h) => ({ ...h, x: h.x * 3.0, z: h.z * 3.0 }));
  }

  const modeFactor = mode === "bayes"
    ? (bayes && cox && cox.probs && bayes.probs
        ? {
            zoo: (bayes.probs.zoo + 0.05) / (cox.probs.zoo + 0.05),
            mier: (bayes.probs.mier + 0.05) / (cox.probs.mier + 0.05),
            doom: (bayes.probs.doom + 0.05) / (cox.probs.doom + 0.05),
            gov: (bayes.probs.regie + 0.05) / (cox.probs.regie + 0.05)
          }
        : { zoo: 1.05, mier: 0.95, doom: 1.08, gov: 0.98 })
    : { zoo: 1, mier: 1, doom: 1, gov: 1 };

  hills = hills.map((h) => {
    const scale = Math.max(0.72, Math.min(1.42, modeFactor[h.dominantDriver] || 1));
    const minPeak = h.slug === "rsi" ? 8.5 : 4.5;
    return {
      ...h,
      targetHeight: Math.max(minPeak, Math.min(19.5, h.height * scale))
    };
  });

  const hillById = new Map();
  for (let i = 0; i < hills.length; i++) {
    hillById.set(hills[i].id, hills[i]);
    hillById.set(hills[i].slug, hills[i]);
  }

  const rawBeacons = Array.isArray(data.beacons) ? data.beacons : [];
  const hillCounters = new Map();
  let beacons = rawBeacons.map((b, idx) => {
    const hill = hillById.get(b.hillId) || hillById.get(b.themeSlug) || hills[idx % hills.length];
    const hKey = hill ? String(hill.id) : String(idx);
    const idxInHill = hillCounters.get(hKey) || 0;
    hillCounters.set(hKey, idxInHill + 1);

    const radius = 5.6 + idxInHill * 2.3;
    const angle = idxInHill * 2.39996 + idx * 0.7;
    const offsetX = Number.isFinite(b.offsetX) && Math.hypot(b.offsetX, b.offsetZ || 0) >= 3.2
      ? b.offsetX
      : Math.cos(angle) * radius;
    const offsetZ = Number.isFinite(b.offsetZ) && Math.hypot(b.offsetX || 0, b.offsetZ) >= 3.2
      ? b.offsetZ
      : Math.sin(angle) * radius;

    const articles = Array.isArray(b.articles) ? b.articles : [];
    const articleCount = articles.length > 0 ? articles.length : 1;
    if (hill) {
      hill.articleCount = (hill.articleCount || 0) + articleCount;
    }

    const occurredMs = b.occurred_at ? Date.parse(b.occurred_at) : 0;
    const scores = b.scores || { gov: 0, zoo: 0, mier: 0, doom: 0 };
    const connectsToRsi =
      (b.themeSlug === "rsi" || (hill && hill.slug === "rsi")) ||
      Number(scores.mier || 0) >= 1 ||
      Number(scores.doom || 0) >= 2;

    return {
      ...b,
      hillId: hill ? hill.id : b.hillId,
      themeSlug: b.themeSlug || (hill ? hill.slug : "misalignment"),
      themeName: b.themeName || (hill ? hill.name : "Thema"),
      worldX: (hill ? hill.x : 0) + offsetX,
      worldZ: (hill ? hill.z : 0) + offsetZ,
      colorHex: sanitizeAccentHex(b.colorHex || (hill && hill.accentHex), idx),
      articles,
      articleCount,
      scores,
      connectsToRsi,
      occurredMs: Number.isNaN(occurredMs) ? 0 : occurredMs,
      isRecent: Boolean(b.is_live)
    };
  });

  // Flag top 3 newest events + any live events as NIEUW
  const sortedIndices = beacons
    .map((b, idx) => ({ idx, ms: b.occurredMs }))
    .sort((a, b) => b.ms - a.ms);
  for (let i = 0; i < Math.min(3, sortedIndices.length); i++) {
    beacons[sortedIndices[i].idx].isRecent = true;
  }

  return {
    mode,
    group: data.group || "algemeen",
    drivers,
    cox,
    bayes,
    activeResult,
    stats: data.stats || {
      eventsCount: beacons.length,
      articlesCount: beacons.reduce((acc, item) => acc + item.articleCount, 0),
      milestonesCount: 18
    },
    hills,
    beacons
  };
}

/**
 * Deterministic rolling ridge + 9 Gaussian theme peaks height function.
 */
function evaluateTerrainHeight(x, z, hills) {
  let y =
    0.72 * Math.sin(x * 0.085 + 0.4) * Math.cos(z * 0.075 - 0.3) +
    0.48 * Math.sin(x * 0.16 - z * 0.13) +
    0.26 * Math.cos(x * 0.29 + z * 0.24) +
    1.15;

  const sigma2 = 2 * 9.2 * 9.2;
  for (let i = 0; i < hills.length; i++) {
    const h = hills[i];
    const dx = x - h.x;
    const dz = z - h.z;
    const d2 = dx * dx + dz * dz;
    const peak = Number.isFinite(h.currentHeight) ? h.currentHeight : h.targetHeight;
    y += peak * Math.exp(-d2 / sigma2);
  }
  return y;
}

function getDominantColorAt(x, z, hills, colorOut) {
  let totalWeight = 0.001;
  let r = 0;
  let g = 0;
  let b = 0;
  const tmp = new THREE.Color();
  const sigma2 = 2 * 13.0 * 13.0;

  for (let i = 0; i < hills.length; i++) {
    const h = hills[i];
    const dx = x - h.x;
    const dz = z - h.z;
    const w = Math.exp(-(dx * dx + dz * dz) / sigma2) * (0.6 + 0.05 * (h.targetHeight || 8));
    tmp.set(h.accentHex);
    r += tmp.r * w;
    g += tmp.g * w;
    b += tmp.b * w;
    totalWeight += w;
  }

  colorOut.setRGB(r / totalWeight, g / totalWeight, b / totalWeight);
}

// ---------- Spatial Label CSS Injection ----------

function injectSpatialLabelStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById("pdoom-motorkap-spatial-css")) return;

  const style = document.createElement("style");
  style.id = "pdoom-motorkap-spatial-css";
  style.textContent = `
    .mk-spatial-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 2;
      font-family: "Lato", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .mk-node-label {
      position: absolute;
      left: 0;
      top: 0;
      transform: translate(-50%, -100%);
      pointer-events: auto;
      cursor: pointer;
      user-select: none;
      transition: opacity 0.16s ease, border-color 0.15s ease, box-shadow 0.15s ease;
      will-change: transform, opacity;
      text-align: left;
      appearance: none;
      font-family: inherit;
    }
    .mk-node-label.is-hidden {
      opacity: 0 !important;
      pointer-events: none !important;
    }
    .mk-node-label.is-dimmed {
      opacity: 0.24;
    }
    .mk-node-label.is-rsi {
      background: #12151B;
      border: 1.5px solid #FBBA00;
      border-radius: 8px;
      padding: 7px 11px;
      min-width: 175px;
      max-width: 230px;
      color: #FFFFFF;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
    }
    .mk-node-label.is-rsi:hover,
    .mk-node-label.is-rsi.is-active {
      border-color: #FF3521;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.72);
    }
    .mk-node-label.is-hill {
      background: #1A1D22;
      border: 1px solid #343943;
      border-radius: 6px;
      padding: 5px 10px;
      color: #FFFFFF;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      white-space: nowrap;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
    }
    .mk-node-label.is-hill:hover,
    .mk-node-label.is-hill.is-active {
      border-color: #FBBA00;
      background: #22262D;
    }
    .mk-node-label.is-beacon {
      background: #12151B;
      border: 1px solid #343943;
      border-radius: 8px;
      padding: 6px 10px;
      width: 214px;
      color: #FFFFFF;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
    }
    .mk-node-label.is-beacon.is-recent {
      border-color: #FBBA00;
      box-shadow: 0 8px 26px rgba(0, 0, 0, 0.6);
    }
    .mk-node-label.is-beacon:hover,
    .mk-node-label.is-beacon.is-active {
      border-color: #FFFFFF;
      background: #1A1D22;
    }
    .mk-lbl-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
      display: inline-block;
    }
    .mk-lbl-pulse {
      animation: mk-dot-pulse 1.8s ease-in-out infinite;
    }
    @keyframes mk-dot-pulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.45); opacity: 0.7; }
    }
    .mk-lbl-rsi-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #FBBA00;
      margin-bottom: 2px;
    }
    .mk-lbl-rsi-title {
      font-size: 12.5px;
      font-weight: 900;
      color: #FFFFFF;
      line-height: 1.2;
    }
    .mk-lbl-rsi-meta {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      color: #D0D3D8;
      margin-top: 2px;
    }
    .mk-lbl-hill-name {
      font-size: 11.5px;
      font-weight: 700;
      color: #FFFFFF;
    }
    .mk-lbl-hill-meta {
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 10px;
      color: #8C95A6;
    }
    .mk-lbl-b-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 9.5px;
      margin-bottom: 3px;
    }
    .mk-lbl-new-pill {
      background: #FF3521;
      color: #FFFFFF;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 3px;
      letter-spacing: 0.05em;
    }
    .mk-lbl-date-pill {
      color: #8C95A6;
      font-weight: 600;
    }
    .mk-lbl-b-title {
      font-size: 11.5px;
      font-weight: 700;
      line-height: 1.25;
      color: #FFFFFF;
      margin-bottom: 4px;
    }
    .mk-lbl-b-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-family: "IBM Plex Mono", ui-monospace, monospace;
      font-size: 9.5px;
      color: #D0D3D8;
    }
  `;
  document.head.appendChild(style);
}

// ---------- Custom GLSL Shaders ----------

const TERRAIN_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uRsiIntensity;
  attribute vec3 aHillColor;
  attribute float aRidge;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vHillColor;
  varying float vElevation;
  varying float vRidge;

  void main() {
    vUv = uv;
    vHillColor = aHillColor;
    vRidge = aRidge;

    vec3 pos = position;
    float elevFactor = clamp(pos.y / 15.0, 0.0, 1.0);
    float wave = sin(pos.x * 0.12 + uTime * 0.78) * cos(pos.z * 0.12 - uTime * 0.62);
    float rDist = length(pos.xz);
    float rsiRipple = sin(rDist * 0.24 - uTime * 1.65) * exp(-rDist * 0.032) * (0.22 + 0.18 * uRsiIntensity);
    pos.y += wave * (0.10 + 0.24 * elevFactor) + rsiRipple;

    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    vElevation = pos.y;
    vNormal = normalize(normalMatrix * normal);

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const TERRAIN_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform sampler2D uTex;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uModeMix;
  uniform vec3 uHorizonWarm;
  uniform vec3 uHorizonRed;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying vec3 vHillColor;
  varying float vElevation;
  varying float vRidge;

  void main() {
    vec2 flowUv = vUv * vec2(2.4, 2.0) + vec2(uTime * 0.006, -uTime * 0.003);
    vec4 texSample = texture2D(uTex, flowUv);
    float texLuminance = dot(texSample.rgb, vec3(0.299, 0.587, 0.114));

    float bands = abs(fract(vElevation * 1.15) - 0.5);
    float contourLine = 1.0 - smoothstep(0.0, 0.055, bands);

    float fineBands = abs(fract(vElevation * 3.45) - 0.5);
    float fineLine = (1.0 - smoothstep(0.0, 0.045, fineBands)) * 0.34;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 norm = normalize(vNormal);
    float fresnel = pow(1.0 - clamp(abs(dot(norm, viewDir)), 0.0, 1.0), 2.3);

    float elevNorm = smoothstep(0.8, 15.5, vElevation);
    vec3 baseDark = mix(vec3(0.071, 0.082, 0.106), vec3(0.133, 0.149, 0.176), elevNorm);

    vec3 accentTint = mix(vHillColor, mix(uHorizonWarm, uHorizonRed, uModeMix * 0.55), 0.25);

    float ridgeBoost = 0.40 + 1.05 * elevNorm + 0.50 * fresnel;
    vec3 gridGlow = texSample.rgb * smoothstep(0.10, 0.70, texLuminance) * ridgeBoost * 0.92;
    vec3 contourGlow = accentTint * (contourLine * (0.48 + 0.72 * elevNorm) + fineLine * 0.42);
    vec3 rimGlow = mix(uHorizonWarm, uHorizonRed, 0.45) * fresnel * (0.32 + 0.50 * elevNorm);

    float dist = length(cameraPosition - vWorldPos);
    float horizonFactor = smoothstep(38.0, 96.0, dist) * (0.25 + 0.75 * elevNorm);
    vec3 horizonGlow = mix(uHorizonWarm, uHorizonRed, 0.45) * horizonFactor * 0.24;

    vec3 color = baseDark + gridGlow + contourGlow + rimGlow + horizonGlow;

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
  }
`;

const PARTICLE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;

  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vDist;

  void main() {
    vColor = aColor;
    vec3 pos = position;
    pos.x += sin(uTime * aSpeed * 0.35 + aPhase) * 0.38;
    pos.y += cos(uTime * aSpeed * 0.55 + aPhase * 1.3) * 0.24;
    pos.z += cos(uTime * aSpeed * 0.30 + aPhase * 0.7) * 0.38;

    vTwinkle = 0.35 + 0.55 * (0.5 + 0.5 * sin(uTime * (1.1 + aSpeed) + aPhase));

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    vDist = -mvPosition.z;
    gl_PointSize = clamp((aSize * uPixelRatio * 88.0) / max(1.0, -mvPosition.z), 1.0, 14.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLE_FRAGMENT_SHADER = `
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vDist;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float alpha = smoothstep(0.5, 0.08, d) * vTwinkle * 0.52;
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);
    vec3 col = mix(vColor, uFogColor, clamp(fogFactor, 0.0, 0.92));
    gl_FragColor = vec4(col, alpha * (1.0 - clamp(fogFactor, 0.0, 0.9)));
  }
`;

const IMPULSE_VERTEX_SHADER = `
  uniform float uPixelRatio;
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp((aSize * uPixelRatio * 135.0) / max(1.0, -mvPosition.z), 2.5, 22.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const IMPULSE_FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.04, d);
    gl_FragColor = vec4(vColor, core * vAlpha);
  }
`;

// ---------- Graceful SVG Topographic Fallback (when WebGL is unavailable) ----------

function createFallbackSvgScene(container, initialState, callbacks) {
  let state = initialState;
  let activeHillId = state.hills[0] ? state.hills[0].id : "rsi";
  let activeLens = "all";
  let selectedSlug = null;
  let autopilot = true;
  let paused = false;

  const wrapper = document.createElement("div");
  wrapper.style.cssText = [
    "position: relative",
    "width: 100%",
    "height: 100%",
    "background: radial-gradient(circle at 50% 45%, #22262D 0%, #1A1D22 52%, #12151B 100%)",
    "overflow: hidden",
    "user-select: none"
  ].join(";");

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 1000 560");
  svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
  svg.style.cssText = "width:100%;height:100%;display:block;";
  wrapper.appendChild(svg);

  function mapCoord(x, z) {
    return { px: 500 + x * 9.5, py: 280 + z * 6.2 };
  }

  function renderSvg() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    // Subtle wave grid lines
    for (let y = 56; y <= 504; y += 56) {
      const line = document.createElementNS(svgNS, "line");
      line.setAttribute("x1", "0");
      line.setAttribute("y1", String(y));
      line.setAttribute("x2", "1000");
      line.setAttribute("y2", String(y));
      line.setAttribute("stroke", "rgba(140,149,166,0.08)");
      line.setAttribute("stroke-width", "1");
      svg.appendChild(line);
    }

    const hillBySlug = new Map();
    state.hills.forEach((h) => hillBySlug.set(h.slug, h));

    // Neural pathways between hills
    NEURAL_LINKS.forEach((link) => {
      const hFrom = hillBySlug.get(link.from);
      const hTo = hillBySlug.get(link.to);
      if (!hFrom || !hTo) return;
      const p1 = mapCoord(hFrom.x, hFrom.z);
      const p2 = mapCoord(hTo.x, hTo.z);
      const path = document.createElementNS(svgNS, "path");
      const mx = (p1.px + p2.px) / 2;
      const my = (p1.py + p2.py) / 2 - 22;
      path.setAttribute("d", `M ${p1.px} ${p1.py} Q ${mx} ${my} ${p2.px} ${p2.py}`);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", link.color);
      path.setAttribute("stroke-width", link.kind === "rsi" ? "2" : "1.2");
      path.setAttribute("stroke-opacity", activeLens === "rsi" && link.kind !== "rsi" ? "0.14" : "0.52");
      svg.appendChild(path);
    });

    // Concentric hill contour rings & clickable theme hubs
    state.hills.forEach((hill) => {
      const { px, py } = mapCoord(hill.x, hill.z);
      const isRsi = hill.slug === "rsi";
      const isSelected = hill.id === activeHillId || hill.slug === activeHillId;
      for (let ring = 3; ring >= 1; ring--) {
        const el = document.createElementNS(svgNS, "ellipse");
        el.setAttribute("cx", String(px));
        el.setAttribute("cy", String(py));
        el.setAttribute("rx", String(ring * (isRsi ? 28 : 20) + (hill.targetHeight || 8) * 1.2));
        el.setAttribute("ry", String(ring * (isRsi ? 16 : 11) + (hill.targetHeight || 8) * 0.7));
        el.setAttribute("fill", "none");
        el.setAttribute("stroke", hill.accentHex);
        el.setAttribute("stroke-opacity", isSelected || isRsi ? "0.45" : "0.18");
        el.setAttribute("stroke-width", isRsi && ring === 1 ? "2.4" : "1.2");
        svg.appendChild(el);
      }

      const g = document.createElementNS(svgNS, "g");
      g.style.cursor = "pointer";
      const hub = document.createElementNS(svgNS, "circle");
      hub.setAttribute("cx", String(px));
      hub.setAttribute("cy", String(py));
      hub.setAttribute("r", isRsi ? "9" : "6");
      hub.setAttribute("fill", hill.accentHex);
      hub.setAttribute("stroke", "#FFFFFF");
      hub.setAttribute("stroke-width", isRsi ? "2" : "1.2");

      const label = document.createElementNS(svgNS, "text");
      label.setAttribute("x", String(px));
      label.setAttribute("y", String(py + (isRsi ? 24 : 20)));
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("fill", isRsi ? "#FBBA00" : "#D0D3D8");
      label.setAttribute("font-family", "IBM Plex Mono, monospace");
      label.setAttribute("font-size", isRsi ? "12" : "10.5");
      label.setAttribute("font-weight", isRsi ? "700" : "600");
      label.textContent = isRsi ? "RSI · KERN" : shortThemeTitle(hill.name);

      g.appendChild(hub);
      g.appendChild(label);
      g.addEventListener("click", () => {
        activeHillId = hill.id;
        if (callbacks.onSelectHill) callbacks.onSelectHill(hill);
        renderSvg();
      });
      svg.appendChild(g);
    });

    // Clickable event beacons
    state.beacons.forEach((beacon) => {
      const { px, py } = mapCoord(beacon.worldX, beacon.worldZ);
      const g = document.createElementNS(svgNS, "g");
      g.style.cursor = "pointer";

      const dot = document.createElementNS(svgNS, "circle");
      dot.setAttribute("cx", String(px));
      dot.setAttribute("cy", String(py - 16));
      dot.setAttribute("r", beacon.slug === selectedSlug ? "8" : "5.5");
      dot.setAttribute("fill", beacon.colorHex);
      dot.setAttribute("stroke", beacon.isRecent ? "#FBBA00" : "#FFFFFF");
      dot.setAttribute("stroke-width", "1.5");

      const stem = document.createElementNS(svgNS, "line");
      stem.setAttribute("x1", String(px));
      stem.setAttribute("y1", String(py));
      stem.setAttribute("x2", String(px));
      stem.setAttribute("y2", String(py - 16));
      stem.setAttribute("stroke", beacon.colorHex);
      stem.setAttribute("stroke-width", "2");

      g.appendChild(stem);
      g.appendChild(dot);

      g.addEventListener("mouseenter", (ev) => {
        if (callbacks.onHoverBeacon) {
          const rect = wrapper.getBoundingClientRect();
          callbacks.onHoverBeacon(beacon, {
            x: ev.clientX - rect.left,
            y: ev.clientY - rect.top
          });
        }
      });
      g.addEventListener("mouseleave", () => {
        if (callbacks.onHoverBeacon) callbacks.onHoverBeacon(null, null);
      });
      g.addEventListener("click", () => {
        selectedSlug = beacon.slug;
        activeHillId = beacon.hillId;
        if (callbacks.onSelectBeacon) callbacks.onSelectBeacon(beacon);
        renderSvg();
      });
      svg.appendChild(g);
    });
  }

  renderSvg();
  container.appendChild(wrapper);

  return {
    isFallback: true,
    setData(newRawData) {
      state = normalizeData(newRawData, state.mode);
      renderSvg();
    },
    setMode(mode) {
      state = normalizeData(state, mode);
      renderSvg();
    },
    setLens(lens) {
      activeLens = lens || "all";
      renderSvg();
    },
    setAutopilot(enabled) {
      autopilot = !!enabled;
      if (callbacks.onCameraStateChange) {
        callbacks.onCameraStateChange({ autopilot, activeHillId, headingDeg: 0, altitude: 18, lens: activeLens });
      }
    },
    flyToHill(hillId) {
      activeHillId = hillId;
      renderSvg();
      if (callbacks.onCameraStateChange) {
        callbacks.onCameraStateChange({ autopilot, activeHillId, headingDeg: 0, altitude: 16, lens: activeLens });
      }
    },
    flyToBeacon(slug) {
      selectedSlug = slug;
      const b = state.beacons.find((item) => item.slug === slug);
      if (b) activeHillId = b.hillId;
      renderSvg();
    },
    resetView() {
      selectedSlug = null;
      activeHillId = "rsi";
      autopilot = true;
      renderSvg();
    },
    triggerPulse() {},
    setSelectedSlug(slug) {
      selectedSlug = slug || null;
      renderSvg();
    },
    setPaused(nextPaused) {
      paused = !!nextPaused;
    },
    resize() {},
    destroy() {
      if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
      void paused;
    }
  };
}

// ---------- Main Three.js 3D Neural Wave Motorkap Scene ----------

/**
 * Create the interactive Three.js 3D wave terrain, RSI core, neural pathways, pulsing anchors,
 * readable projected spatial labels, and orbit/glide camera controller.
 */
export function createMotorkapScene(canvasOrContainer, options = {}) {
  const variant = options.variant === "teaser" ? "teaser" : "full";
  const callbacks = {
    onSelectBeacon: typeof options.onSelectBeacon === "function" ? options.onSelectBeacon : null,
    onSelectHill: typeof options.onSelectHill === "function" ? options.onSelectHill : null,
    onHoverBeacon: typeof options.onHoverBeacon === "function" ? options.onHoverBeacon : null,
    onCameraStateChange: typeof options.onCameraStateChange === "function" ? options.onCameraStateChange : null
  };

  let state = normalizeData(options.data, options.mode);
  state.hills.forEach((h) => {
    h.currentHeight = h.targetHeight;
  });

  const isCanvas = typeof HTMLCanvasElement !== "undefined" && canvasOrContainer instanceof HTMLCanvasElement;
  const container = isCanvas ? (canvasOrContainer.parentElement || document.body) : canvasOrContainer;

  if (!container) {
    throw new Error("createMotorkapScene requires a valid DOM canvas or container element.");
  }

  let renderer;
  let canvas;
  let createdCanvas = false;

  try {
    if (isCanvas) {
      canvas = canvasOrContainer;
    } else {
      canvas = document.createElement("canvas");
      canvas.style.cssText = "width:100%;height:100%;display:block;outline:none;touch-action:none;";
      container.appendChild(canvas);
      createdCanvas = true;
    }

    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    const gl = renderer.getContext();
    if (!gl) {
      throw new Error("WebGL context is null.");
    }
  } catch (_err) {
    if (createdCanvas && canvas && canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
    return createFallbackSvgScene(container, state, callbacks);
  }

  injectSpatialLabelStyles();

  // Ensure spatial layer sits cleanly over canvas
  if (getComputedStyle(container).position === "static") {
    container.style.position = "relative";
  }
  const spatialLayer = document.createElement("div");
  spatialLayer.className = "mk-spatial-layer";
  container.appendChild(spatialLayer);

  const width = Math.max(container.clientWidth || 800, 120);
  const height = Math.max(container.clientHeight || 480, 120);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor("#12151B", 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#12151B");
  const fogDensity = 0.0078;
  scene.fog = new THREE.FogExp2("#12151B", fogDensity);

  const camera = new THREE.PerspectiveCamera(50, width / height, 0.25, 300);

  const contourTexture = createTextContourTexture({
    events: state.beacons,
    drivers: state.drivers,
    t50: state.activeResult ? state.activeResult.t50 : 6.6,
    lambdaTotal: state.activeResult ? state.activeResult.lambdaTotal : 0.105
  });
  if (contourTexture && renderer.capabilities) {
    contourTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4);
  }

  // ---------- 1. Sculpted 9-Hill Wave Terrain Mesh ----------
  const segments = variant === "teaser" ? 96 : 160;
  const terrainSize = 136;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const vertexCount = posAttr.count;
  const targetYs = new Float32Array(vertexCount);
  const hillColors = new Float32Array(vertexCount * 3);
  const ridgeValues = new Float32Array(vertexCount);
  const tmpColor = new THREE.Color();

  function populateTerrainTargets(isInitial = false) {
    for (let i = 0; i < vertexCount; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const ty = evaluateTerrainHeight(vx, vz, state.hills);
      targetYs[i] = ty;
      if (isInitial) {
        posAttr.setY(i, ty);
      }
      getDominantColorAt(vx, vz, state.hills, tmpColor);
      hillColors[i * 3] = tmpColor.r;
      hillColors[i * 3 + 1] = tmpColor.g;
      hillColors[i * 3 + 2] = tmpColor.b;
      ridgeValues[i] = Math.min(1, Math.max(0, ty / 16));
    }
    if (isInitial) {
      posAttr.needsUpdate = true;
      terrainGeo.computeVertexNormals();
    }
  }

  populateTerrainTargets(true);
  terrainGeo.setAttribute("aHillColor", new THREE.BufferAttribute(hillColors, 3));
  terrainGeo.setAttribute("aRidge", new THREE.BufferAttribute(ridgeValues, 1));

  function computeRsiIntensity(drivers) {
    const d = drivers || {};
    return Math.min(2.0, Math.max(0.25, 0.55 + Math.abs(Number(d.mier || 0)) * 0.4 + Math.abs(Number(d.doom || 0)) * 0.3));
  }

  const terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRsiIntensity: { value: computeRsiIntensity(state.drivers) },
      uTex: { value: contourTexture },
      uFogColor: { value: new THREE.Color("#12151B") },
      uFogDensity: { value: fogDensity },
      uModeMix: { value: state.mode === "bayes" ? 1 : 0 },
      uHorizonWarm: { value: new THREE.Color("#FBBA00") },
      uHorizonRed: { value: new THREE.Color("#FF3521") }
    },
    vertexShader: TERRAIN_VERTEX_SHADER,
    fragmentShader: TERRAIN_FRAGMENT_SHADER
  });

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  scene.add(terrainMesh);

  // ---------- 2. Subtle Atmospheric Particle Cloud ----------
  const particleCount = variant === "teaser" ? 2600 : 6500;
  const particleGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(particleCount * 3);
  const pOffsets = new Float32Array(particleCount);
  const pSizes = new Float32Array(particleCount);
  const pPhases = new Float32Array(particleCount);
  const pSpeeds = new Float32Array(particleCount);
  const pColors = new Float32Array(particleCount * 3);

  const paletteColors = [
    new THREE.Color("#FBBA00"),
    new THREE.Color("#FF3521"),
    new THREE.Color("#009B48"),
    new THREE.Color("#8C95A6"),
    new THREE.Color("#FFFFFF")
  ];

  let seed = 133742;
  function rand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (let i = 0; i < particleCount; i++) {
    const px = (rand() - 0.5) * 124;
    const pz = (rand() - 0.5) * 124;
    const baseTerrainY = evaluateTerrainHeight(px, pz, state.hills);
    const heightAbove = 0.4 + Math.pow(rand(), 1.7) * 11.0;

    pOffsets[i] = heightAbove;
    pPos[i * 3] = px;
    pPos[i * 3 + 1] = baseTerrainY + heightAbove;
    pPos[i * 3 + 2] = pz;

    pSizes[i] = 0.65 + rand() * 1.75;
    pPhases[i] = rand() * Math.PI * 2;
    pSpeeds[i] = 0.5 + rand() * 1.3;

    if (rand() < 0.6) {
      getDominantColorAt(px, pz, state.hills, tmpColor);
    } else {
      tmpColor.copy(paletteColors[Math.floor(rand() * paletteColors.length)]);
    }
    pColors[i * 3] = tmpColor.r;
    pColors[i * 3 + 1] = tmpColor.g;
    pColors[i * 3 + 2] = tmpColor.b;
  }

  particleGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  particleGeo.setAttribute("aSize", new THREE.BufferAttribute(pSizes, 1));
  particleGeo.setAttribute("aPhase", new THREE.BufferAttribute(pPhases, 1));
  particleGeo.setAttribute("aSpeed", new THREE.BufferAttribute(pSpeeds, 1));
  particleGeo.setAttribute("aColor", new THREE.BufferAttribute(pColors, 3));

  const particleMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uFogColor: { value: new THREE.Color("#12151B") },
      uFogDensity: { value: fogDensity }
    },
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const particleCloud = new THREE.Points(particleGeo, particleMat);
  scene.add(particleCloud);

  // ---------- 3. Shared Groups, Geometries & Interaction State ----------
  const hubsGroup = new THREE.Group();
  const neuralGroup = new THREE.Group();
  const beaconsGroup = new THREE.Group();
  scene.add(hubsGroup);
  scene.add(neuralGroup);
  scene.add(beaconsGroup);

  const hubEntries = [];
  const neuralEntries = []; // { curve, line, lineMat, fromSlug, toSlug, kind, baseOpacity, color, baseColor, beaconSlug }
  const beaconEntries = [];
  const hitTargets = [];

  // Shared Hub Geometries
  const hubStemGeo = new THREE.CylinderGeometry(0.06, 0.16, 4.2, 12, 1, true);
  hubStemGeo.translate(0, 2.1, 0);
  const rsiStemGeo = new THREE.CylinderGeometry(0.09, 0.24, 6.2, 16, 1, true);
  rsiStemGeo.translate(0, 3.1, 0);

  const hubCoreGeo = new THREE.SphereGeometry(0.62, 18, 18);
  const hubHaloGeo = new THREE.SphereGeometry(1.15, 18, 18);
  const rsiCoreGeo = new THREE.SphereGeometry(1.02, 22, 22);
  const rsiHaloGeo = new THREE.SphereGeometry(1.75, 22, 22);

  const hubPulseRingGeo = new THREE.RingGeometry(0.95, 1.32, 36);
  hubPulseRingGeo.rotateX(-Math.PI / 2);
  const rsiPulseRingGeo = new THREE.RingGeometry(1.6, 2.15, 42);
  rsiPulseRingGeo.rotateX(-Math.PI / 2);

  const rsiOrbit1Geo = new THREE.TorusGeometry(2.15, 0.055, 10, 48);
  const rsiOrbit2Geo = new THREE.TorusGeometry(3.05, 0.045, 10, 56);
  const hubHitGeo = new THREE.SphereGeometry(2.4, 12, 12);

  // Shared Beacon & Article Satellite Geometries
  const beaconBeamGeo = new THREE.CylinderGeometry(0.045, 0.12, 4.6, 12, 1, true);
  beaconBeamGeo.translate(0, 2.3, 0);
  const beaconOrbGeo = new THREE.SphereGeometry(0.38, 16, 16);
  const beaconRingGeo = new THREE.RingGeometry(0.6, 0.92, 28);
  beaconRingGeo.rotateX(-Math.PI / 2);
  const beaconOuterRingGeo = new THREE.RingGeometry(0.95, 1.24, 28);
  beaconOuterRingGeo.rotateX(-Math.PI / 2);
  const beaconHitGeo = new THREE.SphereGeometry(1.85, 10, 10);
  const satOrbGeo = new THREE.SphereGeometry(0.14, 10, 10);

  // Hover reticle mesh
  const reticleGeo = new THREE.RingGeometry(1.1, 1.4, 32);
  reticleGeo.rotateX(-Math.PI / 2);
  const reticleMat = new THREE.MeshBasicMaterial({
    color: "#FFFFFF",
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92
  });
  const hoverReticle = new THREE.Mesh(reticleGeo, reticleMat);
  hoverReticle.visible = false;
  scene.add(hoverReticle);

  // Travelling Synaptic Impulses (GPU THREE.Points)
  const MAX_IMPULSES = 320;
  const impulseGeo = new THREE.BufferGeometry();
  const impPos = new Float32Array(MAX_IMPULSES * 3);
  const impSizes = new Float32Array(MAX_IMPULSES);
  const impColors = new Float32Array(MAX_IMPULSES * 3);
  const impAlphas = new Float32Array(MAX_IMPULSES);
  impulseGeo.setAttribute("position", new THREE.BufferAttribute(impPos, 3));
  impulseGeo.setAttribute("aSize", new THREE.BufferAttribute(impSizes, 1));
  impulseGeo.setAttribute("aColor", new THREE.BufferAttribute(impColors, 3));
  impulseGeo.setAttribute("aAlpha", new THREE.BufferAttribute(impAlphas, 1));

  const impulseMat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: pixelRatio }
    },
    vertexShader: IMPULSE_VERTEX_SHADER,
    fragmentShader: IMPULSE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const impulsePoints = new THREE.Points(impulseGeo, impulseMat);
  impulsePoints.frustumCulled = false;
  scene.add(impulsePoints);

  const impulseSlots = [];
  const burstImpulses = []; // { curve, t, speed, color, size }
  const tmpVec = new THREE.Vector3();

  // Spatial label DOM map
  const labelEntries = []; // { kind, id, el, worldPos, priorityBase, hill, beacon }

  let activeLens = "all";
  let activeHillId = state.hills.find((h) => h.slug === "rsi")?.id || (state.hills[0] && state.hills[0].id) || "rsi";
  let selectedSlug = null;
  let selectedHillSlug = null;
  let hoveredBeaconSlug = null;
  let hoveredHillSlug = null;

  function matchesLensBeacon(beacon) {
    if (activeLens === "all") return true;
    if (activeLens === "recent") return Boolean(beacon.isRecent);
    if (activeLens === "rsi") return beacon.themeSlug === "rsi" || beacon.connectsToRsi;
    const s = beacon.scores || {};
    if (activeLens === "doom") return Number(s.doom || 0) > 0 || beacon.dominantDriver === "doom";
    if (activeLens === "zoo") return Number(s.zoo || 0) > 0 || beacon.dominantDriver === "zoo";
    if (activeLens === "mier") return Number(s.mier || 0) > 0 || beacon.dominantDriver === "mier";
    if (activeLens === "gov") return Number(s.gov || 0) > 0 || beacon.dominantDriver === "gov";
    return true;
  }

  function matchesLensHill(hill) {
    if (activeLens === "all") return true;
    if (activeLens === "rsi") {
      if (hill.slug === "rsi") return true;
      return NEURAL_LINKS.some((l) => (l.from === "rsi" && l.to === hill.slug) || (l.to === "rsi" && l.from === hill.slug));
    }
    if (activeLens === "recent") {
      return state.beacons.some((b) => b.isRecent && (b.hillId === hill.id || b.themeSlug === hill.slug));
    }
    const themeMeta = THEME_BY_ID.get(hill.slug);
    const prim = themeMeta ? themeMeta.primary_drivers : [hill.dominantDriver];
    return hill.dominantDriver === activeLens || prim.includes(activeLens);
  }

  function matchesLensNeural(entry) {
    if (activeLens === "all") return true;
    if (activeLens === "rsi") {
      return entry.fromSlug === "rsi" || entry.toSlug === "rsi";
    }
    if (activeLens === "recent") {
      if (entry.beaconSlug) {
        const b = state.beacons.find((item) => item.slug === entry.beaconSlug);
        return Boolean(b && b.isRecent);
      }
      return entry.fromSlug === "rsi" || entry.toSlug === "rsi";
    }
    if (activeLens === "gov") {
      return entry.kind === "gov" || entry.fromSlug === "policies" || entry.toSlug === "policies";
    }
    const hFrom = state.hills.find((h) => h.slug === entry.fromSlug);
    const hTo = state.hills.find((h) => h.slug === entry.toSlug);
    return (hFrom && matchesLensHill(hFrom)) || (hTo && matchesLensHill(hTo));
  }

  function clearAllDynamicSceneObjects() {
    for (let i = 0; i < hubEntries.length; i++) {
      const h = hubEntries[i];
      h.stemMat.dispose();
      h.coreMat.dispose();
      h.haloMat.dispose();
      h.hitMat.dispose();
      h.ringMats.forEach((m) => m.dispose());
      if (h.orbitMats) h.orbitMats.forEach((m) => m.dispose());
      hubsGroup.remove(h.group);
    }
    hubEntries.length = 0;

    for (let i = 0; i < neuralEntries.length; i++) {
      const n = neuralEntries[i];
      n.geo.dispose();
      n.lineMat.dispose();
      neuralGroup.remove(n.line);
    }
    neuralEntries.length = 0;

    for (let i = 0; i < beaconEntries.length; i++) {
      const b = beaconEntries[i];
      b.beamMat.dispose();
      b.orbMat.dispose();
      b.ringMat.dispose();
      b.outerRingMat.dispose();
      b.hitMat.dispose();
      b.satellites.forEach((s) => {
        s.orbMat.dispose();
        s.lineGeo.dispose();
        s.lineMat.dispose();
      });
      beaconsGroup.remove(b.group);
    }
    beaconEntries.length = 0;
    hitTargets.length = 0;
    impulseSlots.length = 0;

    spatialLayer.innerHTML = "";
    labelEntries.length = 0;
  }

  function createCurveLine(p0, p1, archHeight, colorHex, baseOpacity) {
    const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
    const dist = p0.distanceTo(p1);
    mid.y = Math.max(p0.y, p1.y) + archHeight + dist * 0.08;
    const curve = new THREE.QuadraticBezierCurve3(p0.clone(), mid, p1.clone());
    const pts = curve.getPoints(36);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: baseOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const line = new THREE.Line(geo, lineMat);
    neuralGroup.add(line);
    return { curve, geo, line, lineMat };
  }

  function rebuildWorldObjects() {
    clearAllDynamicSceneObjects();

    const hubCoreWorldBySlug = new Map();
    const hubById = new Map();

    // 1. Build 9 Pulsing Theme Anchor Hubs + Hero RSI Core
    for (let i = 0; i < state.hills.length; i++) {
      const hill = state.hills[i];
      const isRsi = hill.slug === "rsi";
      const groundY = evaluateTerrainHeight(hill.x, hill.z, state.hills);
      const coreHeight = isRsi ? 6.2 : 4.2;

      const group = new THREE.Group();
      group.position.set(hill.x, groundY + 0.15, hill.z);

      const stemMat = new THREE.MeshBasicMaterial({
        color: isRsi ? "#FBBA00" : hill.accentHex,
        transparent: true,
        opacity: isRsi ? 0.85 : 0.55,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const stem = new THREE.Mesh(isRsi ? rsiStemGeo : hubStemGeo, stemMat);
      group.add(stem);

      const coreMat = new THREE.MeshBasicMaterial({
        color: isRsi ? "#FF6253" : hill.accentHex
      });
      const core = new THREE.Mesh(isRsi ? rsiCoreGeo : hubCoreGeo, coreMat);
      core.position.set(0, coreHeight, 0);
      group.add(core);

      const haloMat = new THREE.MeshBasicMaterial({
        color: isRsi ? "#FBBA00" : hill.accentHex,
        transparent: true,
        opacity: isRsi ? 0.34 : 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const halo = new THREE.Mesh(isRsi ? rsiHaloGeo : hubHaloGeo, haloMat);
      halo.position.set(0, coreHeight, 0);
      group.add(halo);

      // Triple staggered concentric expanding ground pulse rings
      const rings = [];
      const ringMats = [];
      for (let r = 0; r < 3; r++) {
        const ringColor = isRsi ? (r % 2 === 0 ? "#FBBA00" : "#FF3521") : hill.accentHex;
        const rMat = new THREE.MeshBasicMaterial({
          color: ringColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const rMesh = new THREE.Mesh(isRsi ? rsiPulseRingGeo : hubPulseRingGeo, rMat);
        rMesh.position.set(0, 0.22 + r * 0.04, 0);
        group.add(rMesh);
        rings.push(rMesh);
        ringMats.push(rMat);
      }

      let orbit1 = null;
      let orbit2 = null;
      let orbitMats = null;
      if (isRsi) {
        const o1Mat = new THREE.MeshBasicMaterial({
          color: "#FBBA00",
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const o2Mat = new THREE.MeshBasicMaterial({
          color: "#FF3521",
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        orbit1 = new THREE.Mesh(rsiOrbit1Geo, o1Mat);
        orbit1.position.set(0, coreHeight, 0);
        orbit1.rotation.set(0.72, 0.3, 0);
        orbit2 = new THREE.Mesh(rsiOrbit2Geo, o2Mat);
        orbit2.position.set(0, coreHeight, 0);
        orbit2.rotation.set(-0.65, 0.4, 0.35);
        group.add(orbit1);
        group.add(orbit2);
        orbitMats = [o1Mat, o2Mat];
      }

      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hubHitGeo, hitMat);
      hitMesh.position.set(0, coreHeight, 0);
      hitMesh.userData = { kind: "hill", hill, hillId: hill.id, hillSlug: hill.slug };
      group.add(hitMesh);

      hubsGroup.add(group);
      hitTargets.push(hitMesh);

      const coreWorldPos = new THREE.Vector3(hill.x, groundY + 0.15 + coreHeight, hill.z);
      hubCoreWorldBySlug.set(hill.slug, coreWorldPos);
      hubById.set(hill.id, hill);
      hubById.set(hill.slug, hill);

      const hubEntry = {
        hill,
        isRsi,
        coreHeight,
        coreWorldPos,
        group,
        stem,
        core,
        halo,
        rings,
        ringMats,
        orbit1,
        orbit2,
        orbitMats,
        stemMat,
        coreMat,
        haloMat,
        hitMat,
        hitMesh
      };
      hubEntries.push(hubEntry);

      // Spatial HTML Anchor Label for Hub / RSI Core
      const lbl = document.createElement("button");
      lbl.type = "button";
      lbl.className = isRsi ? "mk-node-label is-rsi" : "mk-node-label is-hill";
      if (isRsi) {
        lbl.innerHTML = `
          <div class="mk-lbl-rsi-head">
            <span style="display:inline-flex;align-items:center;gap:6px;">
              <span class="mk-lbl-dot mk-lbl-pulse" style="background:#FF3521;box-shadow:0 0 8px #FF3521;"></span>
              <span>RSI · KERN</span>
            </span>
            <span>${hill.eventCount || 0} evt · ${hill.articleCount || 0} art.</span>
          </div>
          <div class="mk-lbl-rsi-title">Recursieve Zelfverbetering</div>
          <div class="mk-lbl-rsi-meta">Versneller van het risicoterrein</div>
        `;
      } else {
        lbl.innerHTML = `
          <span class="mk-lbl-dot mk-lbl-pulse" style="background:${escapeHtml(hill.accentHex)};box-shadow:0 0 7px ${escapeHtml(hill.accentHex)};"></span>
          <span class="mk-lbl-hill-name">${escapeHtml(shortThemeTitle(hill.name))}</span>
          <span class="mk-lbl-hill-meta">${hill.eventCount || 0}·${String(hill.dominantDriver || "doom").toUpperCase()}</span>
        `;
      }
      lbl.addEventListener("mouseenter", () => {
        hoveredHillSlug = hill.slug;
      });
      lbl.addEventListener("mouseleave", () => {
        if (hoveredHillSlug === hill.slug) hoveredHillSlug = null;
      });
      lbl.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectedSlug = null;
        selectedHillSlug = hill.slug;
        activeHillId = hill.id;
        triggerPulse(hill.slug);
        flyToHill(hill.id);
        if (callbacks.onSelectHill) callbacks.onSelectHill(hill);
      });
      spatialLayer.appendChild(lbl);

      const labelPos = coreWorldPos.clone();
      labelPos.y += isRsi ? 2.5 : 1.5;
      labelEntries.push({
        kind: "hill",
        id: hill.slug,
        el: lbl,
        worldPos: labelPos,
        estWidth: isRsi ? 210 : 165,
        estHeight: isRsi ? 62 : 30,
        hill
      });
    }

    // 2. Build Curated 3D Neural Axons between Hubs
    for (let i = 0; i < NEURAL_LINKS.length; i++) {
      const link = NEURAL_LINKS[i];
      const p0 = hubCoreWorldBySlug.get(link.from);
      const p1 = hubCoreWorldBySlug.get(link.to);
      if (!p0 || !p1) continue;

      const isRsiLink = link.kind === "rsi";
      const baseOpacity = isRsiLink ? 0.56 : 0.34;
      const arch = isRsiLink ? 6.8 : 5.2;
      const { curve, geo, line, lineMat } = createCurveLine(p0, p1, arch, link.color, baseOpacity);

      neuralEntries.push({
        curve,
        geo,
        line,
        lineMat,
        fromSlug: link.from,
        toSlug: link.to,
        kind: link.kind,
        baseOpacity,
        baseColor: new THREE.Color(link.color),
        beaconSlug: null
      });
    }

    // 3. Build Event Beacons + Dendrites + RSI Feed-In Filaments + Article Satellites
    for (let i = 0; i < state.beacons.length; i++) {
      const beacon = state.beacons[i];
      const group = new THREE.Group();
      const groundY = evaluateTerrainHeight(beacon.worldX, beacon.worldZ, state.hills);
      group.position.set(beacon.worldX, groundY + 0.15, beacon.worldZ);

      const beamMat = new THREE.MeshBasicMaterial({
        color: beacon.colorHex,
        transparent: true,
        opacity: beacon.isRecent ? 0.85 : 0.62,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const beam = new THREE.Mesh(beaconBeamGeo, beamMat);

      const orbMat = new THREE.MeshBasicMaterial({
        color: beacon.colorHex
      });
      const orb = new THREE.Mesh(beaconOrbGeo, orbMat);
      orb.position.set(0, 4.6, 0);

      const ringMat = new THREE.MeshBasicMaterial({
        color: beacon.isRecent ? "#FBBA00" : beacon.colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const ring = new THREE.Mesh(beaconRingGeo, ringMat);
      ring.position.set(0, 0.2, 0);

      const outerRingMat = new THREE.MeshBasicMaterial({
        color: "#FF3521",
        side: THREE.DoubleSide,
        transparent: true,
        opacity: beacon.isRecent ? 0.58 : 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const outerRing = new THREE.Mesh(beaconOuterRingGeo, outerRingMat);
      outerRing.position.set(0, 0.24, 0);

      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(beaconHitGeo, hitMat);
      hitMesh.position.set(0, 3.0, 0);
      hitMesh.userData = { kind: "beacon", beacon, entryIndex: i };

      group.add(beam);
      group.add(orb);
      group.add(ring);
      group.add(outerRing);
      group.add(hitMesh);

      // Article Satellite Sparks around Event Orb
      const satCount = Math.min(4, Math.max(1, beacon.articleCount || 1));
      const satellites = [];
      for (let s = 0; s < satCount; s++) {
        const angle = (s / satCount) * Math.PI * 2 + i * 0.8;
        const satRadius = 1.45 + (s % 2) * 0.45;
        const sx = Math.cos(angle) * satRadius;
        const sy = 4.6 + Math.sin(s * 1.9 + i) * 0.55;
        const sz = Math.sin(angle) * satRadius;

        const satOrbMat = new THREE.MeshBasicMaterial({
          color: beacon.isRecent ? "#FBBA00" : "#FFFFFF",
          transparent: true,
          opacity: 0.9
        });
        const satOrb = new THREE.Mesh(satOrbGeo, satOrbMat);
        satOrb.position.set(sx, sy, sz);
        group.add(satOrb);

        const sLineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 4.6, 0),
          new THREE.Vector3(sx, sy, sz)
        ]);
        const sLineMat = new THREE.LineBasicMaterial({
          color: beacon.colorHex,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const sLine = new THREE.Line(sLineGeo, sLineMat);
        group.add(sLine);

        satellites.push({
          orb: satOrb,
          orbMat: satOrbMat,
          line: sLine,
          lineGeo: sLineGeo,
          lineMat: sLineMat,
          baseAngle: angle,
          radius: satRadius,
          baseY: sy
        });
      }

      beaconsGroup.add(group);
      hitTargets.push(hitMesh);

      const beaconOrbWorld = new THREE.Vector3(beacon.worldX, groundY + 0.15 + 4.6, beacon.worldZ);

      // Dendrite connecting beacon -> parent theme hub
      const parentHubPos = hubCoreWorldBySlug.get(beacon.themeSlug);
      if (parentHubPos) {
        const dLine = createCurveLine(beaconOrbWorld, parentHubPos, 2.2, beacon.colorHex, 0.45);
        neuralEntries.push({
          curve: dLine.curve,
          geo: dLine.geo,
          line: dLine.line,
          lineMat: dLine.lineMat,
          fromSlug: beacon.themeSlug,
          toSlug: beacon.themeSlug,
          kind: "dendrite",
          baseOpacity: 0.45,
          baseColor: new THREE.Color(beacon.colorHex),
          beaconSlug: beacon.slug
        });
      }

      // RSI feed-in filament for events impacting RSI
      const rsiHubPos = hubCoreWorldBySlug.get("rsi");
      if (rsiHubPos && beacon.connectsToRsi && beacon.themeSlug !== "rsi") {
        const rLine = createCurveLine(beaconOrbWorld, rsiHubPos, 5.4, "#FBBA00", 0.36);
        neuralEntries.push({
          curve: rLine.curve,
          geo: rLine.geo,
          line: rLine.line,
          lineMat: rLine.lineMat,
          fromSlug: beacon.themeSlug,
          toSlug: "rsi",
          kind: "rsi-feed",
          baseOpacity: 0.36,
          baseColor: new THREE.Color("#FBBA00"),
          beaconSlug: beacon.slug
        });
      }

      beaconEntries.push({
        beacon,
        group,
        beam,
        orb,
        ring,
        outerRing,
        hitMesh,
        beamMat,
        orbMat,
        ringMat,
        outerRingMat,
        hitMat,
        satellites,
        orbWorldPos: beaconOrbWorld
      });

      // Spatial HTML Label for Event / Article Beacon
      const topDriver = getTopDriverChip(beacon.scores);
      const rawTitle = String(beacon.title_nl || beacon.slug || "Gebeurtenis").replace(/\u2014/g, "-");
      const shortTitle = rawTitle.length > 44 ? rawTitle.slice(0, 41) + "..." : rawTitle;
      const lbl = document.createElement("button");
      lbl.type = "button";
      lbl.className = "mk-node-label is-beacon" + (beacon.isRecent ? " is-recent" : "");
      lbl.innerHTML = `
        <div class="mk-lbl-b-top">
          ${beacon.isRecent
            ? `<span class="mk-lbl-new-pill">NIEUW · ${escapeHtml(formatDateBadge(beacon.occurred_at))}</span>`
            : `<span class="mk-lbl-date-pill">${escapeHtml(formatDateBadge(beacon.occurred_at))}</span>`}
          <span style="color:${escapeHtml(topDriver.color)};font-weight:700;">${escapeHtml(topDriver.label)}</span>
        </div>
        <div class="mk-lbl-b-title">${escapeHtml(shortTitle)}</div>
        <div class="mk-lbl-b-foot">
          <span style="color:${escapeHtml(beacon.colorHex)};">${escapeHtml(shortThemeTitle(beacon.themeName))}</span>
          <span>${beacon.articleCount} art.</span>
        </div>
      `;
      lbl.addEventListener("mouseenter", () => {
        hoveredBeaconSlug = beacon.slug;
      });
      lbl.addEventListener("mouseleave", () => {
        if (hoveredBeaconSlug === beacon.slug) hoveredBeaconSlug = null;
      });
      lbl.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectedSlug = beacon.slug;
        selectedHillSlug = null;
        activeHillId = beacon.hillId;
        triggerPulse(beacon.slug);
        flyToBeacon(beacon.slug);
        if (callbacks.onSelectBeacon) callbacks.onSelectBeacon(beacon);
      });
      spatialLayer.appendChild(lbl);

      const labelPos = beaconOrbWorld.clone();
      labelPos.y += 1.2;
      labelEntries.push({
        kind: "beacon",
        id: beacon.slug,
        el: lbl,
        worldPos: labelPos,
        estWidth: 218,
        estHeight: 68,
        beacon
      });
    }

    // 4. Populate Continuous Synaptic Impulse Slots across Neural Curves
    impulseSlots.length = 0;
    const ambientBudget = Math.min(220, neuralEntries.length * 3);
    for (let i = 0; i < ambientBudget && neuralEntries.length > 0; i++) {
      const nIdx = i % neuralEntries.length;
      const nEntry = neuralEntries[nIdx];
      const offset = Math.floor(i / neuralEntries.length) * 0.34;
      impulseSlots.push({
        neuralEntry: nEntry,
        t: (offset + (i * 0.13)) % 1,
        speed: (nEntry.kind === "rsi" || nEntry.kind === "rsi-feed") ? 0.28 + (i % 3) * 0.06 : 0.18 + (i % 3) * 0.05,
        size: nEntry.kind === "rsi" ? 1.85 : 1.35
      });
    }
  }

  function triggerPulse(nodeKey) {
    if (!neuralEntries.length) return;
    const targets = [];

    if (nodeKey === "recent") {
      const recentSlugs = new Set(state.beacons.filter((b) => b.isRecent).map((b) => b.slug));
      for (let i = 0; i < neuralEntries.length; i++) {
        const n = neuralEntries[i];
        if (n.beaconSlug && recentSlugs.has(n.beaconSlug)) targets.push(n);
      }
    } else if (nodeKey) {
      const matchedHill = state.hills.find((h) => String(h.id) === String(nodeKey) || h.slug === String(nodeKey));
      const slugKey = matchedHill ? matchedHill.slug : String(nodeKey);
      for (let i = 0; i < neuralEntries.length; i++) {
        const n = neuralEntries[i];
        if (n.fromSlug === slugKey || n.toSlug === slugKey || n.beaconSlug === slugKey) {
          targets.push(n);
        }
      }
    }

    const pool = targets.length > 0 ? targets : neuralEntries;
    for (let i = 0; i < pool.length; i++) {
      const n = pool[i];
      for (let k = 0; k < 2; k++) {
        if (burstImpulses.length >= 96) burstImpulses.shift();
        burstImpulses.push({
          neuralEntry: n,
          t: k * 0.14,
          speed: 0.72 + k * 0.18,
          color: new THREE.Color("#FFFFFF"),
          size: 2.5
        });
      }
    }
  }

  rebuildWorldObjects();

  // ---------- 4. Hybrid Orbit + Glide + Free-Move Camera Controller ----------
  const defaultTarget = new THREE.Vector3(0, 4.5, 0);
  const defaultRadius = variant === "teaser" ? 48 : 56;
  const defaultPhi = variant === "teaser" ? 0.52 : 0.56;

  const orbitTarget = defaultTarget.clone();
  let orbitTheta = 0.58;
  let orbitPhi = defaultPhi;
  let orbitRadius = defaultRadius;

  let autopilot = options.initialAutopilot !== false;
  let glide = null; // { startTarget, endTarget, startPos, endPos, t, duration }

  function updateCameraFromOrbit() {
    const clampedPhi = Math.max(0.22, Math.min(1.28, orbitPhi));
    const clampedRadius = Math.max(14, Math.min(92, orbitRadius));
    orbitPhi = clampedPhi;
    orbitRadius = clampedRadius;

    const horiz = Math.cos(orbitPhi) * orbitRadius;
    camera.position.set(
      orbitTarget.x + Math.sin(orbitTheta) * horiz,
      Math.max(
        evaluateTerrainHeight(
          orbitTarget.x + Math.sin(orbitTheta) * horiz,
          orbitTarget.z + Math.cos(orbitTheta) * horiz,
          state.hills
        ) + 2.8,
        orbitTarget.y + Math.sin(orbitPhi) * orbitRadius
      ),
      orbitTarget.z + Math.cos(orbitTheta) * horiz
    );
    camera.lookAt(orbitTarget);
  }

  function syncOrbitFromCamera() {
    const offset = new THREE.Vector3().subVectors(camera.position, orbitTarget);
    const dist = Math.max(10, offset.length());
    orbitRadius = Math.max(14, Math.min(92, dist));
    orbitPhi = Math.max(0.22, Math.min(1.28, Math.asin(Math.max(-0.98, Math.min(0.98, offset.y / dist)))));
    orbitTheta = Math.atan2(offset.x, offset.z);
  }

  updateCameraFromOrbit();

  function startGlideTo(endTargetVec, endPosVec, duration = 1.0) {
    glide = {
      startTarget: orbitTarget.clone(),
      endTarget: endTargetVec.clone(),
      startPos: camera.position.clone(),
      endPos: endPosVec.clone(),
      t: 0,
      duration
    };
  }

  function computeFramedCameraPosition(tx, ty, tz, dist, angle) {
    const cx = tx + Math.sin(angle) * dist;
    const cz = tz + Math.cos(angle) * dist;
    const floor = evaluateTerrainHeight(cx, cz, state.hills) + 3.4;
    const cy = Math.max(floor, ty + dist * 0.44);
    return new THREE.Vector3(cx, cy, cz);
  }

  function flyToHill(hillId) {
    const hill = state.hills.find((h) => String(h.id) === String(hillId) || h.slug === String(hillId));
    if (!hill) return;
    activeHillId = hill.id;
    selectedHillSlug = hill.slug;
    selectedSlug = null;
    autopilot = false;

    const peakY = evaluateTerrainHeight(hill.x, hill.z, state.hills);
    const isRsi = hill.slug === "rsi";
    const targetVec = new THREE.Vector3(hill.x, peakY + (isRsi ? 4.5 : 3.2), hill.z);
    const angle = isRsi ? 0.55 : Math.atan2(hill.x, hill.z) + 0.45;
    const dist = isRsi ? 28 : 24;
    const endPos = computeFramedCameraPosition(hill.x, targetVec.y, hill.z, dist, angle);
    startGlideTo(targetVec, endPos, 0.95);
    triggerPulse(hill.slug);
    emitCameraState();
  }

  function flyToBeacon(slug) {
    const entry = beaconEntries.find((e) => e.beacon.slug === slug);
    if (!entry) return;
    selectedSlug = slug;
    selectedHillSlug = null;
    activeHillId = entry.beacon.hillId;
    autopilot = false;

    const bx = entry.beacon.worldX;
    const bz = entry.beacon.worldZ;
    const by = evaluateTerrainHeight(bx, bz, state.hills);
    const targetVec = new THREE.Vector3(bx, by + 3.6, bz);
    const angle = Math.atan2(bx, bz) + 0.35;
    const endPos = computeFramedCameraPosition(bx, targetVec.y, bz, 19, angle);
    startGlideTo(targetVec, endPos, 0.9);
    triggerPulse(slug);
    emitCameraState();
  }

  function resetView() {
    selectedSlug = null;
    selectedHillSlug = null;
    const rsiHill = state.hills.find((h) => h.slug === "rsi");
    if (rsiHill) activeHillId = rsiHill.id;
    autopilot = true;
    const endTarget = defaultTarget.clone();
    const endPos = computeFramedCameraPosition(endTarget.x, endTarget.y, endTarget.z, defaultRadius, 0.58);
    startGlideTo(endTarget, endPos, 0.95);
    emitCameraState();
  }

  function findNearestHillId(x, z) {
    let bestId = activeHillId;
    let bestD2 = Infinity;
    for (let i = 0; i < state.hills.length; i++) {
      const h = state.hills[i];
      const dx = x - h.x;
      const dz = z - h.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestId = h.id;
      }
    }
    return bestId;
  }

  function emitCameraState() {
    if (!callbacks.onCameraStateChange) return;
    const headingDeg = ((Math.round((orbitTheta * 180) / Math.PI) % 360) + 360) % 360;
    const terrainFloor = evaluateTerrainHeight(camera.position.x, camera.position.z, state.hills);
    callbacks.onCameraStateChange({
      autopilot,
      activeHillId,
      headingDeg,
      altitude: Math.max(0, camera.position.y - terrainFloor),
      lens: activeLens
    });
  }

  // ---------- 5. Pointer, Wheel, Keyboard & Raycasting Interactions ----------
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const keysDown = new Set();

  let dragging = false;
  let dragPanning = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let movedDistance = 0;

  function updateRaycaster(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    pointerNdc.x = (localX / rect.width) * 2 - 1;
    pointerNdc.y = -(localY / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(hitTargets, false);
    if (hits.length > 0) {
      const u = hits[0].object.userData;
      return { ...u, localX, localY };
    }
    return null;
  }

  function onContextMenu(ev) {
    if (variant === "full") ev.preventDefault();
  }

  function onPointerDown(ev) {
    dragging = true;
    dragPanning = ev.button === 2 || ev.shiftKey;
    movedDistance = 0;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(ev.pointerId); } catch (_e) {}
    }
  }

  const panForward = new THREE.Vector3();
  const panRight = new THREE.Vector3();

  function onPointerMove(ev) {
    if (dragging) {
      const dx = ev.clientX - lastPointerX;
      const dy = ev.clientY - lastPointerY;
      lastPointerX = ev.clientX;
      lastPointerY = ev.clientY;
      movedDistance += Math.hypot(dx, dy);

      if (movedDistance > 4) {
        if (autopilot) {
          autopilot = false;
          emitCameraState();
        }
        glide = null;
        if (dragPanning && variant === "full") {
          camera.getWorldDirection(panForward);
          panForward.y = 0;
          if (panForward.lengthSq() > 0.0001) panForward.normalize();
          panRight.crossVectors(panForward, new THREE.Vector3(0, 1, 0)).normalize();
          const panScale = orbitRadius * 0.0018;
          orbitTarget.addScaledVector(panRight, -dx * panScale);
          orbitTarget.addScaledVector(panForward, dy * panScale);
          orbitTarget.x = Math.max(-46, Math.min(46, orbitTarget.x));
          orbitTarget.z = Math.max(-46, Math.min(46, orbitTarget.z));
        } else {
          orbitTheta -= dx * 0.0052;
          orbitPhi = Math.max(0.22, Math.min(1.28, orbitPhi + dy * 0.0044));
        }
        updateCameraFromOrbit();
      }
      return;
    }

    const hit = updateRaycaster(ev.clientX, ev.clientY);
    if (hit && hit.kind === "beacon") {
      const entry = beaconEntries[hit.entryIndex];
      hoverReticle.visible = true;
      hoverReticle.position.set(entry.group.position.x, entry.group.position.y + 0.25, entry.group.position.z);
      canvas.style.cursor = "pointer";
      hoveredBeaconSlug = hit.beacon.slug;
      hoveredHillSlug = null;
      if (callbacks.onHoverBeacon) {
        callbacks.onHoverBeacon(hit.beacon, { x: hit.localX, y: hit.localY });
      }
    } else if (hit && hit.kind === "hill") {
      hoverReticle.visible = true;
      const gY = evaluateTerrainHeight(hit.hill.x, hit.hill.z, state.hills);
      hoverReticle.position.set(hit.hill.x, gY + 0.35, hit.hill.z);
      canvas.style.cursor = "pointer";
      hoveredHillSlug = hit.hill.slug;
      if (hoveredBeaconSlug !== null) {
        hoveredBeaconSlug = null;
        if (callbacks.onHoverBeacon) callbacks.onHoverBeacon(null, null);
      }
    } else {
      hoverReticle.visible = false;
      canvas.style.cursor = dragging ? "grabbing" : "grab";
      hoveredHillSlug = null;
      if (hoveredBeaconSlug !== null) {
        hoveredBeaconSlug = null;
        if (callbacks.onHoverBeacon) callbacks.onHoverBeacon(null, null);
      }
    }
  }

  function onPointerUp(ev) {
    const wasClick = dragging && movedDistance < 6;
    dragging = false;
    dragPanning = false;
    canvas.style.cursor = hoveredBeaconSlug || hoveredHillSlug ? "pointer" : "grab";
    if (canvas.releasePointerCapture) {
      try { canvas.releasePointerCapture(ev.pointerId); } catch (_e) {}
    }
    if (wasClick) {
      const hit = updateRaycaster(ev.clientX, ev.clientY);
      if (hit && hit.kind === "beacon") {
        flyToBeacon(hit.beacon.slug);
        if (callbacks.onSelectBeacon) callbacks.onSelectBeacon(hit.beacon);
      } else if (hit && hit.kind === "hill") {
        flyToHill(hit.hill.id);
        if (callbacks.onSelectHill) callbacks.onSelectHill(hit.hill);
      }
    }
  }

  function onPointerLeave() {
    hoverReticle.visible = false;
    hoveredHillSlug = null;
    if (hoveredBeaconSlug !== null) {
      hoveredBeaconSlug = null;
      if (callbacks.onHoverBeacon) callbacks.onHoverBeacon(null, null);
    }
  }

  function onWheel(ev) {
    if (variant === "teaser") return;
    ev.preventDefault();
    if (autopilot) {
      autopilot = false;
      emitCameraState();
    }
    glide = null;
    orbitRadius = Math.max(14, Math.min(92, orbitRadius + Math.sign(ev.deltaY) * Math.min(6, Math.abs(ev.deltaY) * 0.04)));
    updateCameraFromOrbit();
  }

  function onKeyDown(ev) {
    if (variant === "teaser") return;
    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    const code = ev.code;
    if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
      keysDown.add(code);
      if (autopilot) {
        autopilot = false;
        emitCameraState();
      }
      glide = null;
    }
  }

  function onKeyUp(ev) {
    keysDown.delete(ev.code);
  }

  canvas.style.cursor = "grab";
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: variant === "teaser" });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  // ---------- 6. Spatial Label Projection & Collision Avoidance ----------
  let viewportWidth = width;
  let viewportHeight = height;
  const projVec = new THREE.Vector3();

  function updateSpatialLabels() {
    if (viewportWidth < 120 || viewportHeight < 120) return;

    const topBound = variant === "teaser" ? 80 : 134;
    const bottomBound = viewportHeight - (variant === "teaser" ? 72 : 18);
    const leftBound = 14;
    const rightBound = viewportWidth - 14;
    const maxLabels = variant === "teaser" ? 5 : 14;

    // Pre-reserve HUD zones so floating 3D labels never overlap UI controls or text
    const hudObstacles = [];
    if (variant === "teaser") {
      hudObstacles.push(
        { left: 0, right: 360, top: 0, bottom: 86 },
        { left: Math.max(0, viewportWidth - 470), right: viewportWidth, top: 0, bottom: 72 },
        { left: 0, right: Math.min(viewportWidth, 550), top: viewportHeight - 78, bottom: viewportHeight },
        { left: Math.max(0, viewportWidth - 235), right: viewportWidth, top: viewportHeight - 78, bottom: viewportHeight }
      );
    } else {
      hudObstacles.push(
        { left: 0, right: viewportWidth, top: 0, bottom: 132 },
        { left: 0, right: 356, top: viewportHeight - 238, bottom: viewportHeight }
      );
      const isDrawerOpen = Boolean(
        container.parentElement && container.parentElement.querySelector(".mk-drawer.is-open")
      );
      if (isDrawerOpen) {
        hudObstacles.push({
          left: Math.max(0, viewportWidth - 454),
          right: viewportWidth,
          top: 130,
          bottom: viewportHeight
        });
      } else if (viewportWidth > 900) {
        hudObstacles.push({
          left: Math.max(0, viewportWidth - 364),
          right: viewportWidth,
          top: viewportHeight - 310,
          bottom: viewportHeight
        });
      }
    }

    const candidates = [];
    for (let i = 0; i < labelEntries.length; i++) {
      const item = labelEntries[i];
      projVec.copy(item.worldPos).project(camera);
      if (projVec.z < -1 || projVec.z > 1) {
        item.el.classList.add("is-hidden");
        continue;
      }

      const sx = (projVec.x * 0.5 + 0.5) * viewportWidth;
      const sy = (-projVec.y * 0.5 + 0.5) * viewportHeight;
      const w = item.estWidth;
      const h = item.estHeight;
      const pad = 8;

      const rect = {
        left: sx - w * 0.5 - pad,
        right: sx + w * 0.5 + pad,
        top: sy - h - pad,
        bottom: sy + pad
      };

      if (
        rect.left < leftBound ||
        rect.right > rightBound ||
        rect.top < topBound ||
        rect.bottom > bottomBound
      ) {
        item.el.classList.add("is-hidden");
        continue;
      }

      const distToCam = camera.position.distanceTo(item.worldPos);
      if (distToCam > 125) {
        item.el.classList.add("is-hidden");
        continue;
      }

      let isMatch = true;
      let priority = 100 - distToCam * 0.5;
      let isActive = false;

      if (item.kind === "hill") {
        isMatch = matchesLensHill(item.hill);
        const isRsi = item.hill.slug === "rsi";
        isActive = item.hill.slug === selectedHillSlug || item.hill.slug === hoveredHillSlug;
        if (isActive) priority += 900;
        if (isRsi) priority += 700;
        else if (item.hill.id === activeHillId) priority += 220;
        else priority += 120;
      } else {
        isMatch = matchesLensBeacon(item.beacon);
        isActive = item.beacon.slug === selectedSlug || item.beacon.slug === hoveredBeaconSlug;
        if (isActive) priority += 950;
        if (item.beacon.isRecent) priority += 360;
        if (item.beacon.hillId === activeHillId) priority += 240;
        if (variant === "teaser" && !item.beacon.isRecent && !isActive) {
          priority -= 400; // Teaser prioritizes RSI, newest articles & hills
        }
      }

      if (!isMatch && !isActive) {
        priority -= 280;
      }

      item.el.classList.toggle("is-active", isActive);
      item.el.classList.toggle("is-dimmed", !isMatch && !isActive);

      candidates.push({ item, sx, sy, rect, priority });
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const placedRects = [...hudObstacles];
    let visibleCount = 0;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (visibleCount >= maxLabels) {
        c.item.el.classList.add("is-hidden");
        continue;
      }

      const rect = c.rect;
      let collides = false;
      for (let j = 0; j < placedRects.length; j++) {
        const p = placedRects[j];
        if (!(rect.right < p.left || rect.left > p.right || rect.bottom < p.top || rect.top > p.bottom)) {
          collides = true;
          break;
        }
      }

      if (collides) {
        c.item.el.classList.add("is-hidden");
      } else {
        placedRects.push(rect);
        visibleCount++;
        c.item.el.classList.remove("is-hidden");
        c.item.el.style.transform = `translate(${Math.round(c.sx)}px, ${Math.round(c.sy)}px) translate(-50%, -100%)`;
      }
    }
  }

  // ---------- 7. Resize & Animation Loop ----------
  let paused = false;
  let destroyed = false;
  let rafId = null;
  let lastFrameMs = performance.now();
  let terrainNeedsMorph = false;
  let hudEmitTimer = 0;

  function resize() {
    if (destroyed) return;
    viewportWidth = Math.max(container.clientWidth || 800, 120);
    viewportHeight = Math.max(container.clientHeight || 480, 120);
    camera.aspect = viewportWidth / viewportHeight;
    camera.updateProjectionMatrix();
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(viewportWidth, viewportHeight, false);
    particleMat.uniforms.uPixelRatio.value = pr;
    impulseMat.uniforms.uPixelRatio.value = pr;
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", resize);

  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();

  function animate(nowMs) {
    if (destroyed) return;
    if (paused) {
      rafId = null;
      return;
    }

    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    terrainMat.uniforms.uTime.value += dt;
    particleMat.uniforms.uTime.value += dt;
    const targetModeMix = state.mode === "bayes" ? 1 : 0;
    terrainMat.uniforms.uModeMix.value += (targetModeMix - terrainMat.uniforms.uModeMix.value) * Math.min(1, dt * 4.5);

    const t = terrainMat.uniforms.uTime.value;

    // Smoothly morph terrain heights when mode or live data updates
    if (terrainNeedsMorph) {
      let maxDelta = 0;
      const lerpAlpha = Math.min(1, dt * 4.5);
      for (let i = 0; i < state.hills.length; i++) {
        const h = state.hills[i];
        h.currentHeight += (h.targetHeight - h.currentHeight) * lerpAlpha;
      }
      for (let i = 0; i < vertexCount; i++) {
        const cur = posAttr.getY(i);
        const nxt = cur + (targetYs[i] - cur) * lerpAlpha;
        posAttr.setY(i, nxt);
        maxDelta = Math.max(maxDelta, Math.abs(targetYs[i] - nxt));
      }
      posAttr.needsUpdate = true;
      terrainGeo.computeVertexNormals();

      const pAttr = particleGeo.attributes.position;
      for (let i = 0; i < particleCount; i++) {
        const px = pAttr.getX(i);
        const pz = pAttr.getZ(i);
        pAttr.setY(i, evaluateTerrainHeight(px, pz, state.hills) + pOffsets[i]);
      }
      pAttr.needsUpdate = true;

      for (let i = 0; i < hubEntries.length; i++) {
        const hEntry = hubEntries[i];
        const gy = evaluateTerrainHeight(hEntry.hill.x, hEntry.hill.z, state.hills);
        hEntry.group.position.y = gy + 0.15;
      }
      for (let i = 0; i < beaconEntries.length; i++) {
        const entry = beaconEntries[i];
        const by = evaluateTerrainHeight(entry.beacon.worldX, entry.beacon.worldZ, state.hills);
        entry.group.position.y = by + 0.15;
      }

      if (maxDelta < 0.015) {
        terrainNeedsMorph = false;
      }
    }

    // Animate 9 Theme Anchor Hubs & Central RSI Core
    const rsiSpinSpeed = 0.65 + Math.abs(Number(state.drivers?.mier || 0)) * 0.45 + Math.abs(Number(state.drivers?.doom || 0)) * 0.35;
    for (let i = 0; i < hubEntries.length; i++) {
      const h = hubEntries[i];
      const isMatch = matchesLensHill(h.hill);
      const isHighlighted = h.hill.slug === selectedHillSlug || h.hill.slug === hoveredHillSlug || (h.isRsi && activeLens === "rsi");
      const dimFactor = isMatch || isHighlighted ? 1.0 : 0.22;

      const coreScale = (isHighlighted ? 1.28 : 1.0) * (1 + 0.08 * Math.sin(t * 2.4 + i));
      h.core.scale.setScalar(coreScale);
      h.halo.scale.setScalar((isHighlighted ? 1.38 : 1.0) * (1 + 0.14 * Math.sin(t * 2.4 + i)));
      h.stemMat.opacity = (h.isRsi ? 0.85 : 0.55) * dimFactor;
      h.haloMat.opacity = (h.isRsi ? 0.34 : 0.22) * dimFactor;

      // Triple staggered expanding pulse rings
      for (let r = 0; r < h.rings.length; r++) {
        const phase = ((t * (h.isRsi ? 0.52 : 0.38)) + r * 0.333 + i * 0.11) % 1;
        const scale = 0.7 + phase * (h.isRsi ? 2.4 : 2.0);
        h.rings[r].scale.set(scale, scale, 1);
        h.ringMats[r].opacity = (1 - phase) * (h.isRsi ? 0.78 : 0.55) * dimFactor;
      }

      if (h.isRsi && h.orbit1 && h.orbit2) {
        h.orbit1.rotation.z += dt * rsiSpinSpeed;
        h.orbit1.rotation.y += dt * rsiSpinSpeed * 0.4;
        h.orbit2.rotation.z -= dt * rsiSpinSpeed * 0.85;
        h.orbit2.rotation.x += dt * rsiSpinSpeed * 0.3;
      }
    }

    // Animate Neural Axons & Highlight Active Connections
    const focusSlug = hoveredHillSlug || selectedHillSlug || (hoveredBeaconSlug && state.beacons.find((b) => b.slug === hoveredBeaconSlug)?.themeSlug) || (selectedSlug && state.beacons.find((b) => b.slug === selectedSlug)?.themeSlug);
    for (let i = 0; i < neuralEntries.length; i++) {
      const n = neuralEntries[i];
      const isLensMatch = matchesLensNeural(n);
      const touchesHoverBeacon =
        (hoveredBeaconSlug && n.beaconSlug === hoveredBeaconSlug) ||
        (selectedSlug && n.beaconSlug === selectedSlug);
      const touchesFocusHub = focusSlug && (n.fromSlug === focusSlug || n.toSlug === focusSlug);

      let targetOp = n.baseOpacity * (isLensMatch ? 1.0 : 0.16);
      if (touchesHoverBeacon || touchesFocusHub) {
        targetOp = Math.min(0.95, n.baseOpacity * 1.9);
      }
      n.lineMat.opacity += (targetOp - n.lineMat.opacity) * Math.min(1, dt * 8);
    }

    // Animate Event Beacons & Article Satellites
    for (let i = 0; i < beaconEntries.length; i++) {
      const entry = beaconEntries[i];
      const isSelected = entry.beacon.slug === selectedSlug;
      const isHovered = entry.beacon.slug === hoveredBeaconSlug;
      const isLensMatch = matchesLensBeacon(entry.beacon);
      const dimFactor = isLensMatch || isSelected || isHovered ? 1.0 : 0.2;

      const pulse = 1 + 0.18 * Math.sin(t * 3.0 + i * 0.85);
      entry.ring.scale.set(pulse * (isSelected ? 1.45 : 1), pulse * (isSelected ? 1.45 : 1), 1);
      entry.ringMat.opacity = (entry.beacon.isRecent ? 0.88 : 0.65) * dimFactor;

      if (entry.beacon.isRecent || isSelected || isHovered) {
        const p2 = ((t * 0.7 + i * 0.25) % 1);
        const s2 = 0.85 + p2 * 1.5;
        entry.outerRing.scale.set(s2, s2, 1);
        entry.outerRingMat.opacity = (1 - p2) * 0.72 * dimFactor;
      } else {
        entry.outerRingMat.opacity = 0;
      }

      entry.orb.scale.setScalar((isSelected ? 1.5 : (isHovered ? 1.3 : 1.0)) * (isLensMatch ? 1 : 0.75));
      entry.beamMat.opacity = (isSelected ? 0.95 : (isHovered ? 0.88 : 0.62)) * dimFactor;

      for (let s = 0; s < entry.satellites.length; s++) {
        const sat = entry.satellites[s];
        const a = sat.baseAngle + t * (0.55 + s * 0.15);
        const sx = Math.cos(a) * sat.radius;
        const sz = Math.sin(a) * sat.radius;
        sat.orb.position.set(sx, sat.baseY + Math.sin(t * 2 + s) * 0.14, sz);
        sat.orbMat.opacity = 0.88 * dimFactor;
        sat.lineMat.opacity = 0.42 * dimFactor;
        const lineAttr = sat.lineGeo.attributes.position;
        lineAttr.setXYZ(1, sx, sat.orb.position.y, sz);
        lineAttr.needsUpdate = true;
      }
    }

    if (hoverReticle.visible) {
      hoverReticle.rotation.z += dt * 1.4;
      hoverReticle.scale.setScalar(1 + 0.09 * Math.sin(t * 4.0));
    }

    // Update Synaptic Impulses along Bezier Curves
    let writeIdx = 0;
    for (let i = 0; i < impulseSlots.length && writeIdx < MAX_IMPULSES; i++) {
      const slot = impulseSlots[i];
      slot.t = (slot.t + dt * slot.speed) % 1;
      const isMatch = matchesLensNeural(slot.neuralEntry);
      slot.neuralEntry.curve.getPoint(slot.t, tmpVec);
      impPos[writeIdx * 3] = tmpVec.x;
      impPos[writeIdx * 3 + 1] = tmpVec.y;
      impPos[writeIdx * 3 + 2] = tmpVec.z;
      impSizes[writeIdx] = slot.size * (isMatch ? 1.0 : 0.6);
      impColors[writeIdx * 3] = slot.neuralEntry.baseColor.r;
      impColors[writeIdx * 3 + 1] = slot.neuralEntry.baseColor.g;
      impColors[writeIdx * 3 + 2] = slot.neuralEntry.baseColor.b;
      impAlphas[writeIdx] = isMatch ? 0.92 : 0.14;
      writeIdx++;
    }

    for (let i = burstImpulses.length - 1; i >= 0; i--) {
      const b = burstImpulses[i];
      b.t += dt * b.speed;
      if (b.t >= 1) {
        burstImpulses.splice(i, 1);
        continue;
      }
      if (writeIdx < MAX_IMPULSES) {
        b.neuralEntry.curve.getPoint(b.t, tmpVec);
        impPos[writeIdx * 3] = tmpVec.x;
        impPos[writeIdx * 3 + 1] = tmpVec.y;
        impPos[writeIdx * 3 + 2] = tmpVec.z;
        impSizes[writeIdx] = b.size;
        impColors[writeIdx * 3] = b.color.r;
        impColors[writeIdx * 3 + 1] = b.color.g;
        impColors[writeIdx * 3 + 2] = b.color.b;
        impAlphas[writeIdx] = Math.sin(b.t * Math.PI);
        writeIdx++;
      }
    }

    for (let i = writeIdx; i < MAX_IMPULSES; i++) {
      impAlphas[i] = 0;
    }
    impulseGeo.attributes.position.needsUpdate = true;
    impulseGeo.attributes.aSize.needsUpdate = true;
    impulseGeo.attributes.aColor.needsUpdate = true;
    impulseGeo.attributes.aAlpha.needsUpdate = true;

    // Camera motion: glide > autopilot orbit > free keyboard pan
    if (glide) {
      glide.t += dt / glide.duration;
      const rawT = Math.min(1, glide.t);
      const ease = 1 - Math.pow(1 - rawT, 3);
      orbitTarget.lerpVectors(glide.startTarget, glide.endTarget, ease);
      camera.position.lerpVectors(glide.startPos, glide.endPos, ease);
      camera.lookAt(orbitTarget);
      syncOrbitFromCamera();
      if (rawT >= 1) {
        glide = null;
      }
    } else if (autopilot) {
      orbitTheta += dt * (variant === "teaser" ? 0.095 : 0.082);
      orbitPhi = defaultPhi + Math.sin(t * 0.25) * 0.06;
      updateCameraFromOrbit();
    } else if (keysDown.size > 0) {
      const speed = 22 * dt;
      camera.getWorldDirection(forwardVec);
      forwardVec.y = 0;
      if (forwardVec.lengthSq() > 0.0001) forwardVec.normalize();
      rightVec.crossVectors(forwardVec, new THREE.Vector3(0, 1, 0)).normalize();

      if (keysDown.has("KeyW") || keysDown.has("ArrowUp")) orbitTarget.addScaledVector(forwardVec, speed);
      if (keysDown.has("KeyS") || keysDown.has("ArrowDown")) orbitTarget.addScaledVector(forwardVec, -speed);
      if (keysDown.has("KeyD") || keysDown.has("ArrowRight")) orbitTarget.addScaledVector(rightVec, speed);
      if (keysDown.has("KeyA") || keysDown.has("ArrowLeft")) orbitTarget.addScaledVector(rightVec, -speed);
      if (keysDown.has("KeyE")) orbitRadius = Math.max(14, orbitRadius - speed * 0.8);
      if (keysDown.has("KeyQ")) orbitRadius = Math.min(92, orbitRadius + speed * 0.8);

      orbitTarget.x = Math.max(-46, Math.min(46, orbitTarget.x));
      orbitTarget.z = Math.max(-46, Math.min(46, orbitTarget.z));
      updateCameraFromOrbit();
    }

    hudEmitTimer += dt;
    if (hudEmitTimer > 0.14) {
      hudEmitTimer = 0;
      activeHillId = findNearestHillId(orbitTarget.x, orbitTarget.z);
      emitCameraState();
    }

    renderer.render(scene, camera);
    updateSpatialLabels();
  }

  rafId = requestAnimationFrame(animate);

  return {
    isFallback: false,
    setData(newRawData) {
      const prevHeights = new Map(state.hills.map((h) => [h.id, h.currentHeight]));
      state = normalizeData(newRawData, state.mode);
      state.hills.forEach((h) => {
        h.currentHeight = prevHeights.get(h.id) ?? h.targetHeight;
      });
      populateTerrainTargets(false);
      terrainGeo.attributes.aHillColor.needsUpdate = true;
      terrainGeo.attributes.aRidge.needsUpdate = true;
      terrainMat.uniforms.uRsiIntensity.value = computeRsiIntensity(state.drivers);
      terrainNeedsMorph = true;
      rebuildWorldObjects();
      updateTextContourTexture(contourTexture, {
        events: state.beacons,
        drivers: state.drivers,
        t50: state.activeResult ? state.activeResult.t50 : 6.6,
        lambdaTotal: state.activeResult ? state.activeResult.lambdaTotal : 0.105
      });
    },
    setMode(nextMode) {
      const mode = nextMode === "bayes" ? "bayes" : "news";
      if (state.mode === mode) return;
      const prevHeights = new Map(state.hills.map((h) => [h.id, h.currentHeight]));
      state = normalizeData(state, mode);
      state.hills.forEach((h) => {
        h.currentHeight = prevHeights.get(h.id) ?? h.targetHeight;
      });
      populateTerrainTargets(false);
      terrainNeedsMorph = true;
    },
    setLens(nextLens) {
      const allowed = ["all", "rsi", "recent", "doom", "zoo", "mier", "gov"];
      activeLens = allowed.includes(nextLens) ? nextLens : "all";
      if (activeLens === "rsi") {
        const rsiHill = state.hills.find((h) => h.slug === "rsi");
        if (rsiHill) {
          autopilot = false;
          const peakY = evaluateTerrainHeight(rsiHill.x, rsiHill.z, state.hills);
          const targetVec = new THREE.Vector3(rsiHill.x, peakY + 4.5, rsiHill.z);
          const endPos = computeFramedCameraPosition(rsiHill.x, targetVec.y, rsiHill.z, 34, 0.55);
          startGlideTo(targetVec, endPos, 0.9);
          triggerPulse("rsi");
        }
      } else if (activeLens === "recent") {
        triggerPulse("recent");
      }
      emitCameraState();
    },
    setAutopilot(enabled) {
      autopilot = !!enabled;
      glide = null;
      emitCameraState();
    },
    flyToHill,
    flyToBeacon,
    resetView,
    triggerPulse,
    setSelectedSlug(slug) {
      selectedSlug = slug || null;
      if (!selectedSlug) selectedHillSlug = null;
    },
    setPaused(nextPaused) {
      const shouldPause = !!nextPaused;
      if (paused === shouldPause) return;
      paused = shouldPause;
      if (!paused && !destroyed && rafId === null) {
        lastFrameMs = performance.now();
        rafId = requestAnimationFrame(animate);
      }
    },
    resize,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);

      clearAllDynamicSceneObjects();

      hubStemGeo.dispose();
      rsiStemGeo.dispose();
      hubCoreGeo.dispose();
      hubHaloGeo.dispose();
      rsiCoreGeo.dispose();
      rsiHaloGeo.dispose();
      hubPulseRingGeo.dispose();
      rsiPulseRingGeo.dispose();
      rsiOrbit1Geo.dispose();
      rsiOrbit2Geo.dispose();
      hubHitGeo.dispose();

      beaconBeamGeo.dispose();
      beaconOrbGeo.dispose();
      beaconRingGeo.dispose();
      beaconOuterRingGeo.dispose();
      beaconHitGeo.dispose();
      satOrbGeo.dispose();
      reticleGeo.dispose();
      reticleMat.dispose();

      impulseGeo.dispose();
      impulseMat.dispose();
      terrainGeo.dispose();
      terrainMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      if (contourTexture) contourTexture.dispose();

      renderer.dispose();
      if (spatialLayer.parentNode) {
        spatialLayer.parentNode.removeChild(spatialLayer);
      }
      if (createdCanvas && canvas.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
    }
  };
}
