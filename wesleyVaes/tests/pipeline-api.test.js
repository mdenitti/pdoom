"use strict";

var test = require("node:test");
var assert = require("node:assert/strict");
var http = require("node:http");
var path = require("node:path");

var Schema = require("../js/schema.js");
var Cox = require("../js/cox.js");
var Pipeline = require("../js/pipeline.js");
var SeedData = require("../js/seed-data.js");
var ApiEngine = require("../js/api-engine.js");
var LiveFetcher = require("../js/live-fetcher.js");
var ServerMod = require("../server.js");

function round1(num) {
  return Math.round(num * 10) / 10;
}

function makeValidRun(overrides) {
  return Object.assign({
    event_title: "AISI ontdekt evaluatie-ontwijking bij agents",
    theme: "misalignment",
    scores: { gov: 1, zoo: 0, mier: 1, doom: 2 },
    rationale: "Strategische sandbagging verhoogt crash-druk en vraagt strengere audits."
  }, overrides || {});
}

// Performs a raw HTTP request preserving exact path segments (unlike fetch/URL normalization).
function rawHttpRequest(port, method, rawPath, bodyString, headers) {
  return new Promise(function (resolve, reject) {
    var reqHeaders = Object.assign({}, headers || {});
    if (bodyString !== undefined && bodyString !== null) {
      reqHeaders["Content-Length"] = Buffer.byteLength(bodyString, "utf8");
    }
    var req = http.request({
      hostname: "127.0.0.1",
      port: port,
      path: rawPath,
      method: method,
      headers: reqHeaders
    }, function (res) {
      var chunks = [];
      res.on("data", function (chunk) {
        chunks.push(chunk);
      });
      res.on("end", function () {
        var text = Buffer.concat(chunks).toString("utf8");
        var json = null;
        var ct = String(res.headers["content-type"] || "");
        if (ct.indexOf("application/json") !== -1 && text) {
          try {
            json = JSON.parse(text);
          } catch (_e) {
            json = null;
          }
        }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          text: text,
          json: json
        });
      });
    });
    req.on("error", reject);
    if (bodyString !== undefined && bodyString !== null) {
      req.write(bodyString);
    }
    req.end();
  });
}

// ---------- schema.js Tests ----------

test("schema.js: strict pdoom_event_classification_run schema structure", function () {
  var s = Schema.LLM_CLASSIFICATION_SCHEMA;
  assert.equal(s.name, "pdoom_event_classification_run");
  assert.equal(s.strict, true);
  assert.equal(s.schema.type, "object");
  assert.equal(s.schema.additionalProperties, false);
  assert.deepEqual(s.schema.required, ["event_title", "theme", "scores", "rationale"]);
  assert.equal(Schema.THEMES.length, 9);
  assert.deepEqual(s.schema.properties.theme.enum, Schema.THEME_IDS);

  var scoresSchema = s.schema.properties.scores;
  assert.equal(scoresSchema.additionalProperties, false);
  assert.deepEqual(scoresSchema.required, ["gov", "zoo", "mier", "doom"]);
  ["gov", "zoo", "mier", "doom"].forEach(function (drv) {
    assert.equal(scoresSchema.properties[drv].type, "integer");
    assert.equal(scoresSchema.properties[drv].minimum, -2);
    assert.equal(scoresSchema.properties[drv].maximum, 2);
  });
});

test("schema.js: validateClassificationRun accepts valid payload and rejects invalid variants", function () {
  var ok = Schema.validateClassificationRun(makeValidRun());
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, []);

  var exact120 = Schema.validateClassificationRun(makeValidRun({
    event_title: "x".repeat(120)
  }));
  assert.equal(exact120.valid, true);

  var tooLong = Schema.validateClassificationRun(makeValidRun({
    event_title: "x".repeat(121)
  }));
  assert.equal(tooLong.valid, false);

  var missingTop = Schema.validateClassificationRun({
    event_title: "Test",
    theme: "misalignment",
    scores: { gov: 0, zoo: 0, mier: 0, doom: 1 }
  });
  assert.equal(missingTop.valid, false);

  var missingScore = Schema.validateClassificationRun(makeValidRun({
    scores: { gov: 0, zoo: 0, mier: 0 }
  }));
  assert.equal(missingScore.valid, false);

  var extraTop = Schema.validateClassificationRun(makeValidRun({
    extra_field: true
  }));
  assert.equal(extraTop.valid, false);

  var extraScore = Schema.validateClassificationRun(makeValidRun({
    scores: { gov: 0, zoo: 0, mier: 0, doom: 1, extra: 1 }
  }));
  assert.equal(extraScore.valid, false);

  [-3, 3, 1.5].forEach(function (badVal) {
    var badScore = Schema.validateClassificationRun(makeValidRun({
      scores: { gov: badVal, zoo: 0, mier: 0, doom: 0 }
    }));
    assert.equal(badScore.valid, false, "expected score " + badVal + " to fail validation");
  });

  var badTheme = Schema.validateClassificationRun(makeValidRun({
    theme: "unknown_theme"
  }));
  assert.equal(badTheme.valid, false);
});

test("schema.js: normalizeSourceCategory handles 5 canonical keys, legacy aliases, and fallback", function () {
  assert.equal(Schema.normalizeSourceCategory("official_policy"), "official_policy");
  assert.equal(Schema.normalizeSourceCategory("research"), "research");
  assert.equal(Schema.normalizeSourceCategory("quality_press"), "quality_press");
  assert.equal(Schema.normalizeSourceCategory("newsletter_blog"), "newsletter_blog");
  assert.equal(Schema.normalizeSourceCategory("social_media"), "social_media");

  assert.equal(Schema.normalizeSourceCategory("official"), "official_policy");
  assert.equal(Schema.normalizeSourceCategory("PAPER"), "research");
  assert.equal(Schema.normalizeSourceCategory(" blog_newsletter "), "newsletter_blog");
  assert.equal(Schema.normalizeSourceCategory("social"), "social_media");
  assert.equal(Schema.normalizeSourceCategory("completely_unknown"), "newsletter_blog");
});

// ---------- pipeline.js Tests ----------

test("pipeline.js: canonicalizeUrl and deduplicateArticles strip UTM/tracking params and deduplicate", function () {
  var u1 = Pipeline.canonicalizeUrl("HTTPS://Example.COM/news/ai-audit/?utm_source=x&utm_medium=mail&id=42&fbclid=abc#section");
  var u2 = Pipeline.canonicalizeUrl("https://example.com/news/ai-audit?id=42&gclid=xyz&ref=top");
  assert.equal(u1, "https://example.com/news/ai-audit?id=42");
  assert.equal(u2, u1);

  var dedup = Pipeline.deduplicateArticles([
    {
      title: "Origineel",
      url: "https://digital-strategy.ec.europa.eu/en/news/audit-2026?utm_campaign=dec",
      source_category: "official_policy"
    },
    {
      title: "Kopie met tracking",
      url: "https://digital-strategy.ec.europa.eu/en/news/audit-2026/?fbclid=123#top",
      source_category: "official_policy"
    },
    {
      title: "Ander artikel",
      url: "https://arxiv.org/abs/2612.01492",
      source_category: "research"
    }
  ]);
  assert.equal(dedup.removedCount, 1);
  assert.equal(dedup.unique.length, 2);
});

test("pipeline.js: clusterArticles72h merges <=72h same-theme similar articles and separates >72h or different theme", function () {
  var baseArticles = [
    {
      title: "EU AI Office publiceert verplichte handhaving en auditboetes voor systeemrisico",
      summary: "Bindende inspecties en auditboetes voor frontiermodellen in de EU.",
      url: "https://example.org/eu-1",
      source_category: "official_policy",
      published_at: "2026-12-01T10:00:00Z"
    },
    {
      title: "EU AI Office start verplichte handhaving en auditboetes bij systeemrisico",
      summary: "Grote labs krijgen bindende inspecties en auditboetes opgelegd.",
      url: "https://example.org/eu-2",
      source_category: "quality_press",
      published_at: "2026-12-03T10:00:00Z" // +48h <= 72h
    },
    {
      title: "EU AI Office publiceert verplichte handhaving en auditboetes voor systeemrisico",
      summary: "Bindende inspecties en auditboetes voor frontiermodellen in de EU.",
      url: "https://example.org/eu-3",
      source_category: "quality_press",
      published_at: "2026-12-05T12:00:00Z" // +98h > 72h
    },
    {
      title: "EU AI Office start cyber-onderzoek naar zero-day exploit in netwerkdaemon",
      summary: "Autonome cyber-agent vindt zero-day kwetsbaarheid en model weights lek.",
      url: "https://example.org/cyber-1",
      source_category: "research",
      theme: "cybersecurity",
      published_at: "2026-12-02T10:00:00Z" // within 72h, different theme
    }
  ];

  var clusters = Pipeline.clusterArticles72h(baseArticles, []);
  assert.equal(clusters.length, 3);
  assert.equal(clusters[0].theme, "policies");
  assert.equal(clusters[0].articles.length, 2);
  assert.equal(clusters[1].theme, "policies");
  assert.equal(clusters[1].articles.length, 1);
  assert.equal(clusters[2].theme, "cybersecurity");
  assert.equal(clusters[2].articles.length, 1);
});

test("pipeline.js: aggregateThreeRuns computes median, confidence agreement (1.00/0.67/0.33), and highest source_weight", function () {
  var articles = [
    {
      title: "Social reactie",
      url: "https://x.com/test/1",
      source_category: "social_media",
      published_at: "2026-12-09T12:00:00Z"
    },
    {
      title: "Nieuwsbrief duiding",
      url: "https://newsletter.example.com/1",
      source_category: "newsletter_blog",
      published_at: "2026-12-09T13:00:00Z"
    },
    {
      title: "Officieel beleidsdocument",
      url: "https://europa.eu/policy/1",
      source_category: "official_policy",
      published_at: "2026-12-09T14:00:00Z"
    }
  ];

  // Unanimous 3/3
  var unanimous = Pipeline.aggregateThreeRuns([
    makeValidRun({ scores: { gov: 2, zoo: 0, mier: 0, doom: -1 } }),
    makeValidRun({ scores: { gov: 2, zoo: 0, mier: 0, doom: -1 } }),
    makeValidRun({ scores: { gov: 2, zoo: 0, mier: 0, doom: -1 } })
  ], articles);
  assert.deepEqual(unanimous.scores, { gov: 2, zoo: 0, mier: 0, doom: -1 });
  assert.equal(unanimous.confidence.score, 1.00);
  assert.equal(unanimous.confidence.agreement, "3/3");
  assert.equal(unanimous.source.category, "official_policy");
  assert.equal(unanimous.source.weight, 1.0);
  assert.equal(unanimous.source.article_count, 3);

  // 2/3 agreement + exact median
  var twoThirds = Pipeline.aggregateThreeRuns([
    makeValidRun({ scores: { gov: 1, zoo: 0, mier: 2, doom: 1 } }),
    makeValidRun({ scores: { gov: 1, zoo: 0, mier: 2, doom: 1 } }),
    makeValidRun({ scores: { gov: 0, zoo: 0, mier: 1, doom: 2 } })
  ], [
    { title: "Paper", url: "https://arxiv.org/abs/1", source_category: "research", published_at: "2026-12-09T10:00:00Z" },
    { title: "Tweet", url: "https://x.com/2", source_category: "social_media", published_at: "2026-12-09T11:00:00Z" }
  ]);
  assert.deepEqual(twoThirds.scores, { gov: 1, zoo: 0, mier: 2, doom: 1 });
  assert.equal(twoThirds.confidence.score, 0.67);
  assert.equal(twoThirds.confidence.agreement, "2/3");
  assert.equal(twoThirds.source.weight, 0.9);

  // 1/3 agreement (all 3 runs differ on active drivers)
  var oneThird = Pipeline.aggregateThreeRuns([
    makeValidRun({ scores: { gov: -1, zoo: 0, mier: 0, doom: 0 } }),
    makeValidRun({ scores: { gov: 0, zoo: 0, mier: 0, doom: 1 } }),
    makeValidRun({ scores: { gov: 1, zoo: 0, mier: 0, doom: 2 } })
  ], [
    { title: "Press", url: "https://ft.com/1", source_category: "quality_press", published_at: "2026-12-09T10:00:00Z" }
  ]);
  assert.deepEqual(oneThird.scores, { gov: 0, zoo: 0, mier: 0, doom: 1 });
  assert.equal(oneThird.confidence.score, 0.33);
  assert.equal(oneThird.confidence.agreement, "1/3");
  assert.equal(oneThird.source.weight, 0.8);

  // Check lower tiers (0.5 and 0.2)
  var blogOnly = Pipeline.aggregateThreeRuns([
    makeValidRun(),
    makeValidRun(),
    makeValidRun()
  ], [{ title: "Blog", url: "https://blog.example/1", source_category: "newsletter_blog", published_at: "2026-12-09T10:00:00Z" }]);
  assert.equal(blogOnly.source.weight, 0.5);

  var socialOnly = Pipeline.aggregateThreeRuns([
    makeValidRun(),
    makeValidRun(),
    makeValidRun()
  ], [{ title: "Post", url: "https://x.com/only", source_category: "social_media", published_at: "2026-12-09T10:00:00Z" }]);
  assert.equal(socialOnly.source.weight, 0.2);
});

// ---------- cox.js Tests ----------

test("cox.js: Kolmogorov sum invariant === 1.0, baseline z=0, actual drivers, and high-doom shift", function () {
  var vectors = [
    { gov: 0, zoo: 0, mier: 0, doom: 0 },
    { gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 },
    { gov: -3.5, zoo: 3.5, mier: 3.5, doom: 3.5 },
    { gov: 3.5, zoo: -3.5, mier: -3.5, doom: -3.5 },
    { gov: 1.4, zoo: -0.8, mier: 2.1, doom: 1.9 }
  ];

  vectors.forEach(function (z) {
    var res = Cox.computeCox(z);
    var sum = res.probs.regie + res.probs.zoo + res.probs.mier + res.probs.doom;
    assert.ok(Math.abs(sum - 1.0) < 1e-12, "Kolmogorov sum must equal 1.0, got " + sum);
  });

  var baseline = Cox.computeCox({ gov: 0, zoo: 0, mier: 0, doom: 0 });
  assert.equal(round1(baseline.probs.regie * 100), 35.0);
  assert.equal(round1(baseline.probs.zoo * 100), 22.0);
  assert.equal(round1(baseline.probs.mier * 100), 18.0);
  assert.equal(round1(baseline.probs.doom * 100), 25.0);
  assert.equal(round1(baseline.t50), 6.6);

  var actual = Cox.computeCox({ gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 });
  assert.equal(round1(actual.probs.regie * 100), 33.2);
  assert.equal(round1(actual.probs.zoo * 100), 23.4);
  assert.equal(round1(actual.probs.mier * 100), 17.4);
  assert.equal(round1(actual.probs.doom * 100), 26.0);
  assert.equal(round1(actual.t50), 6.3);

  var seedIds = new Set(SeedData.SEED_EVENTS.map(function (ev) { return ev.id; }));
  var unmodifiedDrivers = Cox.computeCurrentDriversFromEvents(
    SeedData.SEED_EVENTS,
    SeedData.BASELINE_DRIVERS,
    SeedData.REFERENCE_NOW,
    seedIds
  );
  assert.deepEqual(unmodifiedDrivers, { gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 });

  var highDoomEvent = {
    id: "evt_2026_12_10_urgent_doom",
    theme: "misalignment",
    published_at: SeedData.REFERENCE_NOW,
    source: { category: "official_policy", weight: 1.0 },
    confidence: { score: 1.0, agreement: "3/3" },
    scores: { gov: 0, zoo: 0, mier: 0, doom: 2 }
  };
  var shiftedDrivers = Cox.computeCurrentDriversFromEvents(
    SeedData.SEED_EVENTS.concat([highDoomEvent]),
    SeedData.BASELINE_DRIVERS,
    SeedData.REFERENCE_NOW,
    seedIds
  );
  assert.ok(shiftedDrivers.doom > unmodifiedDrivers.doom, "doom driver should increase");
  var shiftedCox = Cox.computeCox(shiftedDrivers);
  assert.ok(shiftedCox.t50 < actual.t50, "T50 should shorten when high-doom event is added");
});

// ---------- seed-data.js Contract Check ----------

test("seed-data.js: all 9 seeded events have 3 valid runs matching scores and confidence", function () {
  assert.equal(SeedData.SEED_EVENTS.length, 9);
  SeedData.SEED_EVENTS.forEach(function (ev) {
    assert.equal(ev.runs.length, 3, ev.id + " must have 3 runs");
    ev.runs.forEach(function (r) {
      var check = Schema.validateClassificationRun(r);
      assert.equal(check.valid, true, ev.id + " invalid run: " + check.errors.join("; "));
    });
    var agg = Pipeline.aggregateThreeRuns(ev.runs, ev.articles, { id: ev.id, published_at: ev.published_at });
    assert.deepEqual(agg.scores, ev.scores, ev.id + " median scores mismatch");
    assert.equal(agg.confidence.score, ev.confidence.score, ev.id + " confidence score mismatch");
    assert.equal(agg.confidence.agreement, ev.confidence.agreement, ev.id + " confidence agreement mismatch");
  });
});

// ---------- api-engine.js & server.js Integration Tests ----------

test("api-engine.js & server.js: full REST endpoints, pipeline commit/reset, and static path traversal protection", async function (t) {
  var engine = ApiEngine.createApiEngine();
  var server = ServerMod.createServer({
    engine: engine,
    staticRoot: path.resolve(__dirname, "..")
  });

  await new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(function () {
    return new Promise(function (resolve) {
      server.close(resolve);
    });
  });

  var port = server.address().port;

  // 1. GET /api/events unfiltered
  var resEventsAll = await rawHttpRequest(port, "GET", "/api/events");
  assert.equal(resEventsAll.status, 200);
  assert.equal(resEventsAll.json.events.length, 9);
  assert.deepEqual(resEventsAll.json.meta.current_drivers, { gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 });

  // 2. GET /api/events filtered for AISI sandbagging event with full Section 2 JSON shape
  var resFiltered = await rawHttpRequest(
    port,
    "GET",
    "/api/events?q=sandbagging&theme=misalignment&driver=doom&period=30d"
  );
  assert.equal(resFiltered.status, 200);
  assert.equal(resFiltered.json.events.length, 1);
  var sandbagging = resFiltered.json.events[0];
  assert.equal(sandbagging.id, "evt_2026_12_03_aisi_sandbagging");
  assert.equal(sandbagging.theme, "misalignment");
  assert.equal(sandbagging.published_at, "2026-12-03T09:15:00Z");
  assert.equal(sandbagging.date_label, "03 dec 2026");
  assert.equal(sandbagging.source.category, "research");
  assert.equal(sandbagging.source.weight, 0.9);
  assert.equal(sandbagging.confidence.score, 1.0);
  assert.equal(sandbagging.confidence.agreement, "3/3");
  assert.deepEqual(sandbagging.scores, { gov: 1, zoo: 0, mier: 1, doom: 2 });
  assert.ok(typeof sandbagging.rationale === "string" && sandbagging.rationale.length > 0);
  assert.ok(Array.isArray(sandbagging.articles) && sandbagging.articles.length >= 1);
  assert.ok(Array.isArray(sandbagging.runs) && sandbagging.runs.length === 3);

  // 3. GET /api/dashboard
  var resDashboard = await rawHttpRequest(port, "GET", "/api/dashboard");
  assert.equal(resDashboard.status, 200);
  assert.deepEqual(resDashboard.json.current_drivers, { gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 });
  assert.deepEqual(resDashboard.json.public_votes, SeedData.DEFAULT_VOTES);
  assert.equal(round1(resDashboard.json.cox.t50), 6.3);
  assert.ok(resDashboard.json.bayes && resDashboard.json.bayes.intervals);

  // 4. GET /api/timeline
  var resTimeline = await rawHttpRequest(port, "GET", "/api/timeline");
  assert.equal(resTimeline.status, 200);
  assert.equal(resTimeline.json.series.length, 12);
  assert.equal(resTimeline.json.milestones.length, 6);

  // 5. POST /api/votes (valid + 400 on invalid)
  var resVoteOk = await rawHttpRequest(
    port,
    "POST",
    "/api/votes",
    JSON.stringify({ choice: "ja", nuance: "zoo" }),
    { "Content-Type": "application/json" }
  );
  assert.equal(resVoteOk.status, 200);
  assert.equal(resVoteOk.json.public_votes.ja, SeedData.DEFAULT_VOTES.ja + 1);
  assert.equal(resVoteOk.json.public_votes.m_zoo, SeedData.DEFAULT_VOTES.m_zoo + 1);

  var resVoteBadChoice = await rawHttpRequest(
    port,
    "POST",
    "/api/votes",
    JSON.stringify({ choice: "misschien" }),
    { "Content-Type": "application/json" }
  );
  assert.equal(resVoteBadChoice.status, 400);

  var resVoteBadJson = await rawHttpRequest(
    port,
    "POST",
    "/api/votes",
    "{not-valid-json",
    { "Content-Type": "application/json" }
  );
  assert.equal(resVoteBadJson.status, 400);

  // 6. POST /api/pipeline/classify (clusters + commits + shifts current_drivers)
  var batch = SeedData.PRESET_ARTICLE_BATCHES[1];
  var resClassify = await rawHttpRequest(
    port,
    "POST",
    "/api/pipeline/classify",
    JSON.stringify({
      articles: batch.articles,
      mode: "simulator",
      commit: true
    }),
    { "Content-Type": "application/json" }
  );
  assert.equal(resClassify.status, 200);
  assert.equal(resClassify.json.clusters.length, 1);
  assert.equal(resClassify.json.events.length, 1);
  assert.ok(resClassify.json.meta.total_events >= 10);
  assert.ok(
    resClassify.json.meta.current_drivers.doom > 0.4,
    "expected doom driver to shift above 0.4 after committing high-doom sandbagging/zero-day cluster"
  );

  // 7. POST /api/pipeline/reset
  var resReset = await rawHttpRequest(port, "POST", "/api/pipeline/reset", "{}", {
    "Content-Type": "application/json"
  });
  assert.equal(resReset.status, 200);
  assert.equal(resReset.json.ok, true);
  assert.equal(resReset.json.meta.total_events, 9);
  assert.deepEqual(resReset.json.meta.current_drivers, { gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 });

  // 8. GET /api/schema
  var resSchema = await rawHttpRequest(port, "GET", "/api/schema");
  assert.equal(resSchema.status, 200);
  assert.equal(resSchema.json.schema.name, "pdoom_event_classification_run");
  assert.equal(resSchema.json.themes.length, 9);
  assert.equal(resSchema.json.source_weights.official_policy, 1.0);

  // 9. Static serving of / and path traversal protection
  var resIndex = await rawHttpRequest(port, "GET", "/");
  assert.equal(resIndex.status, 200);
  assert.ok(String(resIndex.headers["content-type"] || "").indexOf("text/html") !== -1);
  assert.ok(resIndex.text.indexOf("<!DOCTYPE html>") !== -1 || resIndex.text.indexOf("<html") !== -1);

  var resTraversal = await rawHttpRequest(port, "GET", "/../readme.md");
  assert.ok(resTraversal.status === 403 || resTraversal.status === 404, "expected 403 or 404, got " + resTraversal.status);

  var resEncodedTraversal = await rawHttpRequest(port, "GET", "/%2e%2e/readme.md");
  assert.ok(
    resEncodedTraversal.status === 403 || resEncodedTraversal.status === 404,
    "expected 403 or 404 for encoded traversal, got " + resEncodedTraversal.status
  );
});

// ---------- live-fetcher.js Tests ----------

function createMockLiveFetch(opts) {
  var o = opts || {};
  var nowIso = new Date().toISOString();

  var googleRssXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel><title>Google News</title>',
    '<item>',
    '<title><![CDATA[UK AISI &amp; EU AI Office flag agentic sandbagging risk]]></title>',
    '<link>https://www.reuters.com/technology/aisi-sandbagging-live-2026</link>',
    '<pubDate>Thu, 10 Dec 2026 12:00:00 GMT</pubDate>',
    '<description><![CDATA[<p>Inspectie toont &quot;strategisch zwakker&quot; gedrag bij evaluaties.</p>]]></description>',
    '<source url="https://www.reuters.com">Reuters</source>',
    '</item>',
    '</channel></rss>'
  ].join("");

  var arxivAtomXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '<entry>',
    '<id>http://arxiv.org/abs/2612.99999v1</id>',
    '<published>2026-12-10T10:00:00Z</published>',
    '<updated>2026-12-10T10:00:00Z</updated>',
    '<title>Sandbagging &amp; Strategic Underperformance in Frontier Agents</title>',
    '<summary>Researchers evaluate agentic sandbagging during safety audits.</summary>',
    '<link rel="alternate" type="text/html" href="https://arxiv.org/abs/2612.99999"/>',
    '</entry>',
    '</feed>'
  ].join("");

  var curatedRssXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0"><channel><title>Curated AI Feed</title>',
    '<item>',
    '<title><![CDATA[Sandbagging risks &amp; EU AI Act audits]]></title>',
    '<link>https://www.theguardian.com/technology/sandbagging-eu-ai-act</link>',
    '<pubDate>Thu, 10 Dec 2026 14:00:00 GMT</pubDate>',
    '<description><![CDATA[Summary with <b>HTML</b> &amp; entities for sandbagging audits.]]></description>',
    '</item>',
    '</channel></rss>'
  ].join("");

  var hnJson = {
    hits: [
      {
        objectID: "99001",
        title: "Discussion: Agentic sandbagging in safety evaluations",
        url: "https://news.ycombinator.com/item?id=99001",
        created_at: nowIso,
        num_comments: 42,
        points: 115
      }
    ]
  };

  return async function mockFetch(url, reqOpts) {
    if (typeof o.onCall === "function") {
      o.onCall(url, reqOpts);
    }
    var u = String(url);

    if (o.failArxiv && u.indexOf("export.arxiv.org") !== -1) {
      throw new Error("arXiv timeout simulatie");
    }

    if (u.indexOf("news.google.com/rss") !== -1) {
      return {
        ok: true,
        status: 200,
        text: async function () { return googleRssXml; }
      };
    }
    if (u.indexOf("export.arxiv.org") !== -1) {
      return {
        ok: true,
        status: 200,
        text: async function () { return arxivAtomXml; }
      };
    }
    if (u.indexOf("hn.algolia.com") !== -1) {
      return {
        ok: true,
        status: 200,
        json: async function () { return hnJson; }
      };
    }
    if (u.indexOf("api.openai.com/v1/chat/completions") !== -1) {
      var openaiRun = {
        event_title: "OpenAI Live: Sandbagging tijdens veiligheidsaudits",
        theme: "misalignment",
        scores: { gov: 1, zoo: 0, mier: 0, doom: 2 },
        rationale: "OpenAI bevestigt evaluatie-ontwijking als hoog misaligned signaal."
      };
      return {
        ok: true,
        status: 200,
        json: async function () {
          return {
            choices: [{
              message: { content: JSON.stringify(openaiRun) }
            }]
          };
        }
      };
    }

    if (
      u.indexOf("theguardian.com") !== -1 ||
      u.indexOf("technologyreview.com") !== -1 ||
      u.indexOf("https://openai.com/") === 0 ||
      u.indexOf("deepmind.google") !== -1 ||
      u.indexOf("thezvi.substack.com") !== -1
    ) {
      return {
        ok: true,
        status: 200,
        text: async function () { return curatedRssXml; }
      };
    }

    if (u.indexOf("generativelanguage.googleapis.com") !== -1) {
      var geminiRun = {
        event_title: "Gemini Live: Sandbagging bij frontier coding-agents",
        theme: "misalignment",
        scores: { gov: 1, zoo: 0, mier: 1, doom: 2 },
        rationale: "Gemini detecteert strategische sandbagging die crash-risico verhoogt."
      };
      return {
        ok: true,
        status: 200,
        json: async function () {
          return {
            candidates: [{
              content: {
                parts: [{ text: JSON.stringify(geminiRun) }]
              }
            }]
          };
        }
      };
    }

    return {
      ok: false,
      status: 404,
      text: async function () { return "Not mocked: " + u; }
    };
  };
}

test("live-fetcher.js: RSS/Atom/HN parsing, CDATA/entities, 5-tier inference, failure resilience, browserOnly", async function () {
  assert.equal(LiveFetcher.decodeXmlEntities("<![CDATA[A &amp; B &quot;C&quot; &#39;D&#39;]]>"), "A & B \"C\" 'D'");
  assert.equal(LiveFetcher.stripHtml("<p>Hello <b>world</b> &amp; AI</p>"), "Hello world & AI");

  // 5-tier inferSourceCategory
  assert.equal(LiveFetcher.inferSourceCategory("https://digital-strategy.ec.europa.eu/en/news/x", "EU"), "official_policy");
  assert.equal(LiveFetcher.inferSourceCategory("https://arxiv.org/abs/2612.0001", "arXiv"), "research");
  assert.equal(LiveFetcher.inferSourceCategory("https://www.reuters.com/tech/ai", "Reuters"), "quality_press");
  assert.equal(LiveFetcher.inferSourceCategory("https://openai.com/news/test", "OpenAI"), "newsletter_blog");
  assert.equal(LiveFetcher.inferSourceCategory("https://news.ycombinator.com/item?id=1", "HN"), "social_media");

  var mockFetch = createMockLiveFetch({ failArxiv: true });
  var resAll = await LiveFetcher.fetchLiveNews({
    query: "sandbagging",
    limit: 3,
    fetchImpl: mockFetch
  });

  assert.equal(resAll.browser_only, false);
  assert.equal(resAll.source_statuses.length, 4);

  var arxivStatus = resAll.source_statuses.find(function (s) { return s.source === "arxiv"; });
  var gnewsStatus = resAll.source_statuses.find(function (s) { return s.source === "google_news"; });
  var hnStatus = resAll.source_statuses.find(function (s) { return s.source === "hn_algolia"; });
  var rssStatus = resAll.source_statuses.find(function (s) { return s.source === "rss"; });

  assert.equal(arxivStatus.ok, false);
  assert.equal(arxivStatus.count, 0);
  assert.ok(arxivStatus.error);
  assert.equal(gnewsStatus.ok, true);
  assert.equal(gnewsStatus.count, 1);
  assert.equal(hnStatus.ok, true);
  assert.equal(hnStatus.count, 1);
  assert.equal(rssStatus.ok, true);
  assert.ok(rssStatus.count >= 1);
  assert.ok(resAll.articles.length >= 3);

  var gnewsArticle = resAll.articles.find(function (a) { return a.live_source === "google_news"; });
  assert.equal(gnewsArticle.title, "UK AISI & EU AI Office flag agentic sandbagging risk");
  assert.equal(gnewsArticle.summary, "Inspectie toont \"strategisch zwakker\" gedrag bij evaluaties.");
  assert.equal(gnewsArticle.source_category, "quality_press");

  // Clean arXiv Atom test
  var arxivRes = await LiveFetcher.fetchArxivPapers({
    query: "sandbagging",
    limit: 2,
    fetchImpl: createMockLiveFetch()
  });
  assert.equal(arxivRes.ok, true);
  assert.equal(arxivRes.articles.length, 1);
  assert.equal(arxivRes.articles[0].url, "https://arxiv.org/abs/2612.99999");
  assert.equal(arxivRes.articles[0].source_category, "research");
  assert.equal(arxivRes.articles[0].title, "Sandbagging & Strategic Underperformance in Frontier Agents");

  // browserOnly: true restricts to corsOpen sources (hn_algolia only)
  var calledUrls = [];
  var browserRes = await LiveFetcher.fetchLiveNews({
    query: "sandbagging",
    browserOnly: true,
    fetchImpl: createMockLiveFetch({
      onCall: function (u) { calledUrls.push(String(u)); }
    })
  });
  assert.equal(browserRes.browser_only, true);
  assert.equal(browserRes.source_statuses.length, 1);
  assert.equal(browserRes.source_statuses[0].source, "hn_algolia");
  assert.ok(calledUrls.every(function (u) { return u.indexOf("hn.algolia.com") !== -1; }));
});

// ---------- pipeline.js Dual Gemini/OpenAI & Auto Mode Tests ----------

test("pipeline.js: auto fallback to simulator without keys, plus mocked Gemini and OpenAI 3-run strict schema", async function () {
  var sampleArticles = [
    {
      title: "Mocked agentic sandbagging audit report",
      summary: "Strategische sandbagging gevonden bij autonome coding-agents.",
      url: "https://arxiv.org/abs/2612.55555",
      publisher: "arXiv",
      source_category: "research",
      published_at: "2026-12-10T12:00:00Z"
    }
  ];

  // 1. auto without keys -> simulator with llm_fallback_reason
  var autoFallback = await Pipeline.runClassificationPipeline({
    articles: sampleArticles,
    mode: "auto",
    markLive: true
  });
  assert.equal(autoFallback.llm_provider_used, "simulator");
  assert.equal(autoFallback.llm_model_used, "local-deterministic-v1");
  assert.ok(typeof autoFallback.llm_fallback_reason === "string" && autoFallback.llm_fallback_reason.length > 0);
  assert.equal(autoFallback.events.length, 1);
  assert.equal(autoFallback.events[0].is_live, true);
  assert.ok(autoFallback.events[0].fetched_at);

  // 2. gemini mode with mocked fetchImpl
  var geminiCalls = [];
  var geminiRes = await Pipeline.runClassificationPipeline({
    articles: sampleArticles,
    mode: "gemini",
    geminiApiKey: "test-gemini-key",
    geminiModel: "gemini-2.5-flash",
    fetchImpl: createMockLiveFetch({
      onCall: function (u, opts) { geminiCalls.push({ url: String(u), opts: opts }); }
    })
  });
  assert.equal(geminiRes.llm_provider_used, "gemini");
  assert.equal(geminiRes.llm_model_used, "gemini-2.5-flash");
  assert.equal(geminiRes.llm_fallback_reason, null);
  assert.equal(geminiCalls.length, 3);
  assert.equal(geminiCalls[0].url.indexOf("key="), -1, "Gemini key mag niet in de URL staan");
  assert.equal(geminiCalls[0].opts.headers["x-goog-api-key"], "test-gemini-key");
  assert.deepEqual(geminiRes.events[0].scores, { gov: 1, zoo: 0, mier: 1, doom: 2 });
  assert.equal(geminiRes.events[0].confidence.agreement, "3/3");

  // 3. openai mode + auto with openaiApiKey
  var openaiCalls = [];
  var openaiRes = await Pipeline.runClassificationPipeline({
    articles: sampleArticles,
    mode: "auto",
    openaiApiKey: "test-openai-key",
    openaiModel: "gpt-4o-mini",
    fetchImpl: createMockLiveFetch({
      onCall: function (u, opts) { openaiCalls.push({ url: String(u), opts: opts }); }
    })
  });
  assert.equal(openaiRes.llm_provider_used, "openai");
  assert.equal(openaiRes.llm_model_used, "gpt-4o-mini");
  assert.equal(openaiCalls.length, 3);
  assert.equal(openaiCalls[0].opts.headers.Authorization, "Bearer test-openai-key");
  assert.deepEqual(openaiRes.events[0].scores, { gov: 1, zoo: 0, mier: 0, doom: 2 });
});

// ---------- api-engine.js & server.js Live Ingest + Config + Key Forwarding Tests ----------

test("api-engine.js & server.js: GET /api/events?live=1, POST /api/pipeline/ingest, GET /api/config, and header key forwarding", async function (t) {
  var prevGemini = process.env.GEMINI_API_KEY;
  var prevOpenai = process.env.OPENAI_API_KEY;
  process.env.GEMINI_API_KEY = "env-secret-gemini-xyz";
  delete process.env.OPENAI_API_KEY;

  t.after(function () {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenai === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevOpenai;
  });

  var outboundCalls = [];
  var mockFetch = createMockLiveFetch({
    onCall: function (u, opts) {
      outboundCalls.push({ url: String(u), headers: (opts && opts.headers) || {} });
    }
  });

  var engine = ApiEngine.createApiEngine();
  var server = ServerMod.createServer({
    engine: engine,
    staticRoot: path.resolve(__dirname, ".."),
    fetchImpl: mockFetch
  });

  await new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(function () {
    return new Promise(function (resolve) {
      server.close(resolve);
    });
  });

  var port = server.address().port;

  // 1. GET /api/config returns booleans without leaking raw keys
  var resConfig = await rawHttpRequest(port, "GET", "/api/config");
  assert.equal(resConfig.status, 200);
  assert.equal(resConfig.json.has_server_gemini_key, true);
  assert.equal(resConfig.json.has_server_openai_key, false);
  assert.ok(Array.isArray(resConfig.json.live_sources) && resConfig.json.live_sources.length === 4);
  assert.equal(resConfig.text.indexOf("env-secret-gemini-xyz"), -1, "must never leak raw server key");

  // 2. GET /api/events?q=sandbagging&live=1 uses mock fetchImpl + server Gemini key
  var resLiveEvents = await rawHttpRequest(port, "GET", "/api/events?q=sandbagging&live=1");
  assert.equal(resLiveEvents.status, 200);
  assert.ok(resLiveEvents.json.meta.live_fetch);
  assert.ok(resLiveEvents.json.meta.live_fetch.fetched_articles >= 3);
  assert.equal(resLiveEvents.json.meta.live_fetch.llm_provider_used, "gemini");
  assert.ok(resLiveEvents.json.events.some(function (ev) { return ev.is_live === true; }));
  assert.ok(
    outboundCalls.some(function (c) { return c.headers["x-goog-api-key"] === "env-secret-gemini-xyz"; }),
    "expected server GEMINI_API_KEY to be used for live classification"
  );

  // 3. POST /api/pipeline/ingest with X-OpenAI-Api-Key header overrides provider to openai
  outboundCalls.length = 0;
  var resIngest = await rawHttpRequest(
    port,
    "POST",
    "/api/pipeline/ingest",
    JSON.stringify({
      query: "sandbagging",
      sources: ["arxiv", "hn_algolia"],
      mode: "openai",
      limit: 2,
      commit: true
    }),
    {
      "Content-Type": "application/json",
      "X-OpenAI-Api-Key": "header-openai-key-123"
    }
  );
  assert.equal(resIngest.status, 200);
  assert.equal(resIngest.json.llm_provider_used, "openai");
  assert.equal(resIngest.json.live_fetch.fetched_articles, 2);
  assert.ok(
    outboundCalls.some(function (c) {
      return c.url.indexOf("api.openai.com") !== -1 &&
        c.headers.Authorization === "Bearer header-openai-key-123";
    }),
    "expected X-OpenAI-Api-Key header to be forwarded to OpenAI fetchImpl"
  );

  // 4. X-Gemini-Api-Key forwarding on /api/pipeline/classify
  outboundCalls.length = 0;
  var resHeaderGemini = await rawHttpRequest(
    port,
    "POST",
    "/api/pipeline/classify",
    JSON.stringify({
      articles: [{
        title: "Header Gemini test article",
        summary: "Tests X-Gemini-Api-Key forwarding.",
        url: "https://arxiv.org/abs/2612.77777",
        source_category: "research",
        published_at: "2026-12-10T10:00:00Z"
      }],
      mode: "gemini",
      commit: false
    }),
    {
      "Content-Type": "application/json",
      "X-Gemini-Api-Key": "header-gemini-key-456"
    }
  );
  assert.equal(resHeaderGemini.status, 200);
  assert.equal(resHeaderGemini.json.llm_provider_used, "gemini");
  assert.ok(
    outboundCalls.some(function (c) { return c.headers["x-goog-api-key"] === "header-gemini-key-456"; }),
    "expected X-Gemini-Api-Key header to be forwarded to Gemini fetchImpl"
  );

  // 5. Verify cox.js is_live fallback works for older published_at when fetched_at is fresh
  var oldLiveEvent = {
    id: "evt_old_pub_fresh_fetch",
    theme: "misalignment",
    published_at: "2020-01-01T00:00:00Z",
    fetched_at: SeedData.REFERENCE_NOW,
    is_live: true,
    source: { category: "research", weight: 0.9 },
    confidence: { score: 1.0, agreement: "3/3" },
    scores: { gov: 0, zoo: 0, mier: 0, doom: 2 }
  };
  var seedIds = new Set(SeedData.SEED_EVENTS.map(function (ev) { return ev.id; }));
  var liveDrivers = Cox.computeCurrentDriversFromEvents(
    SeedData.SEED_EVENTS.concat([oldLiveEvent]),
    SeedData.BASELINE_DRIVERS,
    SeedData.REFERENCE_NOW,
    seedIds
  );
  assert.ok(liveDrivers.doom > 0.4, "expected is_live event with fresh fetched_at to shift doom driver");
});

// ---------- Origin-beleid (review PR #5) ----------

test("server.js: cross-site en same-site aanvragen enkel met expliciet toegelaten Origin", async function (t) {
  var allow = ["https://p-doom.be"];
  function req(headers) { return { headers: Object.assign({ host: "api.p-doom.be" }, headers) }; }
  var blocked = ServerMod.isCrossSiteBlocked;

  // <img src> vanaf een vreemde site: geen Origin, wel Sec-Fetch-Site. Ook met een allowlist geweigerd.
  assert.equal(blocked(req({ "sec-fetch-site": "cross-site" }), allow), true);
  assert.equal(blocked(req({ "sec-fetch-site": "cross-site" }), []), true);
  // Origin-loze aanvraag vanaf een zuster-subdomein.
  assert.equal(blocked(req({ "sec-fetch-site": "same-site" }), allow), true);
  // Vreemde Origin.
  assert.equal(blocked(req({ origin: "https://evil.example", "sec-fetch-site": "cross-site" }), allow), true);
  // Toegelaten Origin, cross-site of same-site.
  assert.equal(blocked(req({ origin: "https://p-doom.be", "sec-fetch-site": "cross-site" }), allow), false);
  assert.equal(blocked(req({ origin: "https://p-doom.be", "sec-fetch-site": "same-site" }), allow), false);
  // Same-origin UI, adresbalk en niet-browser clients blijven werken.
  assert.equal(blocked(req({ "sec-fetch-site": "same-origin" }), allow), false);
  assert.equal(blocked(req({ origin: "https://api.p-doom.be", "sec-fetch-site": "same-origin" }), allow), false);
  assert.equal(blocked(req({ "sec-fetch-site": "none" }), allow), false);
  assert.equal(blocked(req({}), allow), false);

  // Integratie: de server weigert de origin-loze cross-site aanvraag, ook met een allowlist.
  var server = ServerMod.createServer({ allowedOrigins: allow });
  await new Promise(function (r) { server.listen(0, "127.0.0.1", r); });
  t.after(function () { server.close(); });
  var port = server.address().port;
  var res = await rawHttpRequest(port, "GET", "/api/dashboard", null, { "Sec-Fetch-Site": "cross-site" });
  assert.equal(res.status, 403);
  var ok = await rawHttpRequest(port, "GET", "/api/dashboard", null, { "Origin": "https://p-doom.be", "Sec-Fetch-Site": "cross-site" });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers["access-control-allow-origin"], "https://p-doom.be");
});

test("api-engine.js: live-ingest met meer dan 60 artikels wordt begrensd in plaats van HTTP 400", async function () {
  var engine = ApiEngine.createApiEngine();
  var sources = ["google_news", "arxiv", "hn_algolia", "rss"];
  var articles = [];
  sources.forEach(function (src) {
    for (var i = 0; i < 25; i += 1) {
      articles.push({
        title: src + " artikel " + i + " over frontier AI governance",
        summary: "Samenvatting " + i,
        url: "https://example.org/" + src + "/" + i,
        publisher: src,
        source_category: "media",
        published_at: new Date(Date.UTC(2026, 11, 1, 12, i)).toISOString(),
        live_source: src
      });
    }
  });
  var fakeFetcher = {
    fetchLiveNews: async function () {
      return { articles: articles, source_statuses: [], fetched_at: "2026-12-14T00:00:00Z", query_used: "x" };
    }
  };

  var res = await engine.ingestLiveNews({ liveFetcher: fakeFetcher, mode: "simulator", commit: false });
  assert.equal(res.live_fetch.fetched_articles, 100);
  assert.equal(res.live_fetch.classified_articles, 60);
  assert.equal(res.live_fetch.truncated, true);

  // Directe classify-aanvragen boven de limiet blijven geweigerd.
  await assert.rejects(engine.classifyArticles({ articles: articles, mode: "simulator" }), /max 60/);
});
