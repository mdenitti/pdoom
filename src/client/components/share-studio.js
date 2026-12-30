import { t50CalendarYear } from "../../shared/risk-engine.js";
import { fullUrl } from "../base-path.js";
import { escapeHtml, showToast } from "./layout.js";

function getNuanceLabel(nuance) {
  const map = {
    regie: "Menselijke Regie",
    zoo: "De Gouden Kooi p(zoo)",
    mier: "De Mierenhoop"
  };
  return map[nuance] || "";
}

/**
 * Build normalized share metadata and social URLs for a voter's choice.
 */
export function buildSharePayload({ group, cox, bayes, votes, voteRecord }) {
  const ja = (votes && votes.ja) || 0;
  const nee = (votes && votes.nee) || 0;
  const totalVotes = ja + nee;
  const jaPct = totalVotes > 0 ? (ja / totalVotes) * 100 : 0;
  const neePct = totalVotes > 0 ? (nee / totalVotes) * 100 : 0;

  const userVote = voteRecord ? voteRecord.vote : null;
  const userNuance = voteRecord ? (voteRecord.survivalScenario || voteRecord.survival_scenario || null) : null;
  const groupSlug = (group && group.slug) || "algemeen";
  const groupTitle = (group && group.title) || "Algemeen Publiek";

  const baseStance = userVote === "ja" ? "JA, einde mensheid" : "NEE, we overleven";
  const nuanceLabel = userVote === "nee" && userNuance ? getNuanceLabel(userNuance) : "";
  const stanceShort = nuanceLabel ? `${baseStance} (${nuanceLabel})` : baseStance;

  let stanceText = "NEE, we overleven";
  if (userVote === "ja") {
    stanceText = "JA (einde mensheid / p(doom))";
  } else if (userVote === "nee" && userNuance === "zoo") {
    stanceText = "NEE, maar wel De Gouden Kooi p(zoo)";
  } else if (userVote === "nee" && userNuance === "mier") {
    stanceText = "NEE (De Mierenhoop)";
  } else if (userVote === "nee" && userNuance === "regie") {
    stanceText = "NEE, wij houden Menselijke Regie";
  }

  const modelDoomPct = `${(cox.probs.doom * 100).toFixed(1)}%`;
  const t50 = bayes.t50.toFixed(1);
  const shareRoute = `/share/${userVote === "ja" ? "ja" : "nee"}?group=${encodeURIComponent(groupSlug)}${userNuance ? `&nuance=${encodeURIComponent(userNuance)}` : ""}`;
  const shareUrl = fullUrl(shareRoute);
  const stemUrl = fullUrl(`/stem/${encodeURIComponent(groupSlug)}`);
  const hashtags = "#pdoom #pzoo #AI #SyntraPXL";

  const baseText =
    `Ik heb gestemd op p-doom.be! Mijn stem: ${stanceText}. ` +
    `Het publiek schat ${jaPct.toFixed(1)}% JA (nieuwsmodel: ${modelDoomPct}), ` +
    `de aftelklok staat op ${t50} jaar. Wat denk jij?`;
  const text = `${baseText} ${hashtags}`;
  const fullMsg = `${baseText} ${shareUrl} ${hashtags}`;

  return {
    userVote,
    userNuance,
    groupSlug,
    groupTitle,
    stanceShort,
    stanceText,
    baseStance,
    nuanceLabel,
    url: shareUrl,
    stemUrl,
    hashtags,
    baseText,
    text,
    fullMsg,
    totalVotes,
    jaPct,
    neePct,
    modelDoomPct,
    t50,
    cox,
    bayes
  };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draw the 1200x630 SyntraPXL "I VOTED" social share card onto an HTMLCanvasElement.
 */
export function renderVotedCardCanvas(payload, targetCanvas = null) {
  const canvas = targetCanvas || document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");

  const bgGrad = ctx.createLinearGradient(0, 0, 1200, 630);
  bgGrad.addColorStop(0, "#1A1D22");
  bgGrad.addColorStop(0.55, "#22262D");
  bgGrad.addColorStop(1, "#343943");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1200, 630);

  ctx.fillStyle = "#FF3521";
  ctx.fillRect(0, 0, 20, 630);

  // Decorative SyntraPXL concentric arcs (top-right)
  ctx.save();
  ctx.lineCap = "round";
  [
    { r: 190, w: 14, a: 0.2 },
    { r: 245, w: 16, a: 0.14 },
    { r: 300, w: 12, a: 0.09 }
  ].forEach((arc) => {
    ctx.beginPath();
    ctx.strokeStyle = `rgba(255, 53, 33, ${arc.a})`;
    ctx.lineWidth = arc.w;
    ctx.arc(1140, 65, arc.r, Math.PI * 0.52, Math.PI * 1.15);
    ctx.stroke();
  });
  ctx.restore();

  // Tilted white SyntraPXL "I VOTED" sticker
  ctx.save();
  const stW = 266;
  const stH = 76;
  ctx.translate(58 + stW / 2, 32 + stH / 2);
  ctx.rotate((-2.5 * Math.PI) / 180);

  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;
  roundRectPath(ctx, -stW / 2, -stH / 2, stW, stH, stH / 2);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  roundRectPath(ctx, -stW / 2 + 5, -stH / 2 + 5, stW - 10, stH - 10, (stH - 10) / 2);
  ctx.strokeStyle = "#FF3521";
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-86, 0, 22, 0, Math.PI * 2);
  ctx.fillStyle = "#FF3521";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-96, 1);
  ctx.lineTo(-88, 9);
  ctx.lineTo(-74, -8);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  ctx.fillStyle = "#FF3521";
  ctx.font = '700 38px "Barlow Condensed", "Lato", sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("I VOTED", -54, -7);

  ctx.fillStyle = "#4E5460";
  ctx.font = '700 13px "IBM Plex Mono", monospace';
  ctx.fillText("p-doom.be", -52, 20);
  ctx.restore();

  // Top center-left branding
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 36px "Barlow Condensed", "Lato", sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("P-DOOM.BE", 350, 38);

  ctx.fillStyle = "#FF6253";
  ctx.font = '700 16px "IBM Plex Mono", monospace';
  ctx.fillText("DE STEM VAN HET VOLK · AI RISICO-INDEX", 350, 80);

  ctx.fillStyle = "#BFBFBF";
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.textAlign = "right";
  ctx.fillText(`SyntraPXL · Groep: ${payload.groupSlug}`, 1144, 58);

  // Middle-left card
  const leftX = 58;
  const midY = 148;
  const leftW = 724;
  const midH = 232;

  roundRectPath(ctx, leftX, midY, leftW, midH, 26);
  ctx.fillStyle = "rgba(255, 255, 255, 0.065)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#BFBFBF";
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  ctx.fillText("WORDT AI HET EINDE VAN DE MENSHEID?", leftX + 28, midY + 22);

  const isJa = payload.userVote === "ja";
  const pillW = 668;
  const pillH = 58;
  const pillX = leftX + 28;
  const pillY = midY + 52;
  const stancePillText = isJa ? "MIJN STEM: JA, EINDE MENSHEID" : "MIJN STEM: NEE, WE OVERLEVEN";

  roundRectPath(ctx, pillX, pillY, pillW, pillH, 29);
  ctx.fillStyle = isJa ? "#FF3521" : "#009B48";
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '900 24px "Lato", sans-serif';
  ctx.textBaseline = "middle";
  ctx.fillText(stancePillText, pillX + 24, pillY + pillH / 2);

  if (payload.nuanceLabel) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.font = '700 16px "Lato", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(payload.nuanceLabel, pillX + pillW - 22, pillY + pillH / 2);
  }

  // 4-scenario stacked bar
  const sBarX = leftX + 28;
  const sBarY = midY + 138;
  const sBarW = 668;
  const sBarH = 26;
  const segs = [
    { p: payload.bayes.probs.regie, c: "#009B48", name: "Regie" },
    { p: payload.bayes.probs.zoo, c: "#FBBA00", name: "p(zoo)" },
    { p: payload.bayes.probs.mier, c: "#4E5460", name: "Mier" },
    { p: payload.bayes.probs.doom, c: "#FF3521", name: "p(doom)" }
  ];

  ctx.save();
  roundRectPath(ctx, sBarX, sBarY, sBarW, sBarH, 13);
  ctx.clip();
  let curX = sBarX;
  segs.forEach((seg) => {
    const w = seg.p * sBarW;
    ctx.fillStyle = seg.c;
    ctx.fillRect(curX, sBarY, w + 1, sBarH);
    curX += w;
  });
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  let legX = sBarX;
  segs.forEach((seg, idx) => {
    ctx.beginPath();
    ctx.arc(legX + 6, sBarY + 46, 5, 0, Math.PI * 2);
    ctx.fillStyle = seg.c;
    ctx.fill();
    ctx.fillStyle = "#E9EBEE";
    ctx.fillText(`${seg.name} ${(seg.p * 100).toFixed(1)}%`, legX + 16, sBarY + 38);
    legX += idx < 3 ? 170 : 0;
  });

  // Middle-right crimson T50 card
  const rightX = 812;
  const rightW = 332;
  roundRectPath(ctx, rightX, midY, rightW, midH, 26);
  ctx.fillStyle = "#920000";
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.font = '700 16px "Lato", sans-serif';
  ctx.fillText("PUBLIEKE AFTELKLOK T50", rightX + 26, midY + 24);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 66px "Barlow Condensed", "Lato", sans-serif';
  ctx.fillText(`${payload.t50} JAAR`, rightX + 26, midY + 56, rightW - 52);

  ctx.fillStyle = "#FDE68A";
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.fillText(`Mediaan: ca. ${t50CalendarYear(payload.bayes.t50)}`, rightX + 26, midY + 144, rightW - 52);

  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.font = '400 16px "Lato", sans-serif';
  ctx.fillText(`Nieuwsmodel: ${payload.modelDoomPct} p(doom)`, rightX + 26, midY + 182, rightW - 52);

  // Bottom bar
  const botX = 58;
  const botY = 408;
  const botW = 1086;
  const botH = 136;

  roundRectPath(ctx, botX, botY, botW, botH, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(botX + 618, botY + 24);
  ctx.lineTo(botX + 618, botY + botH - 24);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#BFBFBF";
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  ctx.fillText(`GROEPSSTAND ${payload.groupSlug.toUpperCase()} (n = ${payload.totalVotes})`, botX + 28, botY + 20);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '700 32px "Barlow Condensed", "Lato", sans-serif';
  ctx.fillText(`${payload.jaPct.toFixed(1)}% JA  ·  ${payload.neePct.toFixed(1)}% NEE`, botX + 28, botY + 46);

  const gBarX = botX + 28;
  const gBarY = botY + 94;
  const gBarW = 558;
  const gBarH = 18;
  roundRectPath(ctx, gBarX, gBarY, gBarW, gBarH, 9);
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.fill();

  const jaW = Math.max(14, (gBarW * payload.jaPct) / 100);
  roundRectPath(ctx, gBarX, gBarY, jaW, gBarH, 9);
  ctx.fillStyle = "#FF3521";
  ctx.fill();

  const neeX = gBarX + jaW + 4;
  const neeW = Math.max(14, gBarX + gBarW - neeX);
  roundRectPath(ctx, neeX, gBarY, neeW, gBarH, 9);
  ctx.fillStyle = "#009B48";
  ctx.fill();

  const ctaX = botX + 648;
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '900 22px "Lato", sans-serif';
  ctx.fillText("Deel jouw stem en daag anderen uit", ctaX, botY + 22);

  ctx.fillStyle = "#FF6253";
  ctx.font = '700 18px "IBM Plex Mono", monospace';
  ctx.fillText(payload.stemUrl, ctaX, botY + 58, 415);

  ctx.fillStyle = "#BFBFBF";
  ctx.font = '700 16px "IBM Plex Mono", monospace';
  ctx.fillText(payload.hashtags, ctaX, botY + 92);

  ctx.fillStyle = "#929292";
  ctx.font = '700 16px "Lato", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("p-doom.be · Initiatief van cursisten Full stack & AI automation developer · SyntraPXL", 600, 586);

  return canvas;
}

export async function buildVotedCardBlob(payload) {
  if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Continue with fallback fonts
    }
  }
  const canvas = renderVotedCardCanvas(payload);
  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise((resolve) => {
    if (canvas.toBlob) {
      canvas.toBlob((b) => resolve(b), "image/png");
    } else {
      resolve(null);
    }
  });
  return { blob, dataUrl };
}

export async function copyTextToClipboard(text) {
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }
  if (!copied) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    document.body.removeChild(ta);
  }
  return copied;
}

export async function downloadVotedPng(payload) {
  const { blob, dataUrl } = await buildVotedCardBlob(payload);
  const filename = `p-doom-i-voted-${payload.userVote || "nee"}-${payload.groupSlug}.png`;
  const a = document.createElement("a");
  if (blob) {
    const objUrl = URL.createObjectURL(blob);
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
  } else {
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  showToast("1200x630 PNG deelkaart gedownload!");
}

export async function nativeShareVoted(payload) {
  if (typeof navigator.share !== "function") {
    showToast("Web Share niet ondersteund in deze browser. Gebruik Download PNG of Kopieer.");
    return;
  }
  const shareBase = {
    title: "I VOTED op p-doom.be",
    text: payload.text,
    url: payload.url
  };
  try {
    const { blob } = await buildVotedCardBlob(payload);
    if (blob && typeof File === "function") {
      const file = new File([blob], `p-doom-i-voted-${payload.userVote || "nee"}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ ...shareBase, files: [file] });
        return;
      }
    }
    await navigator.share(shareBase);
  } catch (err) {
    if (err && err.name !== "AbortError") {
      await navigator.share(shareBase).catch(() => {});
    }
  }
}

/**
 * Render the compact inline "I VOTED" Share Box (dark on red hero card, or light on /stem).
 */
export function renderShareBoxHtml(payload, { variant = "dark" } = {}) {
  const cls = variant === "light" ? "share-box-light" : "share-box";
  const hasNative = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const waHref = `https://wa.me/?text=${encodeURIComponent(payload.fullMsg)}`;
  const liHref = `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(payload.fullMsg)}`;
  const xHref = `https://x.com/intent/tweet?text=${encodeURIComponent(payload.text)}&url=${encodeURIComponent(payload.url)}`;

  return `
    <div class="${cls}">
      <div class="share-header-row">
        <button type="button" class="voted-sticker pop" data-share-preview title="Klik om deelkaart (1200x630 PNG) te bekijken">
          <span class="voted-sticker-check" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
          </span>
          <span class="voted-sticker-text">
            <span class="voted-sticker-title">I VOTED</span>
            <span class="voted-sticker-sub">p-doom.be</span>
          </span>
        </button>
        <div class="share-stance-meta">
          <strong>Jouw badge: ${escapeHtml(payload.stanceShort)}</strong>
          <span style="font-size:11.5px; opacity:0.88;">Klik op de sticker voor jouw 1200x630 PNG-preview</span>
        </div>
      </div>
      <div class="share-actions">
        ${hasNative ? `<button type="button" class="share-btn" data-share-action="native">Deel</button>` : ""}
        <a class="share-btn" href="${waHref}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a class="share-btn" href="${liHref}" target="_blank" rel="noopener noreferrer">LinkedIn</a>
        <a class="share-btn" href="${xHref}" target="_blank" rel="noopener noreferrer">X</a>
        <button type="button" class="share-btn" data-share-action="copy">Kopieer /share</button>
        <button type="button" class="share-btn share-btn-primary" data-share-action="download">Download PNG</button>
      </div>
    </div>
  `;
}

/**
 * Open the live 1200x630 PNG preview modal.
 */
export async function openSharePreviewModal(payload) {
  const existing = document.getElementById("sharePreviewModalBackdrop");
  if (existing) existing.remove();

  const backdrop = document.createElement("div");
  backdrop.id = "sharePreviewModalBackdrop";
  backdrop.className = "modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.innerHTML = `
    <div class="modal-card">
      <div class="modal-head">
        <h3 class="display" style="font-size:28px; margin:0;">Deel jouw stem en daag anderen uit</h3>
        <button type="button" class="modal-close" data-modal-close aria-label="Sluiten">&times;</button>
      </div>
      <p style="font-size:13.5px; color:var(--color-basic-5); margin:0;">
        Kant-en-klare <strong>1200x630 PNG</strong> met jouw stem, de actuele <strong>T50-klok</strong> en je groepsstand.
      </p>
      <img id="shareModalPreviewImg" class="share-preview-img" alt="I VOTED p-doom.be deelkaart (1200x630)" />
      <div class="share-caption-preview">${escapeHtml(payload.fullMsg)}</div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end;">
        ${typeof navigator !== "undefined" && typeof navigator.share === "function" ? `<button type="button" class="btn-pill-outline" data-modal-native>Deel afbeelding</button>` : ""}
        <button type="button" class="btn-pill-outline" data-modal-copy>Kopieer tekst &amp; /share-link</button>
        <button type="button" class="btn-pill" data-modal-download>Download PNG (1200x630)</button>
        <button type="button" class="btn-pill-dark" data-modal-close>Sluiten</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const { dataUrl } = await buildVotedCardBlob(payload);
  const img = backdrop.querySelector("#shareModalPreviewImg");
  if (img) img.src = dataUrl;

  const close = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onEsc);
  };
  const onEsc = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onEsc);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelectorAll("[data-modal-close]").forEach((btn) => btn.addEventListener("click", close));
  backdrop.querySelector("[data-modal-download]")?.addEventListener("click", () => downloadVotedPng(payload));
  backdrop.querySelector("[data-modal-native]")?.addEventListener("click", () => nativeShareVoted(payload));
  backdrop.querySelector("[data-modal-copy]")?.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(payload.fullMsg);
    showToast(ok ? "Deeltekst en /share-link gekopieerd!" : "Kopieer de tekst handmatig uit het vak.");
  });
}

/**
 * Attach event handlers inside a container rendering `renderShareBoxHtml`.
 */
export function bindShareBoxEvents(containerEl, payload) {
  if (!containerEl || !payload) return;
  containerEl.querySelector("[data-share-preview]")?.addEventListener("click", () => openSharePreviewModal(payload));
  containerEl.querySelector('[data-share-action="download"]')?.addEventListener("click", () => downloadVotedPng(payload));
  containerEl.querySelector('[data-share-action="native"]')?.addEventListener("click", () => nativeShareVoted(payload));
  containerEl.querySelector('[data-share-action="copy"]')?.addEventListener("click", async () => {
    const ok = await copyTextToClipboard(payload.fullMsg);
    showToast(ok ? "Deeltekst en /share-link gekopieerd!" : "Kopieer de link handmatig.");
  });
}
