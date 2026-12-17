import crypto from "node:crypto";
import express from "express";
import { TEAM_MEMBERS } from "../../client/data/team.js";

const STATIC_FALLBACK_DATE = "2026-12-16";

const DEFAULT_SEO = Object.freeze({
  status: 200,
  title: "p-doom.be · SyntraPXL Full stack & AI automation developer",
  description:
    "p-doom.be: Vlaamse openbare AI-risico-index, Competing-Risks aftelklok en publiekspeiling door cursisten Full stack & AI automation developer van SyntraPXL.",
  ogType: "website",
  robots: null
});

const STATIC_ROUTE_SEO = Object.freeze({
  "/cijfers": {
    title: "Alle cijfers, scenario's & nieuwsbronnen · p-doom.be",
    description:
      "Het volledige p-doom.be dashboard met vier AI-toekomstscenario's, 3D Motorkap, AI-2027 en alle doorzoekbare AI-gebeurtenissen."
  },
  "/motorkap": {
    title: "3D Motorkap · p-doom.be AI-risicoradar",
    description:
      "Verken de interactieve 3D Motorkap van p-doom.be met negen AI-risicothema's, nieuwsbakens en Competing-Risks scenario's."
  },
  "/verloop": {
    title: "Historisch Verloop (2023-2026) · p-doom.be",
    description:
      "Volg de tijdlijn van p(doom), Competing-Risks T50-aftelklok en grote AI-veiligheidsmijlpalen tussen 2023 en 2026."
  },
  "/methode": {
    title: "Methode & Competing-Risks Wiskunde · p-doom.be",
    description:
      "Hoe p-doom.be vier AI-toekomstscenario's (Regie, Gouden Kooi, Mierenhoop, Doom) modelleert met Cox-risico's en Bayesiaanse updates."
  },
  "/faq": {
    title: "FAQ & Begrippenlijst · p-doom.be",
    description:
      "Antwoorden op veelgestelde vragen over p(doom), p(zoo), T50, LLM-classificatie en de publieksstemming op p-doom.be."
  },
  "/api": {
    title: "Publieke API & Live Badge · p-doom.be",
    description:
      "Gratis open JSON-API zonder API-key en embeddable SVG-badge voor de p(doom) AI Risico-index onder CC BY 4.0."
  },
  "/stem": {
    title: "Publiekspeiling: Stem over AI & p(doom) · p-doom.be",
    description:
      "Breng anoniem je stem uit op p-doom.be en vergelijk het publieksoordeel met het dagelijkse AI-nieuwsmodel."
  },
  "/team": {
    title: "Team SyntraPXL · p-doom.be",
    description:
      "Maak kennis met de 13 cursisten en docent Full stack & AI automation developer bij SyntraPXL achter p-doom.be."
  }
});

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtmlAttr(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeOrigin(siteUrl = "https://p-doom.be") {
  const clean = String(siteUrl || "").trim().replace(/\/+$/, "");
  return clean || "https://p-doom.be";
}

function truncateMeta(text, maxLen = 158) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen - 3).trimEnd() + "...";
}

/**
 * Format a SQLite/ISO/epoch timestamp (seconds or milliseconds) as ISO-8601 UTC or YYYY-MM-DD.
 */
export function formatLastmod(raw) {
  if (raw === null || raw === undefined) return null;

  if (typeof raw === "number" || (typeof raw === "string" && /^\d+(?:\.\d+)?$/.test(raw.trim()))) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return null;
    const ms = num > 100000000000 ? num : num * 1000;
    return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  let str = String(raw).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    str = str.replace(" ", "T") + "Z";
  }
  const ms = Date.parse(str);
  if (Number.isNaN(ms) || ms <= 0) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function maxLastmod(...candidates) {
  let bestMs = -1;
  let bestVal = null;
  for (const candidate of candidates) {
    const formatted = formatLastmod(candidate);
    if (!formatted) continue;
    const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(formatted) ? `${formatted}T00:00:00Z` : formatted);
    if (!Number.isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      bestVal = formatted;
    }
  }
  return bestVal;
}

/**
 * Build the ordered list of indexable sitemap entries from SQLite and canonical routes.
 */
export function buildSitemapEntries(db, siteUrl = "https://p-doom.be") {
  const origin = normalizeOrigin(siteUrl);

  const latestSnapshot = db.prepare("SELECT MAX(snapshot_date) AS val FROM daily_snapshots").get()?.val ?? null;
  const latestEvent = db
    .prepare("SELECT MAX(COALESCE(NULLIF(fetched_at, ''), occurred_at)) AS val FROM events WHERE status != 'rejected'")
    .get()?.val ?? null;
  const latestMilestone = db
    .prepare("SELECT MAX(occurred_on) AS val FROM milestones WHERE is_active = 1")
    .get()?.val ?? null;
  const latestVote = db.prepare("SELECT MAX(updated_at) AS val FROM public_votes").get()?.val ?? null;

  const entries = [
    {
      loc: `${origin}/`,
      lastmod: maxLastmod(latestSnapshot, latestEvent, STATIC_FALLBACK_DATE),
      changefreq: "daily",
      priority: "1.0"
    },
    {
      loc: `${origin}/cijfers`,
      lastmod: maxLastmod(latestSnapshot, latestEvent, STATIC_FALLBACK_DATE),
      changefreq: "daily",
      priority: "0.9"
    },
    {
      loc: `${origin}/stem`,
      lastmod: maxLastmod(latestVote, latestSnapshot, STATIC_FALLBACK_DATE),
      changefreq: "daily",
      priority: "0.9"
    },
    {
      loc: `${origin}/motorkap`,
      lastmod: maxLastmod(latestEvent, latestSnapshot, STATIC_FALLBACK_DATE),
      changefreq: "daily",
      priority: "0.8"
    },
    {
      loc: `${origin}/verloop`,
      lastmod: maxLastmod(latestSnapshot, latestMilestone, STATIC_FALLBACK_DATE),
      changefreq: "daily",
      priority: "0.8"
    },
    {
      loc: `${origin}/methode`,
      lastmod: maxLastmod(latestSnapshot, STATIC_FALLBACK_DATE),
      changefreq: "weekly",
      priority: "0.8"
    },
    {
      loc: `${origin}/faq`,
      lastmod: STATIC_FALLBACK_DATE,
      changefreq: "weekly",
      priority: "0.8"
    },
    {
      loc: `${origin}/api`,
      lastmod: STATIC_FALLBACK_DATE,
      changefreq: "weekly",
      priority: "0.8"
    },
    {
      loc: `${origin}/team`,
      lastmod: STATIC_FALLBACK_DATE,
      changefreq: "monthly",
      priority: "0.7"
    }
  ];

  for (const member of TEAM_MEMBERS) {
    entries.push({
      loc: `${origin}/team/${encodeURIComponent(member.slug)}`,
      lastmod: STATIC_FALLBACK_DATE,
      changefreq: "monthly",
      priority: "0.6"
    });
  }

  const events = db
    .prepare(`
      SELECT slug, COALESCE(NULLIF(fetched_at, ''), occurred_at) AS lastmod
      FROM events
      WHERE status != 'rejected'
      ORDER BY occurred_at DESC, id DESC
    `)
    .all();

  for (const ev of events) {
    const slug = String(ev.slug || "").trim();
    if (!slug) continue;
    entries.push({
      loc: `${origin}/gebeurtenis/${encodeURIComponent(slug)}`,
      lastmod: formatLastmod(ev.lastmod),
      changefreq: "weekly",
      priority: "0.7"
    });
  }

  return entries;
}

/**
 * Render valid UTF-8 sitemap.xml from the live database.
 */
export function renderSitemapXml(db, siteUrl = "https://p-doom.be") {
  const entries = buildSitemapEntries(db, siteUrl);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  ];

  for (const entry of entries) {
    lines.push("  <url>");
    lines.push(`    <loc>${escapeXml(entry.loc)}</loc>`);
    if (entry.lastmod) {
      lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
    }
    if (entry.changefreq) {
      lines.push(`    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`);
    }
    if (entry.priority) {
      lines.push(`    <priority>${escapeXml(entry.priority)}</priority>`);
    }
    lines.push("  </url>");
  }

  lines.push("</urlset>");
  return lines.join("\n") + "\n";
}

/**
 * Render standard robots.txt referencing the dynamic sitemap.xml.
 */
export function renderRobotsTxt(siteUrl = "https://p-doom.be") {
  const origin = normalizeOrigin(siteUrl);
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    ""
  ].join("\n");
}

/**
 * Resolve route-specific title, description, canonical URL, and robots directive for an SPA path.
 */
export function resolveSpaSeo(pathname, db, siteUrl = "https://p-doom.be") {
  const origin = normalizeOrigin(siteUrl);
  const clean = String(pathname || "/").replace(/\/+$/, "") || "/";

  if (clean === "/") {
    return { ...DEFAULT_SEO, canonical: `${origin}/` };
  }

  if (Object.prototype.hasOwnProperty.call(STATIC_ROUTE_SEO, clean)) {
    return {
      ...DEFAULT_SEO,
      ...STATIC_ROUTE_SEO[clean],
      canonical: `${origin}${clean}`
    };
  }

  if (clean === "/stem/algemeen") {
    return {
      ...DEFAULT_SEO,
      ...STATIC_ROUTE_SEO["/stem"],
      canonical: `${origin}/stem`
    };
  }

  if (clean === "/admin") {
    return {
      ...DEFAULT_SEO,
      title: "Redactie & Pipeline Beheer · p-doom.be",
      description: "Beheerconsole voor de nieuws-pipeline, mijlpalen en redactionele correcties van p-doom.be.",
      canonical: `${origin}/admin`,
      robots: "noindex, nofollow"
    };
  }

  const teamMatch = clean.match(/^\/team\/([^/]+)$/);
  if (teamMatch) {
    const slug = decodeURIComponent(teamMatch[1]).trim().toLowerCase();
    const member = TEAM_MEMBERS.find((m) => m.slug === slug);
    if (member) {
      return {
        ...DEFAULT_SEO,
        title: `${member.name} (${member.role}) · Team p-doom.be`,
        description: truncateMeta(
          `${member.name}, ${member.role} Full stack & AI automation developer bij SyntraPXL. Focus: ${member.focus}.`
        ),
        canonical: `${origin}/team/${encodeURIComponent(member.slug)}`,
        ogType: "profile"
      };
    }
    return {
      ...DEFAULT_SEO,
      status: 404,
      title: "Teamlid niet gevonden · p-doom.be",
      description: "Het opgevraagde teamprofiel werd niet gevonden op p-doom.be.",
      canonical: `${origin}/team`,
      robots: "noindex, follow"
    };
  }

  const liveMatch = clean.match(/^\/stem\/([^/]+)\/live$/);
  if (liveMatch) {
    const groupSlug = encodeURIComponent(decodeURIComponent(liveMatch[1]));
    return {
      ...DEFAULT_SEO,
      title: "Live Klasbord · p-doom.be",
      description: "Realtime stemstand en QR-klasbord van p-doom.be.",
      canonical: `${origin}/stem/${groupSlug}/live`,
      robots: "noindex, nofollow"
    };
  }

  const stemMatch = clean.match(/^\/stem\/([^/]+)$/);
  if (stemMatch) {
    const groupSlug = encodeURIComponent(decodeURIComponent(stemMatch[1]));
    return {
      ...DEFAULT_SEO,
      title: "Klasstemming · p-doom.be",
      description: "Breng je stem uit in deze klas- of groepspeiling op p-doom.be.",
      canonical: `${origin}/stem/${groupSlug}`,
      robots: "noindex, follow"
    };
  }

  const eventMatch = clean.match(/^\/gebeurtenis\/([^/]+)$/);
  if (eventMatch) {
    const slug = decodeURIComponent(eventMatch[1]).trim();
    const ev = db
      ? db.prepare("SELECT slug, title_nl, summary_nl, rationale_nl FROM events WHERE slug = ? LIMIT 1").get(slug)
      : null;
    if (ev) {
      const desc = ev.summary_nl && String(ev.summary_nl).trim()
        ? ev.summary_nl
        : (ev.rationale_nl || DEFAULT_SEO.description);
      return {
        ...DEFAULT_SEO,
        title: `${String(ev.title_nl || "").trim()} · p-doom.be`,
        description: truncateMeta(desc),
        canonical: `${origin}/gebeurtenis/${encodeURIComponent(ev.slug)}`,
        ogType: "article"
      };
    }
    return {
      ...DEFAULT_SEO,
      status: 404,
      title: "Gebeurtenis niet gevonden · p-doom.be",
      description: "De opgevraagde AI-gebeurtenis werd niet gevonden op p-doom.be.",
      canonical: `${origin}/`,
      robots: "noindex, follow"
    };
  }

  return {
    ...DEFAULT_SEO,
    status: 404,
    title: "Pagina niet gevonden · p-doom.be",
    canonical: `${origin}/`,
    robots: "noindex, follow"
  };
}

/**
 * Inject resolved SEO metadata into built SPA index.html.
 */
export function injectSpaSeo(html, meta) {
  const title = escapeHtmlAttr(meta.title || DEFAULT_SEO.title);
  const desc = escapeHtmlAttr(meta.description || DEFAULT_SEO.description);
  const canonical = escapeHtmlAttr(meta.canonical || "https://p-doom.be/");
  const ogType = escapeHtmlAttr(meta.ogType || "website");

  let out = String(html || "");
  out = out.replace(/<title>.*?<\/title>/is, `<title>${title}</title>`);
  out = out.replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i, `<meta name="description" content="${desc}" />`);
  out = out.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${canonical}" />`);
  out = out.replace(/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:type" content="${ogType}" />`);
  out = out.replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${canonical}" />`);
  out = out.replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${title}" />`);
  out = out.replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${desc}" />`);
  out = out.replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${title}" />`);
  out = out.replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${desc}" />`);

  const robots = String(meta.robots || "").trim();
  if (robots) {
    const robotsTag = `<meta name="robots" content="${escapeHtmlAttr(robots)}" />`;
    if (/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i.test(out)) {
      out = out.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, robotsTag);
    } else {
      out = out.replace(/(<meta\s+name="description"\s+content="[^"]*"\s*\/?>)/i, `$1\n  ${robotsTag}`);
    }
  }

  return out;
}

/**
 * Create Express router serving dynamic /sitemap.xml and /robots.txt.
 */
export function createSeoRouter({ db, config }) {
  const router = express.Router();
  const siteUrl = config?.siteUrl || "https://p-doom.be";

  function handleSitemap(req, res) {
    const xml = renderSitemapXml(db, siteUrl);
    const etag = `"${crypto.createHash("sha256").update(xml).digest("hex").slice(0, 24)}"`;
    const ifNoneMatch = String(req.headers["if-none-match"] || "").trim().replace(/^W\//, "");

    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "public, max-age=600");
    if (ifNoneMatch && ifNoneMatch === etag) {
      return res.status(304).end();
    }

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(xml);
  }

  function handleRobots(req, res) {
    const txt = renderRobotsTxt(siteUrl);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    if (req.method === "HEAD") {
      return res.status(200).end();
    }
    return res.status(200).send(txt);
  }

  router.get("/sitemap.xml", handleSitemap);
  router.head("/sitemap.xml", handleSitemap);
  router.get("/robots.txt", handleRobots);
  router.head("/robots.txt", handleRobots);

  return router;
}
