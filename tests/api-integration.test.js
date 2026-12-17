import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/server/index.js";
import { PRESET_ARTICLE_BATCHES } from "../src/server/db/seed-data.js";
import { TEAM_MEMBERS } from "../src/client/data/team.js";
import { injectSpaSeo, resolveSpaSeo } from "../src/server/routes/seo.js";

const PURPLE_HEX_RE = /#(800080|7c3aed|8b5cf6|9333ea|a855f7|6d28d9|5b21b6|4c1d95|c084fc|d8b4fe|a78bfa|7e22ce|6b21a8|581c87|9d4edd|7b2cbf)/i;

test("p-doom.be HTTP API, Voting, Open Graph Share, and Admin integration suite", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pdoom-api-test-"));
  const tempDbPath = path.join(tmpDir, "pdoom-test.sqlite");
  const adminPassword = "test-admin-secret-2026";

  const instance = createApp({
    dbPath: tempDbPath,
    config: {
      adminPassword,
      sessionSecret: "test-session-secret-2026",
      geminiApiKey: "",
      openaiApiKey: "",
      anthropicApiKey: "",
      meilisearchUrl: "",
      schedulerEnabled: false
    },
    enableScheduler: false
  });

  const server = await new Promise((resolve) => {
    const srv = instance.app.listen(0, "127.0.0.1", () => resolve(srv));
  });
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    instance.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function requestJson(urlPath, opts = {}) {
    const res = await fetch(`${baseUrl}${urlPath}`, opts);
    const data = await res.json();
    return { res, data };
  }

  await t.test("GET public endpoints (/health, /dashboard, /events, /events/:slug, /timeline, /benchmarks, /motorkap)", async () => {
    const health = await requestJson("/api/v1/health");
    assert.equal(health.res.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.searchMode, "hybrid-sqlite");

    const dash = await requestJson("/api/v1/dashboard?group=algemeen");
    assert.equal(dash.res.status, 200);
    assert.equal(dash.data.group.slug, "algemeen");
    const sum =
      dash.data.bayes.probs.regie +
      dash.data.bayes.probs.zoo +
      dash.data.bayes.probs.mier +
      dash.data.bayes.probs.doom;
    assert.ok(Math.abs(sum - 1.0) <= 1e-9);
    assert.ok(dash.data.themes.length === 9);

    const search = await requestJson("/api/v1/events?q=gouden+kooi");
    assert.equal(search.res.status, 200);
    assert.ok(search.data.total >= 1);
    assert.equal(search.data.items[0].slug, "evt_2026_12_06_vie_mccoy_p_zoo");

    const detail = await requestJson("/api/v1/events/evt_2026_12_06_vie_mccoy_p_zoo");
    assert.equal(detail.res.status, 200);
    assert.equal(detail.data.event.slug, "evt_2026_12_06_vie_mccoy_p_zoo");
    assert.equal(detail.data.assessments.length, 3);
    assert.ok(detail.data.articles.length >= 1);

    const timeline = await requestJson("/api/v1/timeline?range=all");
    assert.equal(timeline.res.status, 200);
    assert.ok(timeline.data.snapshots.length >= 12);
    assert.ok(timeline.data.milestones.length >= 10);

    const benchmarks = await requestJson("/api/v1/benchmarks");
    assert.equal(benchmarks.res.status, 200);
    assert.ok(benchmarks.data.benchmarks.length >= 4);
    assert.equal(benchmarks.data.calibration.totalItems, 180);

    const motorkap = await requestJson("/api/v1/motorkap?group=algemeen&mode=news");
    assert.equal(motorkap.res.status, 200);
    assert.equal(motorkap.data.mode, "news");
    assert.equal(motorkap.data.hills.length, 9);
    assert.ok(motorkap.data.beacons.length >= 9);
    assert.equal(motorkap.data.beacons[0].runs.length, 3);
  });

  await t.test("POST /api/v1/votes normal vote, 10-minute overwrite, honeypot rejection, and group creation", async () => {
    const voterHash = "vt_integration_voter_001";

    // Normal vote
    const first = await requestJson("/api/v1/votes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pdoom-Voter-Hash": voterHash
      },
      body: JSON.stringify({
        groupSlug: "algemeen",
        vote: "ja",
        topThemeId: "misalignment"
      })
    });
    assert.equal(first.res.status, 201);
    assert.equal(first.data.ok, true);
    assert.equal(first.data.edited, false);
    assert.equal(first.data.record.vote, "ja");
    const totalAfterFirst = first.data.votes.total;

    // 10-minute overwrite (same voterHash -> edited: true, total unchanged)
    const overwrite = await requestJson("/api/v1/votes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Pdoom-Voter-Hash": voterHash
      },
      body: JSON.stringify({
        groupSlug: "algemeen",
        vote: "nee",
        survivalScenario: "zoo",
        topThemeId: "takeover"
      })
    });
    assert.equal(overwrite.res.status, 200);
    assert.equal(overwrite.data.ok, true);
    assert.equal(overwrite.data.edited, true);
    assert.equal(overwrite.data.record.vote, "nee");
    assert.equal(overwrite.data.record.survivalScenario, "zoo");
    assert.equal(overwrite.data.votes.total, totalAfterFirst);

    // Honeypot rejection -> 422
    const botVote = await requestJson("/api/v1/votes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        groupSlug: "algemeen",
        vote: "ja",
        honeypot: "http://spam-bot.example"
      })
    });
    assert.equal(botVote.res.status, 422);
    assert.equal(botVote.data.code, "HONEYPOT");

    // Group creation
    const groupRes = await requestJson("/api/v1/votes/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Testklas SyntraPXL 2026",
        priorN0Override: 30
      })
    });
    assert.equal(groupRes.res.status, 201);
    assert.equal(groupRes.data.ok, true);
    assert.equal(groupRes.data.group.slug, "testklas-syntrapxl-2026");
    assert.equal(groupRes.data.group.prior_n0, 30);
  });

  await t.test("GET /share/ja, /share/ja/og.png, and /share/ja/og.svg return valid OG HTML, 1200x630 PNG, and SVG", async () => {
    const crawlerRes = await fetch(`${baseUrl}/share/ja?nuance=zoo&group=algemeen`, {
      headers: { "User-Agent": "facebookexternalhit/1.1" }
    });
    assert.equal(crawlerRes.status, 200);
    assert.match(crawlerRes.headers.get("content-type") || "", /text\/html/i);
    const crawlerHtml = await crawlerRes.text();
    assert.match(crawlerHtml, /<meta property="og:title" content="[^"]+"/i);
    assert.match(crawlerHtml, /<meta property="og:image" content="[^"]+\/share\/ja\/og\.png\?group=algemeen"/i);
    assert.match(crawlerHtml, /<meta property="og:image:type" content="image\/png"/i);
    assert.ok(!/http-equiv="refresh"/i.test(crawlerHtml), "Social crawlers must not receive meta refresh redirect");
    assert.ok(!/\u2014/.test(crawlerHtml), "Share HTML must not contain em dashes");
    assert.ok(!PURPLE_HEX_RE.test(crawlerHtml), "Share HTML must not contain purple hex codes");

    const browserRes = await fetch(`${baseUrl}/share/ja?group=algemeen`, {
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    assert.equal(browserRes.status, 200);
    const browserHtml = await browserRes.text();
    assert.match(browserHtml, /<meta http-equiv="refresh" content="0;url=\/stem\/algemeen"/i);

    const pngRes = await fetch(`${baseUrl}/share/ja/og.png?group=algemeen`);
    assert.equal(pngRes.status, 200);
    assert.match(pngRes.headers.get("content-type") || "", /image\/png/i);
    const pngBuf = Buffer.from(await pngRes.arrayBuffer());
    assert.deepEqual(pngBuf.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    assert.equal(pngBuf.readUInt32BE(16), 1200);
    assert.equal(pngBuf.readUInt32BE(20), 630);

    const svgRes = await fetch(`${baseUrl}/share/ja/og.svg?group=algemeen`);
    assert.equal(svgRes.status, 200);
    assert.match(svgRes.headers.get("content-type") || "", /image\/svg\+xml/i);
    const svg = await svgRes.text();
    assert.match(svg, /width="1200" height="630"/);
    assert.match(svg, /viewBox="0 0 1200 630"/);
    assert.ok(!/\u2014/.test(svg), "OG SVG must not contain em dashes");
    assert.ok(!PURPLE_HEX_RE.test(svg), "OG SVG must not contain purple hex codes");
  });

  await t.test("/api/v1/admin/* auth guard, session login, milestones CRUD, event override, and pipeline run", async () => {
    // 1. Unauthorized check
    const unauth = await requestJson("/api/v1/admin/overview");
    assert.equal(unauth.res.status, 401);

    // 2. Login with ADMIN_PASSWORD
    const loginRes = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: adminPassword })
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get("set-cookie") || "";
    assert.match(setCookie, /pdoom_admin_session=/);
    const sessionCookie = setCookie.split(";")[0];

    const authHeaders = {
      "Content-Type": "application/json",
      Cookie: sessionCookie
    };

    // 2.5 Authenticated overview includes sorted articles joined with event metadata
    const overviewRes = await requestJson("/api/v1/admin/overview", { headers: authHeaders });
    assert.equal(overviewRes.res.status, 200);
    assert.ok(Array.isArray(overviewRes.data.articles) && overviewRes.data.articles.length > 0);
    assert.ok(overviewRes.data.articles[0].canonical_url);
    assert.ok(overviewRes.data.articles[0].event_slug);

    // 3. Milestones POST + DELETE
    const createdMs = await requestJson("/api/v1/admin/milestones", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        title_nl: "Dec 2026 · Testmijlpaal verificatie",
        description_nl: "Integratietest voor Laag 1 mijlpaal.",
        occurred_on: "2026-12-11",
        theme_slug: "policies",
        d_gov: 0.25,
        d_zoo: -0.05,
        d_mier: 0,
        d_doom: -0.1
      })
    });
    assert.equal(createdMs.res.status, 201);
    assert.equal(createdMs.data.ok, true);
    const msId = createdMs.data.milestone.id;

    const deletedMs = await requestJson(`/api/v1/admin/milestones/${msId}`, {
      method: "DELETE",
      headers: authHeaders
    });
    assert.equal(deletedMs.res.status, 200);
    assert.equal(deletedMs.data.ok, true);

    // 4. Event manual override -> visible in GET /api/v1/events/:slug
    const overrideNote = "Redactionele herziening na peer review in test.";
    const overrideRes = await requestJson("/api/v1/admin/events/evt_2026_10_02_open_weight_release/override", {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({
        gov_score: -2,
        doom_score: 2,
        override_note: overrideNote
      })
    });
    assert.equal(overrideRes.res.status, 200);
    assert.equal(overrideRes.data.ok, true);
    assert.equal(overrideRes.data.event.status, "manual_override");

    const publicEvent = await requestJson("/api/v1/events/evt_2026_10_02_open_weight_release");
    assert.equal(publicEvent.res.status, 200);
    assert.equal(publicEvent.data.event.status, "manual_override");
    assert.equal(publicEvent.data.event.override_note, overrideNote);
    assert.equal(publicEvent.data.event.scores.gov, -2);
    assert.equal(publicEvent.data.event.scores.doom, 2);

    // 5. Pipeline run (with provided preset articles + simulator offline mode)
    const pipeRes = await requestJson("/api/v1/admin/pipeline/run", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        articles: PRESET_ARTICLE_BATCHES[1].articles,
        provider: "simulator"
      })
    });
    assert.equal(pipeRes.res.status, 200);
    assert.equal(pipeRes.data.ok, true);
    assert.equal(pipeRes.data.run.status, "success");
    assert.ok(pipeRes.data.run.events_created >= 1);

    // 6. Auto-update check: sitemap.xml immediately includes newly ingested event and changes ETag
    const updatedSitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(updatedSitemapRes.status, 200);
    const updatedXml = await updatedSitemapRes.text();
    assert.ok(!/\u2014/.test(updatedXml), "Updated sitemap.xml must not contain em dashes");
    for (const createdEv of pipeRes.data.run.events || []) {
      assert.match(
        updatedXml,
        new RegExp(`<loc>https://p-doom\\.be/gebeurtenis/${createdEv.slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc>`),
        `sitemap.xml must include newly ingested event ${createdEv.slug}`
      );
    }
  });

  await t.test("GET /robots.txt, /sitemap.xml (ETag 304, route parity), and per-route SPA SEO injection", async () => {
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get("content-type") || "", /text\/plain/i);
    const robotsTxt = await robotsRes.text();
    assert.match(robotsTxt, /Disallow: \/admin/);
    assert.match(robotsTxt, /Disallow: \/api\//);
    assert.match(robotsTxt, /Sitemap: https:\/\/p-doom\.be\/sitemap\.xml/);

    const smRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(smRes.status, 200);
    assert.match(smRes.headers.get("content-type") || "", /application\/xml/i);
    const etag = smRes.headers.get("etag");
    assert.ok(etag && etag.length > 4, "sitemap.xml must emit an ETag");
    const xml = await smRes.text();
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.ok(!/\u2014/.test(xml), "sitemap.xml must not contain em dashes");

    for (const route of ["/", "/cijfers", "/stem", "/motorkap", "/verloop", "/methode", "/faq", "/api", "/team"]) {
      assert.match(xml, new RegExp(`<loc>https://p-doom\\.be${route === "/" ? "/" : route}</loc>`));
    }
    for (const member of TEAM_MEMBERS) {
      assert.match(xml, new RegExp(`<loc>https://p-doom\\.be/team/${member.slug}</loc>`));
    }
    assert.match(xml, /<loc>https:\/\/p-doom\.be\/gebeurtenis\/evt_2026_12_06_vie_mccoy_p_zoo<\/loc>/);

    // Exclusions: /admin, /api/, /share/, and user-created /stem/testklas-syntrapxl-2026
    assert.ok(!/\/admin<\/loc>/.test(xml));
    assert.ok(!/\/api\//.test(xml));
    assert.ok(!/\/share\//.test(xml));
    assert.ok(!/testklas-syntrapxl-2026/.test(xml));

    // Conditional ETag 304 check
    const notModifiedRes = await fetch(`${baseUrl}/sitemap.xml`, {
      headers: { "If-None-Match": etag }
    });
    assert.equal(notModifiedRes.status, 304);

    // Parity check: PHP team slugs in deploy/php/seo.php match TEAM_MEMBERS
    const phpSeoSrc = fs.readFileSync(path.resolve("deploy/php/seo.php"), "utf8");
    const phpSlugs = [...phpSeoSrc.matchAll(/'slug'\s*=>\s*'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(phpSlugs, TEAM_MEMBERS.map((m) => m.slug));
    assert.ok(!/\u2014/.test(phpSeoSrc), "deploy/php/seo.php must not contain em dashes");

    // Per-route SPA SEO resolution & injection checks
    const indexTemplate = fs.readFileSync(path.resolve("index.html"), "utf8");
    const cijfersMeta = resolveSpaSeo("/cijfers", instance.db, "https://p-doom.be");
    assert.equal(cijfersMeta.status, 200);
    assert.equal(cijfersMeta.canonical, "https://p-doom.be/cijfers");

    const eventMeta = resolveSpaSeo("/gebeurtenis/evt_2026_12_06_vie_mccoy_p_zoo", instance.db, "https://p-doom.be");
    assert.equal(eventMeta.status, 200);
    assert.equal(eventMeta.ogType, "article");
    assert.equal(eventMeta.canonical, "https://p-doom.be/gebeurtenis/evt_2026_12_06_vie_mccoy_p_zoo");
    const eventHtml = injectSpaSeo(indexTemplate, eventMeta);
    assert.match(eventHtml, /<link rel="canonical" href="https:\/\/p-doom\.be\/gebeurtenis\/evt_2026_12_06_vie_mccoy_p_zoo" \/>/);
    assert.ok(!/\u2014/.test(eventHtml));

    const adminMeta = resolveSpaSeo("/admin", instance.db, "https://p-doom.be");
    assert.equal(adminMeta.status, 200);
    assert.equal(adminMeta.robots, "noindex, nofollow");
    const adminHtml = injectSpaSeo(indexTemplate, adminMeta);
    assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow" \/>/);

    const missingMeta = resolveSpaSeo("/gebeurtenis/does-not-exist", instance.db, "https://p-doom.be");
    assert.equal(missingMeta.status, 404);
    assert.equal(missingMeta.robots, "noindex, follow");
  });

  await t.test("GET /api/v1/index, /badge.svg, and CORS headers on public API", async () => {
    const idxRes = await fetch(`${baseUrl}/api/v1/index`);
    assert.equal(idxRes.status, 200);
    assert.equal(idxRes.headers.get("access-control-allow-origin"), "*");
    const idxData = await idxRes.json();
    assert.equal(idxData.name, "p-doom.be");
    assert.equal(idxData.horizon_years, 10);
    assert.equal(idxData.license, "CC BY 4.0");
    assert.equal(typeof idxData.p_doom_pct, "number");
    assert.equal(typeof idxData.t50_years, "number");
    const pctSum = idxData.p_doom_pct + idxData.p_zoo_pct + idxData.p_mier_pct + idxData.p_regie_pct;
    assert.ok(Math.abs(pctSum - 100) <= 0.3, `Expected ~100% total, got ${pctSum}`);

    const lightBadge = await fetch(`${baseUrl}/badge.svg`);
    assert.equal(lightBadge.status, 200);
    assert.equal(lightBadge.headers.get("access-control-allow-origin"), "*");
    assert.match(lightBadge.headers.get("content-type") || "", /image\/svg\+xml/i);
    const lightSvg = await lightBadge.text();
    assert.match(lightSvg, /p-doom\.be/);
    assert.match(lightSvg, /fill="#FFFFFF"/);

    const darkBadge = await fetch(`${baseUrl}/badge.svg?style=dark`);
    assert.equal(darkBadge.status, 200);
    const darkSvg = await darkBadge.text();
    assert.match(darkSvg, /fill="#1A1D22"/);
  });
});
