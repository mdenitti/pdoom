import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { computeLiveState } from "../services/snapshot-service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../../..");

const NUANCE_LABELS = Object.freeze({
  regie: "Menselijke Regie",
  zoo: "De Gouden Kooi p(zoo)",
  mier: "De Mierenhoop"
});

const SOCIAL_CRAWLER_RE = /(facebookexternalhit|facebot|linkedinbot|whatsapp|twitterbot|slackbot|discordbot|telegrambot|applebot|pinterest|skypeuripreview|embedly|quora link preview|vkshare|outbrain|googlebot|bingbot|crawler|spider|preview|\bbot\b)/i;

function isSocialCrawler(userAgent) {
  return SOCIAL_CRAWLER_RE.test(String(userAgent || ""));
}

function readDefaultOgPng() {
  const candidates = [
    path.join(PROJECT_ROOT, "public/og-image.png"),
    path.join(PROJECT_ROOT, "dist/og-image.png")
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath);
    }
  }
  return null;
}

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeVoteParam(raw) {
  const val = String(raw || "").trim().toLowerCase();
  return val === "ja" || val === "nee" ? val : null;
}

function normalizeNuanceParam(vote, raw) {
  if (vote !== "nee") return null;
  const val = String(raw || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(NUANCE_LABELS, val) ? val : null;
}

/**
 * Create Express router for Open Graph social share HTML and SyntraPXL PNG/SVG preview cards.
 */
export function createShareRouter({ db }) {
  const router = express.Router();

  router.get("/share/:vote/og.png", (req, res) => {
    const vote = normalizeVoteParam(req.params.vote);
    if (!vote) {
      return res.status(404).type("text/plain").send("Ongeldige stemkeuze.");
    }
    const png = readDefaultOgPng();
    if (!png) {
      return res.status(404).type("text/plain").send("Open Graph PNG niet gevonden.");
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.send(png);
  });

  router.get("/share/:vote/og.svg", (req, res) => {
    const vote = normalizeVoteParam(req.params.vote);
    if (!vote) {
      return res.status(404).type("text/plain").send("Ongeldige stemkeuze.");
    }

    const nuance = normalizeNuanceParam(vote, req.query.nuance);
    const groupSlug = typeof req.query.group === "string" && req.query.group.trim()
      ? req.query.group.trim()
      : "algemeen";
    const state = computeLiveState(db, groupSlug);

    const isJa = vote === "ja";
    const choiceColor = isJa ? "#FF3521" : "#009B48";
    const choiceHeadline = isJa ? "JA, AI WORDT HET EINDE" : "NEE, DE MENS OVERLEEFT";
    const nuanceLine = nuance
      ? `Scenario: ${NUANCE_LABELS[nuance]}`
      : (isJa ? "Stem uitgebracht voor p(doom)" : "Stem uitgebracht voor overleving");

    const t50Text = `${state.bayes.t50.toFixed(2)} JAAR`;
    const pDoomNews = `${(state.cox.probs.doom * 100).toFixed(1)}%`;
    const pDoomBayes = `${(state.bayes.probs.doom * 100).toFixed(1)}%`;
    const jaPct = `${state.votes.ja_pct.toFixed(1)}%`;
    const neePct = `${state.votes.nee_pct.toFixed(1)}%`;
    const statusLabel = state.cox.govLevel.shortLabel;
    const statusColor = state.cox.govLevel.code === "red"
      ? "#FF3521"
      : (state.cox.govLevel.code === "orange" ? "#FBBA00" : "#009B48");

    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="p-doom.be I VOTED deelkaart">
  <rect width="1200" height="630" fill="#22262D" />
  <rect x="0" y="0" width="1200" height="14" fill="${choiceColor}" />
  <rect x="0" y="556" width="1200" height="74" fill="#1A1D22" />

  <g transform="translate(64, 58)">
    <rect x="0" y="0" width="184" height="44" rx="22" fill="#FFFFFF" />
    <circle cx="24" cy="22" r="8" fill="${choiceColor}" />
    <text x="44" y="29" font-family="Barlow Condensed, Arial, sans-serif" font-size="24" font-weight="700" fill="#22262D" letter-spacing="1.5">I VOTED</text>

    <rect x="200" y="0" width="210" height="44" rx="22" fill="#1A1D22" stroke="${statusColor}" stroke-width="2" />
    <text x="305" y="29" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="18" font-weight="700" fill="${statusColor}">STATUS: ${escapeXml(statusLabel)}</text>
  </g>

  <text x="64" y="168" font-family="Lato, Arial, sans-serif" font-size="26" font-weight="700" fill="#BFBFBF">DE STEM VAN HET VOLK · ${escapeXml(state.group.title)}</text>
  <text x="64" y="246" font-family="Barlow Condensed, Arial, sans-serif" font-size="76" font-weight="700" fill="${choiceColor}" letter-spacing="1">${escapeXml(choiceHeadline)}</text>
  <text x="64" y="296" font-family="Lato, Arial, sans-serif" font-size="28" fill="#FFFFFF">${escapeXml(nuanceLine)}</text>

  <g transform="translate(64, 344)">
    <rect x="0" y="0" width="336" height="162" rx="24" fill="#1A1D22" stroke="#4E5460" stroke-width="1.5" />
    <text x="28" y="42" font-family="Lato, Arial, sans-serif" font-size="18" font-weight="700" fill="#BFBFBF">LIVE AFTELKLOK T50</text>
    <text x="28" y="102" font-family="Barlow Condensed, Arial, sans-serif" font-size="56" font-weight="700" fill="#FFFFFF">${escapeXml(t50Text)}</text>
    <text x="28" y="138" font-family="IBM Plex Mono, monospace" font-size="18" fill="#FBBA00">Met publieksstemmen (N=${state.votes.total})</text>

    <rect x="364" y="0" width="336" height="162" rx="24" fill="#1A1D22" stroke="#4E5460" stroke-width="1.5" />
    <text x="392" y="42" font-family="Lato, Arial, sans-serif" font-size="18" font-weight="700" fill="#BFBFBF">P(DOOM) VERGELIJKING</text>
    <text x="392" y="96" font-family="Barlow Condensed, Arial, sans-serif" font-size="48" font-weight="700" fill="#FF3521">${escapeXml(pDoomBayes)} Volk+Nieuws</text>
    <text x="392" y="138" font-family="IBM Plex Mono, monospace" font-size="18" fill="#BFBFBF">Puur nieuwsmodel: ${escapeXml(pDoomNews)}</text>

    <rect x="728" y="0" width="344" height="162" rx="24" fill="#920000" />
    <text x="756" y="42" font-family="Lato, Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">HUIDIGE STEMSTAND</text>
    <text x="756" y="96" font-family="Barlow Condensed, Arial, sans-serif" font-size="46" font-weight="700" fill="#FFFFFF">${escapeXml(jaPct)} JA · ${escapeXml(neePct)} NEE</text>
    <text x="756" y="138" font-family="Lato, Arial, sans-serif" font-size="20" fill="#FFFFFF">Scan of bezoek p-doom.be/stem</text>
  </g>

  <text x="64" y="601" font-family="Lato, Arial, sans-serif" font-size="22" font-weight="700" fill="#FFFFFF">p-doom.be</text>
  <text x="200" y="601" font-family="Lato, Arial, sans-serif" font-size="20" fill="#BFBFBF">Initiatief van cursisten Full stack &amp; AI automation developer · SyntraPXL</text>
</svg>`;

    res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, max-age=0");
    return res.send(svg);
  });

  router.get("/share/:vote", (req, res) => {
    const vote = normalizeVoteParam(req.params.vote);
    if (!vote) {
      return res.status(404).type("text/plain").send("Ongeldige deellink.");
    }

    const nuance = normalizeNuanceParam(vote, req.query.nuance);
    const groupSlug = typeof req.query.group === "string" && req.query.group.trim()
      ? req.query.group.trim()
      : "algemeen";
    const state = computeLiveState(db, groupSlug);

    const isJa = vote === "ja";
    const voteLabel = isJa ? "JA, AI wordt het einde" : "NEE, de mens overleeft";
    const nuanceSuffix = nuance ? ` (${NUANCE_LABELS[nuance]})` : "";
    const title = `Ik stemde ${vote.toUpperCase()}${nuanceSuffix} op p-doom.be · T50 = ${state.bayes.t50.toFixed(1)} jaar`;
    const description = `${voteLabel}${nuanceSuffix}. Live publieksstand in '${state.group.title}': ${state.votes.ja_pct.toFixed(1)}% JA vs ${state.votes.nee_pct.toFixed(1)}% NEE (${state.votes.total} stemmen). Initiatief van cursisten Full stack & AI automation developer · SyntraPXL.`;

    const host = req.get("host") || "p-doom.be";
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const baseUrl = `${proto}://${host}`;
    const targetPath = `/stem/${encodeURIComponent(state.group.slug)}`;
    const ogImageQuery = new URLSearchParams({ group: state.group.slug });
    if (nuance) ogImageQuery.set("nuance", nuance);
    const ogImageUrl = `${baseUrl}/share/${vote}/og.png?${ogImageQuery.toString()}`;
    const canonicalUrl = `${baseUrl}/share/${vote}?${ogImageQuery.toString()}`;
    const accent = isJa ? "#FF3521" : "#009B48";
    const crawler = isSocialCrawler(req.get("user-agent") || "");
    const metaRefresh = crawler
      ? ""
      : `\n  <meta http-equiv="refresh" content="0;url=${escapeXml(targetPath)}">`;
    const ogImageAlt = `p-doom.be I VOTED (${vote.toUpperCase()}) deelkaart`;

    const html = `<!doctype html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeXml(title)}</title>
  <link rel="canonical" href="${escapeXml(canonicalUrl)}">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <meta name="description" content="${escapeXml(description)}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="nl_BE">
  <meta property="og:site_name" content="p-doom.be · SyntraPXL">
  <meta property="og:title" content="${escapeXml(title)}">
  <meta property="og:description" content="${escapeXml(description)}">
  <meta property="og:url" content="${escapeXml(canonicalUrl)}">
  <meta property="og:image" content="${escapeXml(ogImageUrl)}">
  <meta property="og:image:secure_url" content="${escapeXml(ogImageUrl)}">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeXml(ogImageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeXml(title)}">
  <meta name="twitter:description" content="${escapeXml(description)}">
  <meta name="twitter:image" content="${escapeXml(ogImageUrl)}">
  <meta name="twitter:image:alt" content="${escapeXml(ogImageAlt)}">${metaRefresh}
  <style>
    body { margin: 0; font-family: Lato, Arial, sans-serif; background: #22262D; color: #FFFFFF; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 620px; background: #1A1D22; border-radius: 16px; padding: 32px; border: 1px solid #4E5460; }
    .badge { display: inline-block; background: ${accent}; color: #FFFFFF; font-weight: 700; border-radius: 6px; padding: 6px 14px; font-size: 13px; letter-spacing: 0.08em; }
    h1 { margin: 16px 0 8px; font-size: 28px; line-height: 1.2; }
    p { color: #BFBFBF; line-height: 1.5; margin: 0 0 20px; }
    a.btn { display: inline-block; background: #FF3521; color: #FFFFFF; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 8px; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">I VOTED · ${escapeXml(vote.toUpperCase())}</span>
    <h1>${escapeXml(voteLabel)}${escapeXml(nuanceSuffix)}</h1>
    <p>${escapeXml(description)}</p>
    <a class="btn" href="${escapeXml(targetPath)}">Ga naar het stembriefje van ${escapeXml(state.group.title)}</a>
  </main>
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Vary", "User-Agent");
    return res.send(html);
  });

  return router;
}
