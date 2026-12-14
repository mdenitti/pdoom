import crypto from "node:crypto";
import {
  DRIVER_IDS,
  LLM_CLASSIFICATION_SCHEMA,
  SOURCE_LABELS,
  SOURCE_WEIGHTS,
  THEMES,
  THEME_IDS,
  normalizeSourceCategory,
  validateClassificationRun
} from "../../shared/schema.js";
import { syncEventFts } from "../db/database.js";
import { PRESET_ARTICLE_BATCHES } from "../db/seed-data.js";
import { computeEmbedding } from "../search/local-embedder.js";
import { fetchLiveArticles } from "./live-fetcher.js";

const WINDOW_72H_MS = 72 * 3600 * 1000;
const LLM_TIMEOUT_MS = 25000;
const PROMPT_VERSION = "v1.0";
const DUTCH_MONTHS = [
  "jan", "feb", "mrt", "apr", "mei", "jun",
  "jul", "aug", "sep", "okt", "nov", "dec"
];

const STOPWORDS = new Set([
  "de", "het", "een", "en", "van", "in", "op", "voor", "met", "aan", "dat",
  "die", "dit", "zijn", "wordt", "worden", "als", "naar", "bij", "uit", "over",
  "door", "om", "te", "tot", "ook", "nog", "wel", "niet", "geen", "maar",
  "want", "of", "dan", "er", "hun", "zij", "hij", "wij", "wat", "wie", "hoe",
  "waar", "meer", "minder", "nieuwe", "nieuw", "onder", "tegen", "tussen",
  "binnen", "buiten", "vanuit", "rond", "alle", "elk", "elke", "zonder",
  "tijdens", "sinds", "reeds", "vaak", "zeer", "sterk", "grote", "kleine",
  "eigen", "eerste", "tweede", "kunnen", "kan", "moet", "moeten", "zal", "zullen",
  "heeft", "hebben", "werd", "waren", "was", "ben", "bent", "haar",
  "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
  "been", "have", "has", "had", "not", "but", "into", "about", "more", "will",
  "can", "its", "their", "they", "who", "which", "what", "when", "where",
  "new", "via", "per", "is", "it", "to", "at", "by", "as", "or", "an", "be",
  "do", "no", "so", "on", "he", "we", "me", "my", "up", "if", "of", "than",
  "also", "such", "may", "might", "could", "would", "should", "after", "before"
]);

const THEME_KEYWORDS = {
  misalignment: [
    { kw: "sandbagging", w: 3 }, { kw: "scheming", w: 3 }, { kw: "deceptive alignment", w: 3 },
    { kw: "reward hacking", w: 3 }, { kw: "eval-sabotage", w: 3 }, { kw: "eval sabotage", w: 3 },
    { kw: "misalignment", w: 3 }, { kw: "aisi-benchmark", w: 2 }, { kw: "veiligheidsinspectie", w: 2 },
    { kw: "doelbewust zwakker", w: 2 }, { kw: "lieg", w: 1 }, { kw: "misleid", w: 1 },
    { kw: "alignment", w: 1 }
  ],
  takeover: [
    { kw: "p(zoo)", w: 3 }, { kw: "p-zoo", w: 3 }, { kw: "gouden kooi", w: 3 },
    { kw: "machtsovername", w: 3 }, { kw: "disempowerment", w: 3 }, { kw: "vie mccoy", w: 3 },
    { kw: "companion", w: 2 }, { kw: "companions", w: 2 }, { kw: "afhankelijkheid", w: 2 },
    { kw: "beslissingsmacht", w: 2 }, { kw: "gemeente", w: 2 }, { kw: "dienstverlening", w: 2 },
    { kw: "machtsoverdracht", w: 2 }, { kw: "overheid", w: 1 }, { kw: "burger", w: 1 }
  ],
  capabilities: [
    { kw: "gigawatt", w: 3 }, { kw: "datacentrum", w: 3 }, { kw: "datacenter", w: 3 },
    { kw: "trainingscapaciteit", w: 3 }, { kw: "rekenkracht", w: 2 }, { kw: "compute", w: 2 },
    { kw: "megacluster", w: 2 }, { kw: "frontiermodel", w: 2 }, { kw: "frontier", w: 1 },
    { kw: "reasoning", w: 1 }, { kw: "benchmark", w: 1 }, { kw: "gpu", w: 1 }, { kw: "flop", w: 1 }
  ],
  policies: [
    { kw: "eu ai act", w: 3 }, { kw: "ai office", w: 3 }, { kw: "audit-richtlijn", w: 3 },
    { kw: "auditrichtlijn", w: 3 }, { kw: "verplichte audit", w: 3 }, { kw: "audits", w: 2 },
    { kw: "audit", w: 2 }, { kw: "systeemrisico", w: 2 }, { kw: "wetgeving", w: 2 },
    { kw: "governance", w: 2 }, { kw: "handhaving", w: 2 }, { kw: "verdrag", w: 2 },
    { kw: "nist", w: 2 }, { kw: "beleid", w: 1 }, { kw: "toezicht", w: 1 }, { kw: "richtlijn", w: 2 }
  ],
  rsi: [
    { kw: "recursieve zelfverbetering", w: 3 }, { kw: "rsi", w: 3 }, { kw: "kernel-optimalisatie", w: 3 },
    { kw: "self-improvement", w: 3 }, { kw: "onderzoeksassistent", w: 2 }, { kw: "onderzoekslus", w: 2 },
    { kw: "eigen architectuur", w: 2 }, { kw: "software-iteratie", w: 2 }, { kw: "autonome r&d", w: 2 }
  ],
  lab_race: [
    { kw: "red-teaming", w: 3 }, { kw: "red teaming", w: 3 }, { kw: "open-weight", w: 3 },
    { kw: "veiligheidsteam", w: 2 }, { kw: "opstappen", w: 2 }, { kw: "versnelde release", w: 2 },
    { kw: "race-druk", w: 2 }, { kw: "competitie", w: 2 }, { kw: "concurrentie", w: 1 },
    { kw: "haast", w: 1 }, { kw: "race", w: 1 }
  ],
  cybersecurity: [
    { kw: "zero-day", w: 3 }, { kw: "gewichtendiefstal", w: 3 }, { kw: "model weights", w: 3 },
    { kw: "exploit-agent", w: 3 }, { kw: "exploit", w: 2 }, { kw: "kwetsbaarheid", w: 2 },
    { kw: "netwerkdaemon", w: 2 }, { kw: "cybersecurity", w: 2 }, { kw: "cyber", w: 2 },
    { kw: "patch", w: 1 }, { kw: "hack", w: 1 }, { kw: "infrastructuur", w: 1 }
  ],
  instrumental: [
    { kw: "resource-retentie", w: 3 }, { kw: "power-seeking", w: 3 }, { kw: "stopknop", w: 3 },
    { kw: "instrumenteel", w: 3 }, { kw: "doel heiligt", w: 3 }, { kw: "zelfbehoud", w: 2 },
    { kw: "shutdown", w: 2 }, { kw: "budget", w: 1 }, { kw: "toegang", w: 1 }
  ],
  cbrn: [
    { kw: "cbrn", w: 3 }, { kw: "bio-veiligheid", w: 3 }, { kw: "bioveiligheid", w: 3 },
    { kw: "biologisch", w: 2 }, { kw: "synthese", w: 2 }, { kw: "uplift", w: 2 },
    { kw: "pathogeen", w: 2 }, { kw: "wapen", w: 2 }, { kw: "nucleair", w: 2 },
    { kw: "chemisch", w: 2 }
  ]
};

// ---------- URL Canonicalization & Deduplication ----------

/**
 * Normalize a URL by lowercasing host, stripping tracking params, hash, and trailing slash.
 */
export function canonicalizeUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    try {
      parsed = new URL(`https://${trimmed}`);
    } catch {
      return trimmed.toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
    }
  }

  parsed.hash = "";
  const keysToDelete = [];
  parsed.searchParams.forEach((_val, key) => {
    const lower = key.toLowerCase();
    if (
      lower.startsWith("utm_") ||
      lower === "ref" ||
      lower === "fbclid" ||
      lower === "gclid"
    ) {
      keysToDelete.push(key);
    }
  });
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }
  parsed.searchParams.sort();

  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  const searchStr = parsed.searchParams.toString();
  const query = searchStr ? `?${searchStr}` : "";
  return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${cleanPath}${query}`;
}

function sha256(val) {
  return crypto.createHash("sha256").update(String(val)).digest("hex");
}

/**
 * Remove exact canonical URL duplicates from incoming articles.
 */
export function deduplicateArticles(articles) {
  const list = Array.isArray(articles) ? articles : [];
  const seen = new Set();
  const unique = [];
  let removedCount = 0;

  for (const art of list) {
    if (!art) continue;
    const canon = canonicalizeUrl(art.url || art.link || art.canonical_url || "");
    if (canon) {
      if (seen.has(canon)) {
        removedCount += 1;
        continue;
      }
      seen.add(canon);
    }
    const copy = { ...art };
    if (canon) copy.canonical_url = canon;
    unique.push(copy);
  }

  return { unique, removedCount };
}

// ---------- Similarity & Theme Detection ----------

function buildTfVector(text) {
  const clean = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  if (!clean) return {};
  const rawTokens = clean.split(/\s+/);
  const tokens = [];
  for (const tok of rawTokens) {
    if (tok.length >= 2 && !STOPWORDS.has(tok)) {
      tokens.push(tok);
    }
  }

  const tf = {};
  for (let i = 0; i < tokens.length; i++) {
    const uni = tokens[i];
    tf[uni] = (tf[uni] || 0) + 1;
    if (i + 1 < tokens.length) {
      const bi = `${uni}_${tokens[i + 1]}`;
      tf[bi] = (tf[bi] || 0) + 1;
    }
  }
  return tf;
}

/**
 * Compute cosine similarity using dense embeddings if provided, else TF-weighted lexical + bigram cosine.
 */
export function computeSimilarity(textA, textB, vecA, vecB) {
  if (
    Array.isArray(vecA) &&
    Array.isArray(vecB) &&
    vecA.length > 0 &&
    vecA.length === vecB.length
  ) {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
      const a = Number(vecA[i]) || 0;
      const b = Number(vecB[i]) || 0;
      dot += a * b;
      normA += a * a;
      normB += b * b;
    }
    if (normA === 0 || normB === 0) return 0;
    return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
  }

  const tfA = buildTfVector(textA);
  const tfB = buildTfVector(textB);
  const keysA = Object.keys(tfA);
  const keysB = Object.keys(tfB);
  if (keysA.length === 0 || keysB.length === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const k of keysA) {
    const vA = tfA[k];
    normA += vA * vA;
    if (tfB[k]) dot += vA * tfB[k];
  }
  for (const k of keysB) {
    const vB = tfB[k];
    normB += vB * vB;
  }
  if (normA === 0 || normB === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB))));
}

/**
 * Score headline and summary keywords to select one primary theme from the 9 THEME_IDS.
 */
export function detectPrimaryTheme(article) {
  if (article && typeof article.theme === "string" && THEME_IDS.includes(article.theme)) {
    return article.theme;
  }
  const text = (
    `${article && article.title ? article.title : ""} ` +
    `${article && article.summary ? article.summary : ""} ` +
    `${article && article.text ? article.text : ""}`
  ).toLowerCase();

  let bestTheme = "capabilities";
  let bestScore = 0;

  for (const themeId of THEME_IDS) {
    const rules = THEME_KEYWORDS[themeId] || [];
    let score = 0;
    for (const rule of rules) {
      if (text.includes(rule.kw)) {
        score += rule.w;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTheme = themeId;
    }
  }

  return bestTheme;
}

// ---------- 72h Event Clustering ----------

function articleText(article) {
  return `${(article && article.title) || ""} ${(article && article.summary) || ""}`;
}

function eventText(ev) {
  const parts = [(ev && ev.title) || (ev && ev.title_nl) || "", (ev && ev.rationale) || (ev && ev.rationale_nl) || ""];
  const arts = Array.isArray(ev && ev.articles) ? ev.articles : [];
  for (const a of arts) {
    parts.push(articleText(a));
  }
  return parts.join(" ");
}

function parseTimestampMs(raw) {
  const ms = new Date(raw || Date.now()).getTime();
  return Number.isNaN(ms) ? Date.now() : ms;
}

/**
 * Group articles into 72h same-theme clusters, matching existing events first.
 */
export function clusterArticles72h(articles, existingEvents = [], options = {}) {
  const list = Array.isArray(articles) ? articles : [];
  const existing = Array.isArray(existingEvents) ? existingEvents : [];
  const clusters = [];
  const matchedByEventId = {};
  const openClusters = [];

  for (const art of list) {
    if (!art) continue;
    const theme = detectPrimaryTheme(art);
    const artMs = parseTimestampMs(art.published_at || art.date);
    const artTxt = articleText(art);
    const artVec = Array.isArray(art.embedding) ? art.embedding : null;

    let bestExisting = null;
    let bestExistingSim = -1;

    for (const ev of existing) {
      if (!ev || ev.theme !== theme) continue;
      const evMs = parseTimestampMs(ev.published_at || ev.occurred_at);
      if (Math.abs(artMs - evMs) > WINDOW_72H_MS) continue;

      const evVec = Array.isArray(ev.embedding) ? ev.embedding : null;
      const useDense = Boolean(artVec && evVec && artVec.length === evVec.length);
      const threshold = typeof options.similarityThreshold === "number"
        ? options.similarityThreshold
        : (useDense ? 0.82 : 0.25);

      const sim = computeSimilarity(artTxt, eventText(ev), useDense ? artVec : null, useDense ? evVec : null);
      if (sim >= threshold && sim > bestExistingSim) {
        bestExistingSim = sim;
        bestExisting = ev;
      }
    }

    if (bestExisting) {
      let bucket = matchedByEventId[bestExisting.id];
      if (!bucket) {
        bucket = {
          clusterId: `cluster_match_${bestExisting.id}`,
          theme,
          matchedEventId: bestExisting.id,
          published_at: new Date(Math.max(artMs, parseTimestampMs(bestExisting.published_at || bestExisting.occurred_at))).toISOString(),
          articles: []
        };
        matchedByEventId[bestExisting.id] = bucket;
        clusters.push(bucket);
      } else if (artMs > parseTimestampMs(bucket.published_at)) {
        bucket.published_at = new Date(artMs).toISOString();
      }
      bucket.articles.push(art);
      continue;
    }

    let bestCluster = null;
    let bestClusterSim = -1;

    for (const cl of openClusters) {
      if (cl.theme !== theme) continue;

      let withinWindow = cl.articles.length > 0;
      let maxSim = 0;
      for (const member of cl.articles) {
        const memberMs = parseTimestampMs(member.published_at || member.date);
        if (Math.abs(artMs - memberMs) > WINDOW_72H_MS) {
          withinWindow = false;
          break;
        }
        const memberVec = Array.isArray(member.embedding) ? member.embedding : null;
        const useDense = Boolean(artVec && memberVec && artVec.length === memberVec.length);
        const threshold = typeof options.similarityThreshold === "number"
          ? options.similarityThreshold
          : (useDense ? 0.82 : 0.25);

        const sim = computeSimilarity(artTxt, articleText(member), useDense ? artVec : null, useDense ? memberVec : null);
        if (sim >= threshold && sim > maxSim) {
          maxSim = sim;
        }
      }

      if (withinWindow && maxSim > bestClusterSim) {
        bestClusterSim = maxSim;
        bestCluster = cl;
      }
    }

    if (bestCluster) {
      bestCluster.articles.push(art);
      if (artMs > parseTimestampMs(bestCluster.published_at)) {
        bestCluster.published_at = new Date(artMs).toISOString();
      }
    } else {
      const fresh = {
        clusterId: `cluster_${clusters.length + 1}`,
        theme,
        matchedEventId: null,
        published_at: new Date(artMs).toISOString(),
        articles: [art]
      };
      openClusters.push(fresh);
      clusters.push(fresh);
    }
  }

  return clusters;
}

// ---------- 3-Run Deterministic Aggregation ----------

function formatDutchDateLabel(isoDate) {
  const d = new Date(isoDate || Date.now());
  const day = String(d.getUTCDate()).padStart(2, "0");
  const month = DUTCH_MONTHS[d.getUTCMonth()] || "jan";
  const year = d.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function buildEventId(isoDate, title) {
  const d = new Date(isoDate || Date.now());
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const slug = String(title || "gebeurtenis")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32)
    .replace(/_+$/g, "") || "gebeurtenis";
  return `evt_${yyyy}_${mm}_${dd}_${slug}`;
}

/**
 * Compute median, inter-run agreement, highest-tier source, and full event record from 3 runs.
 */
export function aggregateThreeRuns(runs, articles = [], options = {}) {
  if (!Array.isArray(runs) || runs.length !== 3) {
    throw new Error("aggregateThreeRuns vereist exact 3 classificatie-runs.");
  }
  for (let i = 0; i < runs.length; i++) {
    const check = validateClassificationRun(runs[i]);
    if (!check.valid) {
      throw new Error(`Ongeldige run #${i + 1}: ${check.errors.join("; ")}`);
    }
  }

  const arts = Array.isArray(articles) ? articles : [];
  const medianScores = {};
  const activeAgreements = [];

  for (const d of DRIVER_IDS) {
    const vals = [runs[0].scores[d], runs[1].scores[d], runs[2].scores[d]];
    const sorted = vals.slice().sort((a, b) => a - b);
    medianScores[d] = sorted[1];

    const isActive = vals[0] !== 0 || vals[1] !== 0 || vals[2] !== 0;
    if (isActive) {
      if (vals[0] === vals[1] && vals[1] === vals[2]) {
        activeAgreements.push(1.00);
      } else if (vals[0] === vals[1] || vals[1] === vals[2] || vals[0] === vals[2]) {
        activeAgreements.push(0.67);
      } else {
        activeAgreements.push(0.33);
      }
    }
  }

  const avgAgreement = activeAgreements.length === 0
    ? 1.00
    : activeAgreements.reduce((a, b) => a + b, 0) / activeAgreements.length;

  let confidence;
  if (avgAgreement >= 0.84) {
    confidence = { score: 1.00, agreement: "3/3", label: "1.00 (3/3)" };
  } else if (avgAgreement >= 0.50) {
    confidence = { score: 0.67, agreement: "2/3", label: "0.67 (2/3)" };
  } else {
    confidence = { score: 0.33, agreement: "1/3", label: "0.33 (1/3)" };
  }

  let bestCategory = "newsletter_blog";
  let bestWeight = -1;
  for (const art of arts) {
    const cat = normalizeSourceCategory(
      art?.source_category || art?.category || art?.sourceCategory
    );
    const w = SOURCE_WEIGHTS[cat];
    if (w > bestWeight) {
      bestWeight = w;
      bestCategory = cat;
    }
  }
  if (bestWeight < 0) {
    bestWeight = SOURCE_WEIGHTS[bestCategory];
  }

  const categoryLabel = SOURCE_LABELS[bestCategory];
  const articleCount = arts.length;
  const sourceLabel = `${categoryLabel} (w=${bestWeight.toFixed(2)}) · ${articleCount} ${articleCount === 1 ? "artikel" : "artikelen"}`;

  let bestRun = runs[0];
  let minL1 = Infinity;
  for (const r of runs) {
    let l1 = 0;
    for (const d of DRIVER_IDS) {
      l1 += Math.abs(r.scores[d] - medianScores[d]);
    }
    if (l1 < minL1) {
      minL1 = l1;
      bestRun = r;
    }
  }

  const themeCounts = {};
  let chosenTheme = bestRun.theme;
  let maxThemeCount = 0;
  for (const r of runs) {
    const t = r.theme;
    themeCounts[t] = (themeCounts[t] || 0) + 1;
    if (themeCounts[t] > maxThemeCount) {
      maxThemeCount = themeCounts[t];
      chosenTheme = t;
    }
  }

  let publishedAt = options.published_at;
  if (!publishedAt && arts.length > 0) {
    let latestMs = 0;
    for (const a of arts) {
      const ms = parseTimestampMs(a.published_at || a.date);
      if (ms > latestMs) latestMs = ms;
    }
    publishedAt = new Date(latestMs).toISOString();
  }
  if (!publishedAt) {
    publishedAt = new Date().toISOString();
  }

  const title = bestRun.event_title.trim();
  const eventId = options.id || options.matchedEventId || buildEventId(publishedAt, title);

  const out = {
    id: eventId,
    theme: chosenTheme,
    published_at: publishedAt,
    date_label: formatDutchDateLabel(publishedAt),
    title,
    summary_nl: buildSummaryNl(bestRun, arts),
    source: {
      category: bestCategory,
      category_label: categoryLabel,
      weight: bestWeight,
      article_count: articleCount,
      label: sourceLabel
    },
    confidence,
    scores: medianScores,
    rationale: bestRun.rationale.trim(),
    articles: arts.slice(),
    runs: runs.slice()
  };

  if (options.updatedFromSeed === true) {
    out.updatedFromSeed = true;
  }

  return out;
}

function buildSummaryNl(bestRun, arts) {
  const firstSummary = arts.find((a) => a && typeof a.summary === "string" && a.summary.trim())?.summary?.trim();
  if (firstSummary) {
    return firstSummary.length > 320 ? `${firstSummary.slice(0, 317)}...` : firstSummary;
  }
  return bestRun.rationale.trim();
}

// ---------- Offline 3-Run Simulator ----------

function clampScore(val) {
  return Math.max(-2, Math.min(2, Math.round(val)));
}

function simpleHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * Generate 3 deterministic, schema-valid Dutch classification runs for offline testing/fallback.
 */
export function simulateThreeLlmRuns(cluster) {
  const cl = cluster || {};
  const arts = Array.isArray(cl.articles) ? cl.articles : [];
  const theme = cl.theme && THEME_IDS.includes(cl.theme)
    ? cl.theme
    : detectPrimaryTheme(arts[0] || {});

  let repArticle = arts[0] || { title: "Nieuwe AI-gebeurtenis", summary: "" };
  let repWeight = -1;
  for (const art of arts) {
    const cat = normalizeSourceCategory(art.source_category || art.category || art.sourceCategory);
    const w = SOURCE_WEIGHTS[cat];
    if (w > repWeight) {
      repWeight = w;
      repArticle = art;
    }
  }

  const baseTitle = String(repArticle.title || "Geclusterde AI-gebeurtenis").trim().slice(0, 120);
  const combinedText = arts.map(articleText).join(" ").toLowerCase();
  const baseScores = { gov: 0, zoo: 0, mier: 0, doom: 0 };

  if (theme === "policies") { baseScores.gov = 1; baseScores.doom = -1; }
  else if (theme === "takeover") { baseScores.zoo = 2; baseScores.mier = 1; }
  else if (theme === "misalignment") { baseScores.doom = 2; baseScores.mier = 1; }
  else if (theme === "capabilities") { baseScores.mier = 2; baseScores.zoo = 1; baseScores.doom = 1; }
  else if (theme === "rsi") { baseScores.mier = 2; baseScores.doom = 1; }
  else if (theme === "lab_race") { baseScores.gov = -1; baseScores.mier = 1; baseScores.doom = 1; }
  else if (theme === "cybersecurity") { baseScores.doom = 1; baseScores.gov = 1; }
  else if (theme === "instrumental") { baseScores.mier = 1; baseScores.doom = 1; }
  else if (theme === "cbrn") { baseScores.doom = 1; }

  if (/verplicht|audit|wetgeving|richtlijn|handhaving|screening|toezicht/.test(combinedText)) {
    baseScores.gov = clampScore(Math.max(baseScores.gov, 1) + (/verplicht|bindend|eu ai act/.test(combinedText) ? 1 : 0));
    if (/verlaagt|dempt|strenger/.test(combinedText)) {
      baseScores.doom = clampScore(Math.min(baseScores.doom, -1));
    }
  }
  if (/geschrap|afschaff|opstappen|zonder red-team|zonder evaluatie/.test(combinedText)) {
    baseScores.gov = -1;
    baseScores.doom = clampScore(Math.max(baseScores.doom, 1));
  }
  if (/p\(zoo\)|p-zoo|gouden kooi|companion|gemeente|afhankelijkheid|beslissings/.test(combinedText)) {
    baseScores.zoo = clampScore(Math.max(baseScores.zoo, 1) + (/p\(zoo\)|gouden kooi|gemeente|overname/.test(combinedText) ? 1 : 0));
  }
  if (/sandbagging|scheming|zero-day|exploit|cbrn|pathogeen|kwetsbaarheid/.test(combinedText)) {
    baseScores.doom = clampScore(Math.max(baseScores.doom, 1) + (/sandbagging|zero-day|scheming/.test(combinedText) ? 1 : 0));
  }
  if (/benchmark|aisi/.test(combinedText) && theme === "misalignment") {
    baseScores.gov = Math.max(baseScores.gov, 1);
  }

  const h = simpleHash(`${baseTitle}|${theme}|${arts.length}`);
  const scoreRun1 = { ...baseScores };
  const scoreRun2 = { ...baseScores };
  const scoreRun3 = { ...baseScores };

  if (h % 2 === 1) {
    const nudgeDriver = theme === "takeover" ? "mier" : (theme === "policies" ? "zoo" : "doom");
    const cur = scoreRun3[nudgeDriver];
    scoreRun3[nudgeDriver] = cur >= 2 ? 1 : (cur <= -2 ? -1 : cur + 1);
  }

  const themeName = (THEMES.find((t) => t.id === theme) || { name: theme }).name;
  const countText = `${arts.length} ${arts.length === 1 ? "bron" : "bronnen"}`;

  const runs = [
    {
      event_title: baseTitle,
      theme,
      scores: scoreRun1,
      rationale: `Run 1 (${themeName}, ${countText}): driver-profiel gov=${scoreRun1.gov}, zoo=${scoreRun1.zoo}, mier=${scoreRun1.mier}, doom=${scoreRun1.doom}.`
    },
    {
      event_title: baseTitle,
      theme,
      scores: scoreRun2,
      rationale: `Run 2 bevestigt de classificatie binnen ${themeName} op basis van ${countText}.`
    },
    {
      event_title: baseTitle,
      theme,
      scores: scoreRun3,
      rationale: `Run 3 onafhankelijke herbeoordeling binnen ${themeName} (gov=${scoreRun3.gov}, zoo=${scoreRun3.zoo}, mier=${scoreRun3.mier}, doom=${scoreRun3.doom}).`
    }
  ];

  for (const r of runs) {
    const check = validateClassificationRun(r);
    if (!check.valid) {
      throw new Error(`Interne simulatiefout: ${check.errors.join("; ")}`);
    }
  }

  return runs;
}

// ---------- Live LLM 3-Run Caller (Gemini, OpenAI & Anthropic) ----------

function buildGeminiSchema(schemaNode) {
  if (!schemaNode || typeof schemaNode !== "object") return schemaNode;
  if (Array.isArray(schemaNode)) return schemaNode.map(buildGeminiSchema);
  const out = {};
  for (const k of Object.keys(schemaNode)) {
    if (k === "additionalProperties") continue;
    out[k] = buildGeminiSchema(schemaNode[k]);
  }
  return out;
}

function buildClusterPrompt(cluster) {
  const arts = Array.isArray(cluster && cluster.articles) ? cluster.articles : [];
  const lines = [
    "Classificeer dit geclusterde AI-nieuwsbericht voor p-doom.be in het Nederlands.",
    `Kies exact 1 hoofdthema uit: ${THEME_IDS.join(", ")}.`,
    "Geef gehele scores van -2 tot +2 voor de 4 drivers:",
    "- gov: governance-rem (+2 sterke audits/regels, -2 afbraak toezicht)",
    "- zoo: kooi-druk / afhankelijkheid (+2 sterke verschuiving naar passieve overgave)",
    "- mier: mierenhoop / onverschillige autonome ecosystemen (+2 sterke autonome schaal)",
    "- doom: catastrofale crash-druk (+2 ernstig risico, -2 risicoverlaging)",
    "",
    "Artikelen in cluster:"
  ];

  arts.forEach((a, i) => {
    lines.push(
      `${i + 1}. [${a?.source_category || a?.category || "newsletter_blog"}] ` +
      `${a?.title || ""} (${a?.publisher || "onbekend"}, ${a?.published_at || ""}): ${a?.summary || ""}`
    );
  });

  return lines.join("\n");
}

function parseJsonFromLlmText(rawText) {
  const trimmed = String(rawText || "").trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new SyntaxError("Geen geldig JSON-object in LLM-antwoord");
  }
}

function estimateTokenCostUsd(provider, inputTokens, outputTokens) {
  const inTok = Number(inputTokens) || 0;
  const outTok = Number(outputTokens) || 0;
  if (provider === "openrouter") {
    return (inTok * 0.15 + outTok * 0.60) / 1_000_000;
  }
  if (provider === "gemini") {
    return (inTok * 0.15 + outTok * 0.60) / 1_000_000;
  }
  if (provider === "openai") {
    return (inTok * 0.15 + outTok * 0.60) / 1_000_000;
  }
  if (provider === "anthropic") {
    return (inTok * 0.80 + outTok * 4.00) / 1_000_000;
  }
  return 0;
}

async function fetchWithTimeout(url, init, fetchImpl) {
  const fetchFn = fetchImpl || globalThis.fetch;
  if (typeof fetchFn !== "function") {
    throw new Error("fetch() is niet beschikbaar in deze runtime.");
  }
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), LLM_TIMEOUT_MS) : null;
  try {
    return await fetchFn(url, {
      ...init,
      signal: controller ? controller.signal : undefined
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Execute 3 independent classification runs against Gemini, OpenAI, or Anthropic Messages API.
 */
export async function runLiveLlmThreeRuns(cluster, options = {}) {
  const provider = typeof options.provider === "string" ? options.provider.trim().toLowerCase() : "";
  const model = typeof options.model === "string" ? options.model.trim() : "";
  const apiKey = typeof options.apiKey === "string" ? options.apiKey.trim() : "";

  if (!apiKey) {
    throw new Error(`API key ontbreekt voor provider ${provider || "onbekend"}.`);
  }

  const promptText = buildClusterPrompt(cluster);

  async function callOnce(runIdx) {
    let parsed = null;
    let costUsd = 0;

    if (provider === "gemini") {
      const geminiModel = model || "gemini-2.5-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents: [
          {
            role: "user",
            parts: [{ text: `Onafhankelijke beoordelingsrun #${runIdx}.\n\n${promptText}` }]
          }
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: buildGeminiSchema(LLM_CLASSIFICATION_SCHEMA.schema)
        }
      };

      const res = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }, options.fetchImpl);

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Gemini API fout (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      costUsd = estimateTokenCostUsd(
        "gemini",
        data?.usageMetadata?.promptTokenCount,
        data?.usageMetadata?.candidatesTokenCount
      );
      parsed = parseJsonFromLlmText(rawText);
    } else if (provider === "openrouter") {
      const openrouterModel = model || "nvidia/nemotron-3.5-lightning:free";
      const isFreeModel = openrouterModel === "openrouter/free" || openrouterModel.endsWith(":free");
      const schemaGuide = `Antwoord uitsluitend met een geldig JSON-object (geen extra tekst of markdown) met exact deze velden: {"event_title":"string (max 120 tekens NL)","theme":"een van: ${THEME_IDS.join(", ")}","scores":{"gov":0,"zoo":0,"mier":0,"doom":0},"rationale":"beknopte NL toelichting"}. Gebruik gehele getallen van -2 tot 2 voor scores.`;
      const body = {
        temperature: 0.2,
        max_tokens: 500,
        messages: [
          {
            role: "system",
            content: `Je bent een analytisch classificatiemodel voor p-doom.be. ${schemaGuide}`
          },
          {
            role: "user",
            content: `Onafhankelijke beoordelingsrun #${runIdx}.\n\n${promptText}`
          }
        ]
      };
      if (isFreeModel) {
        body.models = [...new Set([
          openrouterModel,
          "nvidia/nemotron-3.5-super-vl:free",
          "openrouter/free"
        ])].slice(0, 3);
        body.reasoning = { enabled: false };
      } else {
        body.model = openrouterModel;
        body.response_format = { type: "json_object" };
      }

      const res = await fetchWithTimeout("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": "https://p-doom.be",
          "X-Title": "p-doom.be (SyntraPXL)"
        },
        body: JSON.stringify(body)
      }, options.fetchImpl);

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`OpenRouter API fout (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      const rawCost = Number(data?.usage?.cost);
      costUsd = Number.isFinite(rawCost) && rawCost >= 0
        ? rawCost
        : (isFreeModel ? 0 : estimateTokenCostUsd(
          "openrouter",
          data?.usage?.prompt_tokens,
          data?.usage?.completion_tokens
        ));
      const rawText = data?.choices?.[0]?.message?.content || "";
      parsed = parseJsonFromLlmText(rawText);
    } else if (provider === "anthropic") {
      const anthropicModel = model || "claude-3-5-haiku-latest";
      const body = {
        model: anthropicModel,
        max_tokens: 700,
        temperature: 0.2,
        system: "Je bent een analytisch classificatiemodel voor p-doom.be. Gebruik altijd de tool classify_event met strikte Nederlandse output.",
        tools: [
          {
            name: "classify_event",
            description: "Sla de gestructureerde Nederlandse classificatie van het AI-nieuwscluster op.",
            input_schema: LLM_CLASSIFICATION_SCHEMA.schema
          }
        ],
        tool_choice: { type: "tool", name: "classify_event" },
        messages: [
          {
            role: "user",
            content: `Onafhankelijke beoordelingsrun #${runIdx}.\n\n${promptText}`
          }
        ]
      };

      const res = await fetchWithTimeout("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify(body)
      }, options.fetchImpl);

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Anthropic API fout (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      costUsd = estimateTokenCostUsd(
        "anthropic",
        data?.usage?.input_tokens,
        data?.usage?.output_tokens
      );
      const toolBlock = Array.isArray(data?.content)
        ? data.content.find((b) => b && b.type === "tool_use" && b.input)
        : null;
      if (toolBlock) {
        parsed = toolBlock.input;
      } else {
        const textBlock = Array.isArray(data?.content)
          ? data.content.find((b) => b && b.type === "text" && b.text)
          : null;
        parsed = JSON.parse(textBlock ? textBlock.text : "");
      }
    } else {
      const openaiModel = model || "gpt-4o-mini";
      const body = {
        model: openaiModel,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: "Je bent een analytisch classificatiemodel voor p-doom.be. Antwoord strikt volgens het JSON-schema in het Nederlands."
          },
          {
            role: "user",
            content: `Onafhankelijke beoordelingsrun #${runIdx}.\n\n${promptText}`
          }
        ],
        response_format: {
          type: "json_schema",
          json_schema: LLM_CLASSIFICATION_SCHEMA
        }
      };

      const res = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(body)
      }, options.fetchImpl);

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`OpenAI API fout (${res.status}): ${errText.slice(0, 200)}`);
      }
      const data = await res.json();
      costUsd = estimateTokenCostUsd(
        "openai",
        data?.usage?.prompt_tokens,
        data?.usage?.completion_tokens
      );
      const rawText = data?.choices?.[0]?.message?.content || "";
      parsed = JSON.parse(rawText);
    }

    const validation = validateClassificationRun(parsed);
    if (!validation.valid) {
      throw new Error(`Live LLM run #${runIdx} faalde schemavalidatie: ${validation.errors.join("; ")}`);
    }

    return { run: parsed, costUsd };
  }

  const results = await Promise.all([callOnce(1), callOnce(2), callOnce(3)]);
  const runs = results.map((r) => r.run);
  const totalCostUsd = results.reduce((sum, r) => sum + (Number(r.costUsd) || 0), 0);
  runs._costUsd = totalCostUsd;
  return runs;
}

// ---------- Provider Resolution & End-to-End Pipeline ----------

export function resolveLlmExecution(p = {}) {
  const requestedRaw = typeof p.provider === "string"
    ? p.provider.trim().toLowerCase()
    : (typeof p.mode === "string" ? p.mode.trim().toLowerCase() : "auto");

  const openrouterKey = typeof p.openrouterApiKey === "string" ? p.openrouterApiKey.trim() : "";
  const geminiKey = typeof p.geminiApiKey === "string" ? p.geminiApiKey.trim() : "";
  const openaiKey = typeof p.openaiApiKey === "string" ? p.openaiApiKey.trim() : "";
  const anthropicKey = typeof p.anthropicApiKey === "string" ? p.anthropicApiKey.trim() : "";
  const genericKey = typeof p.apiKey === "string" ? p.apiKey.trim() : "";

  const openrouterModel = (typeof p.openrouterModel === "string" && p.openrouterModel.trim()) ||
    (requestedRaw === "openrouter" && p.model ? String(p.model).trim() : "") ||
    "openrouter/free";

  const geminiModel = (typeof p.geminiModel === "string" && p.geminiModel.trim()) ||
    (requestedRaw === "gemini" && p.model ? String(p.model).trim() : "") ||
    "gemini-2.5-flash";
  const openaiModel = (typeof p.openaiModel === "string" && p.openaiModel.trim()) ||
    (requestedRaw === "openai" && p.model ? String(p.model).trim() : "") ||
    "gpt-4o-mini";
  const anthropicModel = (typeof p.anthropicModel === "string" && p.anthropicModel.trim()) ||
    (requestedRaw === "anthropic" && p.model ? String(p.model).trim() : "") ||
    "claude-3-5-haiku-latest";

  if (requestedRaw === "simulator" || requestedRaw === "simulate") {
    return {
      provider: "simulator",
      model: "local-deterministic-v1",
      apiKey: "",
      fallbackReason: null
    };
  }

  if (requestedRaw === "openrouter") {
    const key = openrouterKey || genericKey;
    if (key) return { provider: "openrouter", model: openrouterModel, apiKey: key, fallbackReason: null };
    return {
      provider: "simulator",
      model: "local-deterministic-v1",
      apiKey: "",
      fallbackReason: "OPENROUTER_API_KEY ontbreekt; simulator-fallback actief"
    };
  }

  if (requestedRaw === "gemini") {
    const key = geminiKey || genericKey;
    if (key) return { provider: "gemini", model: geminiModel, apiKey: key, fallbackReason: null };
    return {
      provider: "simulator",
      model: "local-deterministic-v1",
      apiKey: "",
      fallbackReason: "GEMINI_API_KEY ontbreekt; simulator-fallback actief"
    };
  }

  if (requestedRaw === "openai") {
    const key = openaiKey || genericKey;
    if (key) return { provider: "openai", model: openaiModel, apiKey: key, fallbackReason: null };
    return {
      provider: "simulator",
      model: "local-deterministic-v1",
      apiKey: "",
      fallbackReason: "OPENAI_API_KEY ontbreekt; simulator-fallback actief"
    };
  }

  if (requestedRaw === "anthropic") {
    const key = anthropicKey || genericKey;
    if (key) return { provider: "anthropic", model: anthropicModel, apiKey: key, fallbackReason: null };
    return {
      provider: "simulator",
      model: "local-deterministic-v1",
      apiKey: "",
      fallbackReason: "ANTHROPIC_API_KEY ontbreekt; simulator-fallback actief"
    };
  }

  // Auto / live priority: OpenRouter -> Gemini -> OpenAI -> Anthropic -> Simulator
  if (openrouterKey) return { provider: "openrouter", model: openrouterModel, apiKey: openrouterKey, fallbackReason: null };
  if (geminiKey) return { provider: "gemini", model: geminiModel, apiKey: geminiKey, fallbackReason: null };
  if (openaiKey) return { provider: "openai", model: openaiModel, apiKey: openaiKey, fallbackReason: null };
  if (anthropicKey) return { provider: "anthropic", model: anthropicModel, apiKey: anthropicKey, fallbackReason: null };

  return {
    provider: "simulator",
    model: "local-deterministic-v1",
    apiKey: "",
    fallbackReason: "Geen OpenRouter, Gemini, OpenAI of Anthropic API-key geconfigureerd"
  };
}

/**
 * Run deduplication, 72h clustering, 3-run classification, and deterministic aggregation.
 */
export async function runClassificationPipeline(params = {}) {
  const articles = Array.isArray(params.articles) ? params.articles : [];
  const existingEvents = Array.isArray(params.existingEvents) ? params.existingEvents : [];
  let exec = resolveLlmExecution(params);
  let isLiveLlm = exec.provider !== "simulator";
  const defaultMax = isLiveLlm ? 6 : 12;
  const maxClusters = Number.isFinite(Number(params.maxClusters)) && Number(params.maxClusters) > 0
    ? Math.floor(Number(params.maxClusters))
    : defaultMax;

  const dedup = deduplicateArticles(articles);
  const allClusters = clusterArticles72h(dedup.unique, existingEvents, {
    similarityThreshold: params.similarityThreshold
  });
  const clusters = allClusters.slice(0, maxClusters);
  const fetchedAt = params.fetched_at || new Date().toISOString();

  const events = [];
  let totalCostUsd = 0;

  for (const cluster of clusters) {
    let runs;
    if (isLiveLlm) {
      try {
        runs = await runLiveLlmThreeRuns(cluster, {
          provider: exec.provider,
          apiKey: exec.apiKey,
          model: exec.model,
          fetchImpl: params.fetchImpl
        });
        totalCostUsd += Number(runs._costUsd) || 0;
      } catch (err) {
        const reason = err && err.message ? err.message : String(err);
        exec = {
          provider: "simulator",
          model: "local-deterministic-v1",
          apiKey: "",
          fallbackReason: `Live LLM-fout (${reason}); simulator-fallback actief`
        };
        isLiveLlm = false;
        runs = simulateThreeLlmRuns(cluster);
      }
    } else {
      runs = simulateThreeLlmRuns(cluster);
    }

    let mergedArticles = cluster.articles;
    let aggOpts = {
      theme: cluster.theme,
      published_at: cluster.published_at
    };

    if (cluster.matchedEventId) {
      const matchedEv = existingEvents.find((ev) => ev && ev.id === cluster.matchedEventId);
      if (matchedEv) {
        const combined = deduplicateArticles(
          (Array.isArray(matchedEv.articles) ? matchedEv.articles : []).concat(cluster.articles)
        );
        mergedArticles = combined.unique;
        aggOpts = {
          id: matchedEv.id,
          matchedEventId: matchedEv.id,
          theme: cluster.theme,
          published_at: cluster.published_at,
          updatedFromSeed: true
        };
      }
    }

    const ev = aggregateThreeRuns(runs, mergedArticles, aggOpts);
    if (params.markLive === true) {
      ev.is_live = true;
      ev.fetched_at = fetchedAt;
    }
    ev.matched_event_id = cluster.matchedEventId || null;
    events.push(ev);
  }

  return {
    deduplicated_count: dedup.unique.length,
    duplicate_urls_removed: dedup.removedCount,
    clusters,
    events,
    total_cost_usd: Math.round(totalCostUsd * 1e6) / 1e6,
    llm_provider_used: exec.provider,
    llm_model_used: exec.model,
    llm_fallback_reason: exec.fallbackReason
  };
}

// ---------- SQLite Persistence Pipeline ----------

function resolveSourceId(sourceIdsBySlug, category) {
  if (category === "official_policy") return sourceIdsBySlug.get("eu_ai_act") || null;
  if (category === "research") return sourceIdsBySlug.get("arxiv") || null;
  if (category === "quality_press") return sourceIdsBySlug.get("google_news") || null;
  if (category === "social_media") return sourceIdsBySlug.get("hn_algolia") || null;
  return sourceIdsBySlug.get("zvi_substack") || null;
}

function makeUniqueSlug(db, baseSlug) {
  const existsStmt = db.prepare("SELECT id FROM events WHERE slug = ?");
  if (!existsStmt.get(baseSlug)) return baseSlug;
  let suffix = 2;
  while (existsStmt.get(`${baseSlug}_${suffix}`)) {
    suffix += 1;
  }
  return `${baseSlug}_${suffix}`;
}

function loadRecentEventsForClustering(db) {
  const rows = db.prepare(`
    SELECT e.id, e.slug, t.slug AS theme, e.title_nl AS title, e.rationale_nl AS rationale,
           e.occurred_at AS published_at, e.status, e.embedding_json
    FROM events e
    JOIN themes t ON t.id = e.primary_theme_id
    ORDER BY e.occurred_at DESC
    LIMIT 100
  `).all();

  const getArticles = db.prepare(`
    SELECT title, canonical_url AS url, publisher, source_category, summary, published_at
    FROM articles
    WHERE event_id = ?
  `);

  return rows.map((r) => {
    let embedding = null;
    if (r.embedding_json) {
      try {
        const parsed = JSON.parse(r.embedding_json);
        if (Array.isArray(parsed)) embedding = parsed;
      } catch {
        embedding = null;
      }
    }
    return {
      id: r.id,
      slug: r.slug,
      theme: r.theme,
      title: r.title,
      rationale: r.rationale,
      published_at: r.published_at,
      status: r.status,
      embedding,
      articles: getArticles.all(r.id)
    };
  });
}

/**
 * End-to-end live or provided-article ingestion, deduplication, 72h clustering,
 * 3-run LLM classification, embedding computation, and SQLite + FTS5 persistence.
 */
export async function runAndPersistPipeline(db, config = {}, options = {}) {
  const startedAt = new Date().toISOString();
  const trigger = String(options.trigger || "manual").trim() || "manual";
  const limit = Number.isFinite(Number(options.limit)) && Number(options.limit) > 0
    ? Math.floor(Number(options.limit))
    : 6;

  let rawArticles = [];
  let sourceStatuses = [];
  let fetchedAt = startedAt;

  try {
    if (Array.isArray(options.articles)) {
      rawArticles = options.articles;
    } else {
      const liveRes = await fetchLiveArticles({
        query: options.themeQuery,
        theme: options.theme,
        limit,
        fetchImpl: options.fetchImpl
      });
      rawArticles = Array.isArray(liveRes.articles) ? liveRes.articles : [];
      sourceStatuses = Array.isArray(liveRes.source_statuses) ? liveRes.source_statuses : [];
      fetchedAt = liveRes.fetched_at || startedAt;

      if (rawArticles.length === 0 && options.usePresetFallback === true && PRESET_ARTICLE_BATCHES.length > 0) {
        rawArticles = PRESET_ARTICLE_BATCHES[0].articles.slice();
      }
    }

    const articlesFetched = rawArticles.length;
    const preDedup = deduplicateArticles(rawArticles);

    // Filter out articles whose canonical URL hash already exists in DB
    const checkHashStmt = db.prepare("SELECT id FROM articles WHERE url_hash = ?");
    const newArticles = [];
    for (const art of preDedup.unique) {
      const canon = art.canonical_url || canonicalizeUrl(art.url || art.link || "");
      if (canon) {
        const hash = sha256(canon);
        if (checkHashStmt.get(hash)) continue;
        newArticles.push({ ...art, canonical_url: canon, url_hash: hash });
      } else {
        const fallbackCanon = `urn:pdoom:title:${sha256(`${art.title || ""}|${art.published_at || ""}`)}`;
        const hash = sha256(fallbackCanon);
        if (checkHashStmt.get(hash)) continue;
        newArticles.push({ ...art, canonical_url: fallbackCanon, url_hash: hash });
      }
    }

    const articlesDeduped = newArticles.length;
    const existingEvents = loadRecentEventsForClustering(db);
    const effectiveProvider = options.provider || "auto";

    if (newArticles.length === 0) {
      const execPreview = resolveLlmExecution({
        provider: effectiveProvider,
        model: options.model,
        openrouterApiKey: config.openrouterApiKey,
        openrouterModel: config.openrouterModel,
        geminiApiKey: config.geminiApiKey,
        openaiApiKey: config.openaiApiKey,
        anthropicApiKey: config.anthropicApiKey
      });
      const finishedAt = new Date().toISOString();
      const status = articlesFetched === 0 ? "empty" : "success";
      const info = db.prepare(`
        INSERT INTO pipeline_runs (
          run_type, status, articles_fetched, articles_deduped,
          events_created, events_scored, total_cost_usd, details_json, started_at, finished_at
        )
        VALUES (?, ?, ?, ?, 0, 0, 0.0, ?, ?, ?)
      `).run(
        trigger,
        status,
        articlesFetched,
        0,
        JSON.stringify({
          provider: execPreview.provider,
          model: execPreview.model,
          fallback_reason: execPreview.fallbackReason,
          source_statuses: sourceStatuses
        }),
        startedAt,
        finishedAt
      );

      return {
        run_id: Number(info.lastInsertRowid),
        status,
        provider: execPreview.provider,
        model: execPreview.model,
        fallback_reason: execPreview.fallbackReason,
        articles_fetched: articlesFetched,
        articles_deduped: 0,
        events_created: 0,
        events_updated: 0,
        total_cost_usd: 0,
        events: []
      };
    }

    const pipelineRes = await runClassificationPipeline({
      articles: newArticles,
      existingEvents,
      provider: effectiveProvider,
      model: options.model,
      openrouterApiKey: config.openrouterApiKey,
      openrouterModel: config.openrouterModel,
      geminiApiKey: config.geminiApiKey,
      openaiApiKey: config.openaiApiKey,
      anthropicApiKey: config.anthropicApiKey,
      maxClusters: options.maxClusters || limit,
      markLive: true,
      fetched_at: fetchedAt,
      fetchImpl: options.fetchImpl
    });

    const fallbackReason = pipelineRes.llm_fallback_reason;

    // Precompute embeddings before SQLite transaction
    const preparedEvents = [];
    for (const ev of pipelineRes.events) {
      const themeName = THEMES.find((t) => t.id === ev.theme)?.name || ev.theme;
      const docText = [
        ev.title,
        ev.summary_nl,
        ev.rationale,
        themeName,
        ...ev.articles.map((a) => `${a.title || ""} ${a.summary || ""}`)
      ].filter(Boolean).join(" ");
      const embeddingVec = await computeEmbedding(docText, config);
      preparedEvents.push({ ev, embeddingJson: JSON.stringify(embeddingVec) });
    }

    const themeRows = db.prepare("SELECT id, slug FROM themes").all();
    const themeIdsBySlug = new Map(themeRows.map((r) => [r.slug, r.id]));
    const sourceRows = db.prepare("SELECT id, slug FROM sources").all();
    const sourceIdsBySlug = new Map(sourceRows.map((r) => [r.slug, r.id]));

    const insertEventStmt = db.prepare(`
      INSERT INTO events (
        slug, primary_theme_id, title_nl, summary_nl, occurred_at, fetched_at, is_live,
        max_source_weight, source_tier, gov_score, zoo_score, mier_score, doom_score,
        confidence, rationale_nl, prompt_version, model_id, status, embedding_json
      )
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scored', ?)
    `);

    const updateEventStmt = db.prepare(`
      UPDATE events
      SET primary_theme_id = ?, title_nl = ?, summary_nl = ?, occurred_at = ?, fetched_at = ?,
          is_live = 1, max_source_weight = ?, source_tier = ?, gov_score = ?, zoo_score = ?,
          mier_score = ?, doom_score = ?, confidence = ?, rationale_nl = ?,
          prompt_version = ?, model_id = ?, embedding_json = ?
      WHERE id = ?
    `);

    const insertArticleStmt = db.prepare(`
      INSERT OR IGNORE INTO articles (
        source_id, event_id, url_hash, canonical_url, title, publisher,
        source_category, summary, filter_status, published_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'clustered', ?)
    `);

    const upsertAssessmentStmt = db.prepare(`
      INSERT INTO assessments (
        event_id, run_index, model_id, prompt_version, raw_json,
        gov_score, zoo_score, mier_score, doom_score, cost_usd
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(event_id, run_index) DO UPDATE SET
        model_id = excluded.model_id,
        prompt_version = excluded.prompt_version,
        raw_json = excluded.raw_json,
        gov_score = excluded.gov_score,
        zoo_score = excluded.zoo_score,
        mier_score = excluded.mier_score,
        doom_score = excluded.doom_score,
        cost_usd = excluded.cost_usd
    `);

    const persistedEvents = [];
    let eventsCreated = 0;
    let eventsUpdated = 0;
    const perClusterCost = preparedEvents.length > 0
      ? pipelineRes.total_cost_usd / (preparedEvents.length * 3)
      : 0;

    db.exec("BEGIN;");
    try {
      for (const item of preparedEvents) {
        const { ev, embeddingJson } = item;
        const themeId = themeIdsBySlug.get(ev.theme) || themeIdsBySlug.get("capabilities");
        const matchedExisting = ev.matched_event_id
          ? existingEvents.find((e) => e.id === ev.matched_event_id)
          : null;

        let eventId;
        let eventSlug;

        if (matchedExisting) {
          eventId = matchedExisting.id;
          eventSlug = matchedExisting.slug;
          if (matchedExisting.status !== "manual_override") {
            updateEventStmt.run(
              themeId,
              ev.title,
              ev.summary_nl,
              ev.published_at,
              fetchedAt,
              ev.source.weight,
              ev.source.category,
              ev.scores.gov,
              ev.scores.zoo,
              ev.scores.mier,
              ev.scores.doom,
              ev.confidence.score,
              ev.rationale,
              PROMPT_VERSION,
              pipelineRes.llm_model_used,
              embeddingJson,
              eventId
            );
          }
          eventsUpdated += 1;
        } else {
          eventSlug = makeUniqueSlug(db, buildEventId(ev.published_at, ev.title));
          const res = insertEventStmt.run(
            eventSlug,
            themeId,
            ev.title,
            ev.summary_nl,
            ev.published_at,
            fetchedAt,
            ev.source.weight,
            ev.source.category,
            ev.scores.gov,
            ev.scores.zoo,
            ev.scores.mier,
            ev.scores.doom,
            ev.confidence.score,
            ev.rationale,
            PROMPT_VERSION,
            pipelineRes.llm_model_used,
            embeddingJson
          );
          eventId = Number(res.lastInsertRowid);
          eventsCreated += 1;
        }

        for (const art of ev.articles) {
          const canon = art.canonical_url || canonicalizeUrl(art.url || art.link || "");
          if (!canon) continue;
          const urlHash = art.url_hash || sha256(canon);
          const cat = normalizeSourceCategory(art.source_category || ev.source.category);
          const sourceId = resolveSourceId(sourceIdsBySlug, cat);
          insertArticleStmt.run(
            sourceId,
            eventId,
            urlHash,
            canon,
            art.title || ev.title,
            art.publisher || "",
            cat,
            art.summary || "",
            art.published_at || ev.published_at
          );
        }

        if (!matchedExisting || matchedExisting.status !== "manual_override") {
          ev.runs.forEach((run, idx) => {
            upsertAssessmentStmt.run(
              eventId,
              idx + 1,
              pipelineRes.llm_model_used,
              PROMPT_VERSION,
              JSON.stringify(run),
              run.scores.gov,
              run.scores.zoo,
              run.scores.mier,
              run.scores.doom,
              perClusterCost
            );
          });
        }

        syncEventFts(db, eventId);

        persistedEvents.push({
          ...ev,
          db_id: eventId,
          slug: eventSlug
        });
      }

      db.exec("COMMIT;");
    } catch (txErr) {
      db.exec("ROLLBACK;");
      throw txErr;
    }

    const finishedAt = new Date().toISOString();
    const runInfo = db.prepare(`
      INSERT INTO pipeline_runs (
        run_type, status, articles_fetched, articles_deduped,
        events_created, events_scored, total_cost_usd, details_json, started_at, finished_at
      )
      VALUES (?, 'success', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      trigger,
      articlesFetched,
      articlesDeduped,
      eventsCreated,
      eventsCreated + eventsUpdated,
      pipelineRes.total_cost_usd,
      JSON.stringify({
        provider: pipelineRes.llm_provider_used,
        model: pipelineRes.llm_model_used,
        fallback_reason: fallbackReason,
        source_statuses: sourceStatuses
      }),
      startedAt,
      finishedAt
    );

    return {
      run_id: Number(runInfo.lastInsertRowid),
      status: "success",
      provider: pipelineRes.llm_provider_used,
      model: pipelineRes.llm_model_used,
      fallback_reason: fallbackReason,
      articles_fetched: articlesFetched,
      articles_deduped: articlesDeduped,
      events_created: eventsCreated,
      events_updated: eventsUpdated,
      total_cost_usd: pipelineRes.total_cost_usd,
      events: persistedEvents
    };
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const message = err && err.message ? err.message : String(err);
    const runInfo = db.prepare(`
      INSERT INTO pipeline_runs (
        run_type, status, articles_fetched, articles_deduped,
        events_created, events_scored, total_cost_usd, details_json, started_at, finished_at
      )
      VALUES (?, 'error', 0, 0, 0, 0, 0.0, ?, ?, ?)
    `).run(
      trigger,
      JSON.stringify({ error: message, source_statuses: sourceStatuses }),
      startedAt,
      finishedAt
    );

    return {
      run_id: Number(runInfo.lastInsertRowid),
      status: "error",
      provider: "simulator",
      model: "local-deterministic-v1",
      fallback_reason: message,
      articles_fetched: 0,
      articles_deduped: 0,
      events_created: 0,
      events_updated: 0,
      total_cost_usd: 0,
      events: []
    };
  }
}
