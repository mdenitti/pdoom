import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../src/server/db/database.js";
import { seedDatabase } from "../src/server/db/seeder.js";
import { PRESET_ARTICLE_BATCHES } from "../src/server/db/seed-data.js";
import {
  aggregateThreeRuns,
  canonicalizeUrl,
  clusterArticles72h,
  deduplicateArticles,
  runAndPersistPipeline
} from "../src/server/pipeline/pipeline.js";
import { createSearchService } from "../src/server/search/search-service.js";

test("canonicalizeUrl and deduplicateArticles normalize URLs and strip tracking params", () => {
  const urlA = "HTTPS://Example.COM/nieuws/ai-audit/?utm_source=x&b=2&fbclid=abc&a=1#top";
  const urlB = "https://example.com/nieuws/ai-audit?a=1&b=2";
  assert.equal(canonicalizeUrl(urlA), "https://example.com/nieuws/ai-audit?a=1&b=2");
  assert.equal(canonicalizeUrl(urlA), canonicalizeUrl(urlB));

  const dedup = deduplicateArticles([
    { title: "Artikel 1", url: urlA },
    { title: "Artikel 1 kopie", url: urlB },
    { title: "Artikel 2", url: "https://example.com/nieuws/ander-bericht/" }
  ]);

  assert.equal(dedup.unique.length, 2);
  assert.equal(dedup.removedCount, 1);
});

test("clusterArticles72h groups <=72h same-theme similar articles and separates >72h or different theme", () => {
  const articles = [
    {
      title: "EU AI Office activeert bindende handhaving en auditboetes voor systeemrisico-modellen",
      summary: "Bindende inspecties en auditrapporten voor systeemrisico-modellen.",
      url: "https://ec.europa.eu/news/audit-1",
      source_category: "official_policy",
      published_at: "2026-12-08T09:00:00Z"
    },
    {
      title: "EU AI Office zet bindende handhaving en auditboetes in voor systeemrisico-modellen",
      summary: "Kwaliteitspers meldt bindende inspecties en auditboetes van het EU AI Office.",
      url: "https://www.tijd.be/audit-2",
      source_category: "quality_press",
      published_at: "2026-12-09T10:00:00Z"
    },
    {
      title: "EU AI Office activeert bindende handhaving en auditboetes dagen later",
      summary: "Bindende inspecties en auditboetes van het EU AI Office vijf dagen later.",
      url: "https://www.nrc.nl/audit-3",
      source_category: "quality_press",
      published_at: "2026-12-14T10:00:00Z" // >72h gap -> separate cluster
    },
    {
      title: "Autonome cyber-agent vindt zero-day exploit in netwerkdaemon",
      summary: "Nieuwe kwetsbaarheid en exploit-agent ontdekt in servercode.",
      url: "https://www.wired.com/cyber-4",
      source_category: "quality_press",
      published_at: "2026-12-09T11:00:00Z" // different theme -> separate cluster
    }
  ];

  const clusters = clusterArticles72h(articles, []);
  assert.equal(clusters.length, 3);
  assert.equal(clusters[0].theme, "policies");
  assert.equal(clusters[0].articles.length, 2);
  assert.equal(clusters[1].theme, "policies");
  assert.equal(clusters[1].articles.length, 1);
  assert.equal(clusters[2].theme, "cybersecurity");
  assert.equal(clusters[2].articles.length, 1);
});

test("aggregateThreeRuns computes median scores, confidence 1.00 / 0.67 / 0.33, and max source weight", () => {
  const articles = [
    {
      title: "Persbericht",
      url: "https://www.tijd.be/a",
      source_category: "quality_press",
      published_at: "2026-12-10T10:00:00Z"
    },
    {
      title: "Officieel besluit",
      url: "https://ec.europa.eu/b",
      source_category: "official_policy",
      published_at: "2026-12-10T12:00:00Z"
    }
  ];

  const mkRun = (scores, title = "Test gebeurtenis") => ({
    event_title: title,
    theme: "policies",
    scores,
    rationale: "Toelichting in het Nederlands."
  });

  // 3/3 unanimous -> 1.00
  const evUnanimous = aggregateThreeRuns([
    mkRun({ gov: 2, zoo: -1, mier: 0, doom: -1 }),
    mkRun({ gov: 2, zoo: -1, mier: 0, doom: -1 }),
    mkRun({ gov: 2, zoo: -1, mier: 0, doom: -1 })
  ], articles);
  assert.equal(evUnanimous.confidence.score, 1.00);
  assert.equal(evUnanimous.confidence.agreement, "3/3");
  assert.equal(evUnanimous.source.weight, 1.0);
  assert.deepEqual(evUnanimous.scores, { gov: 2, zoo: -1, mier: 0, doom: -1 });

  // 2/3 agreement -> 0.67
  const evTwoThirds = aggregateThreeRuns([
    mkRun({ gov: 2, zoo: 0, mier: 0, doom: -1 }),
    mkRun({ gov: 2, zoo: 0, mier: 0, doom: -1 }),
    mkRun({ gov: 1, zoo: 0, mier: 0, doom: 0 })
  ], articles);
  assert.equal(evTwoThirds.confidence.score, 0.67);
  assert.equal(evTwoThirds.confidence.agreement, "2/3");
  assert.deepEqual(evTwoThirds.scores, { gov: 2, zoo: 0, mier: 0, doom: -1 });

  // 1/3 spread -> 0.33 and median picks middle sorted value
  const evSplit = aggregateThreeRuns([
    mkRun({ gov: -1, zoo: 0, mier: 0, doom: -2 }),
    mkRun({ gov: 0, zoo: 0, mier: 0, doom: 0 }),
    mkRun({ gov: 2, zoo: 0, mier: 0, doom: 2 })
  ], articles);
  assert.equal(evSplit.confidence.score, 0.33);
  assert.equal(evSplit.confidence.agreement, "1/3");
  assert.deepEqual(evSplit.scores, { gov: 0, zoo: 0, mier: 0, doom: 0 });
});

test("runAndPersistPipeline deduplicates, runs 3-run simulator, and persists events, assessments, and pipeline_runs in :memory: SQLite", async () => {
  const db = openDatabase(":memory:");
  try {
    seedDatabase(db);
    const batch = PRESET_ARTICLE_BATCHES[0]; // 5 articles: 1 UTM duplicate -> 4 unique, 2 clusters

    const run1 = await runAndPersistPipeline(db, {}, {
      articles: batch.articles,
      provider: "simulator",
      trigger: "test_run"
    });

    assert.equal(run1.status, "success");
    assert.equal(run1.provider, "simulator");
    assert.equal(run1.articles_fetched, 5);
    assert.equal(run1.articles_deduped, 4);
    assert.equal(run1.events_created, 2);
    assert.equal(run1.events.length, 2);

    const persistedRunRow = db.prepare("SELECT * FROM pipeline_runs WHERE id = ?").get(run1.run_id);
    assert.equal(persistedRunRow.run_type, "test_run");
    assert.equal(persistedRunRow.status, "success");
    assert.equal(persistedRunRow.articles_deduped, 4);
    assert.equal(persistedRunRow.events_created, 2);

    // Every created event must have exactly 3 persisted assessment runs
    for (const ev of run1.events) {
      const assessCount = db.prepare("SELECT COUNT(*) AS cnt FROM assessments WHERE event_id = ?").get(ev.db_id).cnt;
      assert.equal(assessCount, 3);
    }

    // Re-running with the same articles must DB-deduplicate all URLs (0 new articles/events)
    const run2 = await runAndPersistPipeline(db, {}, {
      articles: batch.articles,
      provider: "simulator",
      trigger: "test_dedup_repeat"
    });
    assert.equal(run2.status, "success");
    assert.equal(run2.articles_fetched, 5);
    assert.equal(run2.articles_deduped, 0);
    assert.equal(run2.events_created, 0);
  } finally {
    db.close();
  }
});

test("createSearchService hybrid FTS5 + vector search handles exact keywords, semantic matches, and filters", async () => {
  const db = openDatabase(":memory:");
  try {
    seedDatabase(db);
    const search = createSearchService(db, {});
    assert.equal(search.getMode(), "hybrid-sqlite");

    // 1. Exact keyword match: "sandbagging"
    const resSandbagging = await search.search({ q: "sandbagging" });
    assert.ok(resSandbagging.total >= 1);
    assert.equal(resSandbagging.items[0].slug, "evt_2026_12_03_aisi_sandbagging");
    assert.equal(resSandbagging.items[0].match_type, "hybride");

    // 2. Exact / lexical + policy query: "EU AI Act"
    const resEuAiAct = await search.search({ q: "EU AI Act" });
    assert.ok(resEuAiAct.total >= 1);
    assert.ok(
      resEuAiAct.items.some((item) => item.slug === "evt_2026_11_22_eu_ai_office_audit"),
      "Expected EU AI Office audit event to match 'EU AI Act'"
    );

    // 3. Semantic + theme match: "zelfverbetering" matches kernel-optimalisatie (RSI)
    const resSemantic = await search.search({ q: "zelfverbetering" });
    assert.ok(resSemantic.total >= 1);
    const rsiItem = resSemantic.items.find((item) => item.slug === "evt_2026_10_18_kernel_optimalisatie");
    assert.ok(rsiItem, "Expected search for 'zelfverbetering' to retrieve RSI kernel event");
    assert.ok(["hybride", "semantisch"].includes(rsiItem.match_type));

    // Pure semantic-only match via synonym expansion (word does not exist verbatim in FTS5)
    const resPureSemantic = await search.search({ q: "wapenwedloop" });
    assert.ok(resPureSemantic.total >= 1);
    const raceItem = resPureSemantic.items.find((item) => item.slug === "evt_2026_10_02_open_weight_release");
    assert.ok(raceItem, "Expected semantic search for 'wapenwedloop' to retrieve lab_race open-weight event");
    assert.equal(raceItem.match_type, "semantisch");

    // 4. Keyword + semantic match: "gouden kooi" matches Vie McCoy p(zoo)
    const resKooi = await search.search({ q: "gouden kooi" });
    assert.ok(resKooi.total >= 1);
    assert.equal(resKooi.items[0].slug, "evt_2026_12_06_vie_mccoy_p_zoo");

    // 5. Theme and driver filters
    const resTheme = await search.search({ theme: "policies" });
    assert.ok(resTheme.items.length >= 1);
    assert.ok(resTheme.items.every((item) => item.theme_slug === "policies"));

    const resDriver = await search.search({ driver: "zoo", theme: "takeover" });
    assert.ok(resDriver.items.length >= 1);
    assert.ok(resDriver.items.every((item) => item.theme_slug === "takeover"));

    // 6. Period filters (relative to SQLite datetime('now') so test is independent of calendar year)
    const now = Date.now();
    const recentIso = new Date(now - 2 * 24 * 3600 * 1000).toISOString();
    const midIso = new Date(now - 20 * 24 * 3600 * 1000).toISOString();
    const oldIso = new Date(now - 120 * 24 * 3600 * 1000).toISOString();

    const pipeRes = await runAndPersistPipeline(db, {}, {
      provider: "simulator",
      articles: [
        {
          title: "Recente gebeurtenis zqxvrecent voor venstercheck",
          summary: "Uniek trefwoord zqxvtoken binnen zeven dagen.",
          url: "https://example.org/period-recent",
          source_category: "research",
          published_at: recentIso
        },
        {
          title: "Middellange gebeurtenis zqxvmid voor venstercheck",
          summary: "Uniek trefwoord zqxvtoken twintig dagen geleden.",
          url: "https://example.org/period-mid",
          source_category: "research",
          published_at: midIso
        },
        {
          title: "Oudere gebeurtenis zqxvold buiten negentig dagen",
          summary: "Uniek trefwoord zqxvtoken honderdtwintig dagen geleden.",
          url: "https://example.org/period-old",
          source_category: "research",
          published_at: oldIso
        }
      ]
    });

    const hasTitle = (res, needle) => res.items.some((item) => item.title_nl.includes(needle));
    assert.equal(pipeRes.events_created, 3);

    const p7 = await search.search({ q: "zqxvtoken", period: "7d" });
    assert.ok(hasTitle(p7, "zqxvrecent"));
    assert.ok(!hasTitle(p7, "zqxvmid"));
    assert.ok(!hasTitle(p7, "zqxvold"));

    const p30 = await search.search({ q: "zqxvtoken", period: "30d" });
    assert.ok(hasTitle(p30, "zqxvrecent"));
    assert.ok(hasTitle(p30, "zqxvmid"));
    assert.ok(!hasTitle(p30, "zqxvold"));

    const p90 = await search.search({ q: "zqxvtoken", period: "90d" });
    assert.ok(hasTitle(p90, "zqxvrecent"));
    assert.ok(hasTitle(p90, "zqxvmid"));
    assert.ok(!hasTitle(p90, "zqxvold"));

    const pAll = await search.search({ q: "zqxvtoken", period: "all" });
    assert.ok(hasTitle(pAll, "zqxvrecent"));
    assert.ok(hasTitle(pAll, "zqxvmid"));
    assert.ok(hasTitle(pAll, "zqxvold"));
  } finally {
    db.close();
  }
});

test("runAndPersistPipeline supports OpenRouter 3-run classification with cost tracking", async () => {
  const db = openDatabase(":memory:");
  try {
    seedDatabase(db);
    const seenCalls = [];
    const mockFetch = async (url, init) => {
      seenCalls.push({ url, headers: init?.headers || {}, body: JSON.parse(init?.body || "{}") });
      const payload = {
        event_title: "OpenRouter test: AI-audit verplichting",
        theme: "policies",
        scores: { gov: 2, zoo: -1, mier: 0, doom: -1 },
        rationale: "Verplichte audit verhoogt governance-rem."
      };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: "```json\n" + JSON.stringify(payload) + "\n```" } }],
          usage: { prompt_tokens: 200, completion_tokens: 80, cost: 0.0005 }
        })
      };
    };

    const res = await runAndPersistPipeline(
      db,
      { openrouterApiKey: "sk-or-test-key", openrouterModel: "google/gemini-2.5-flash" },
      {
        provider: "auto",
        trigger: "test_openrouter",
        fetchImpl: mockFetch,
        articles: [
          {
            title: "EU verplicht externe AI-audits",
            url: "https://europa.eu/ai-audit-openrouter-test",
            source_category: "official_policy",
            published_at: "2026-12-12T08:00:00Z",
            summary: "Nieuwe auditverplichting voor systeemrisicomodellen."
          }
        ]
      }
    );

    assert.equal(res.provider, "openrouter");
    assert.equal(res.model, "google/gemini-2.5-flash");
    assert.equal(res.events_created, 1);
    assert.equal(seenCalls.length, 3);
    assert.equal(seenCalls[0].url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(seenCalls[0].headers["HTTP-Referer"], "https://p-doom.be");
    assert.equal(seenCalls[0].headers["X-Title"], "p-doom.be (SyntraPXL)");
    assert.ok(Math.abs(res.total_cost_usd - 0.0015) < 1e-9);
  } finally {
    db.close();
  }
});

test("runAndPersistPipeline uses free OpenRouter models list with reasoning disabled and $0 cost", async () => {
  const db = openDatabase(":memory:");
  try {
    seedDatabase(db);
    const seenBodies = [];
    const mockFetch = async (_url, init) => {
      seenBodies.push(JSON.parse(init?.body || "{}"));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: "nvidia/nemotron-3.5-lightning:free",
          choices: [{
            message: {
              content: JSON.stringify({
                event_title: "Gratis OpenRouter test: EU AI-audit",
                theme: "policies",
                scores: { gov: 1, zoo: 0, mier: 0, doom: -1 },
                rationale: "Gratis Nemotron run slaagt."
              })
            }
          }]
        })
      };
    };

    const res = await runAndPersistPipeline(
      db,
      { openrouterApiKey: "sk-or-free-key", openrouterModel: "nvidia/nemotron-3.5-lightning:free" },
      {
        provider: "auto",
        trigger: "test_openrouter_free",
        fetchImpl: mockFetch,
        articles: [
          {
            title: "EU AI Office red-teaming",
            url: "https://europa.eu/ai-audit-free-test",
            source_category: "official_policy",
            published_at: "2026-12-13T08:00:00Z",
            summary: "Nieuwe auditronde voor frontier modellen."
          }
        ]
      }
    );

    assert.equal(res.provider, "openrouter");
    assert.equal(res.events_created, 1);
    assert.equal(res.total_cost_usd, 0);
    assert.equal(seenBodies.length, 3);
    assert.ok(Array.isArray(seenBodies[0].models));
    assert.ok(seenBodies[0].models.every((m) => m === "openrouter/free" || m.endsWith(":free")));
    assert.deepEqual(seenBodies[0].reasoning, { enabled: false });
    assert.equal(seenBodies[0].response_format, undefined);
  } finally {
    db.close();
  }
});
