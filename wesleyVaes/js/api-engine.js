(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PdoomApiEngine = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // ---------- Dependency Resolution & Helpers ----------

  function resolveDeps(deps) {
    var g = typeof globalThis !== "undefined" ? globalThis : {};
    var d = deps || {};
    var isNode = typeof require === "function" && typeof module === "object" && module.exports;

    var schema = d.schema || g.PdoomSchema || (isNode ? require("./schema.js") : null);
    var cox = d.cox || g.PdoomCox || (isNode ? require("./cox.js") : null);
    var pipeline = d.pipeline || g.PdoomPipeline || (isNode ? require("./pipeline.js") : null);
    var seedData = d.seedData || g.PdoomSeedData || (isNode ? require("./seed-data.js") : null);
    var liveFetcher = d.liveFetcher || g.PdoomLiveFetcher || null;
    if (!liveFetcher && isNode) {
      try {
        liveFetcher = require("./live-fetcher.js");
      } catch (_err) {
        liveFetcher = null;
      }
    }

    if (!schema || !cox || !pipeline || !seedData) {
      throw new Error("Ontbrekende modules voor PdoomApiEngine (schema, cox, pipeline, seed-data)");
    }

    return {
      schema: schema,
      cox: cox,
      pipeline: pipeline,
      seedData: seedData,
      liveFetcher: liveFetcher
    };
  }

  function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function createValidationError(message) {
    var err = new Error(message);
    err.status = 400;
    err.statusCode = 400;
    return err;
  }

  var MAX_ARTICLES_PER_BATCH = 60;

  // Live-ingest haalt tot 25 artikels per bron op (4 bronnen = 100). Begrens dat tot de
  // classify-limiet, om beurten per bron zodat een drukke bron de andere niet wegdrukt.
  // Per bron blijven de eerste artikels behouden, in de volgorde waarin de bron ze aanlevert.
  function capArticlesPerSource(articles, max) {
    if (articles.length <= max) return articles;
    var order = [];
    var bySource = {};
    for (var i = 0; i < articles.length; i += 1) {
      var key = articles[i].live_source || "_";
      if (!bySource[key]) {
        bySource[key] = [];
        order.push(key);
      }
      bySource[key].push(articles[i]);
    }
    var picked = [];
    for (var round = 0; picked.length < max; round += 1) {
      var added = false;
      for (var s = 0; s < order.length && picked.length < max; s += 1) {
        var item = bySource[order[s]][round];
        if (item) {
          picked.push(item);
          added = true;
        }
      }
      if (!added) break;
    }
    return picked;
  }

  // ---------- In-Memory API Engine Factory ----------

  // Creates an isolated in-memory API engine backed by PdoomSeedData, PdoomCox, and PdoomPipeline.
  function createApiEngine(deps) {
    var resolved = resolveDeps(deps);
    var schema = resolved.schema;
    var cox = resolved.cox;
    var pipeline = resolved.pipeline;
    var seedData = resolved.seedData;
    var liveFetcher = resolved.liveFetcher;

    var seedIds = new Set(
      seedData.SEED_EVENTS.map(function (ev) {
        return ev.id;
      })
    );

    var events = deepClone(seedData.SEED_EVENTS);
    var publicVotes = deepClone(seedData.DEFAULT_VOTES);
    var lastUpdated = seedData.REFERENCE_NOW;
    var milestones = deepClone(seedData.MILESTONES);
    var series = deepClone(seedData.SERIES_ALL);

    // Returns the max timestamp of REFERENCE_NOW and all stored events for period & decay math.
    function getReferenceDateIso() {
      var maxMs = Date.parse(seedData.REFERENCE_NOW) || 0;
      for (var i = 0; i < events.length; i += 1) {
        var evMs = Date.parse(events[i].published_at);
        if (!Number.isNaN(evMs) && evMs > maxMs) {
          maxMs = evMs;
        }
      }
      return new Date(maxMs).toISOString();
    }

    function computeDrivers() {
      return cox.computeCurrentDriversFromEvents(
        events,
        seedData.BASELINE_DRIVERS,
        getReferenceDateIso(),
        seedIds
      );
    }

    function buildMeta() {
      return {
        total_events: events.length,
        last_updated: lastUpdated,
        current_drivers: computeDrivers()
      };
    }

    function getEvents(params) {
      var opts = params || {};
      var query = typeof opts.q === "string" ? opts.q.trim().toLowerCase() : "";
      var themeFilter = opts.theme || "all";
      var driverFilter = opts.driver || "all";
      var periodFilter = opts.period || "all";

      var refMs = Date.parse(getReferenceDateIso());
      var validDrivers = ["gov", "zoo", "mier", "doom"];

      var filtered = events.filter(function (ev) {
        if (themeFilter !== "all" && ev.theme !== themeFilter) {
          return false;
        }

        if (driverFilter !== "all" && validDrivers.indexOf(driverFilter) !== -1) {
          if (!ev.scores || !(ev.scores[driverFilter] > 0)) {
            return false;
          }
        }

        if (periodFilter !== "all") {
          var evMs = Date.parse(ev.published_at);
          if (Number.isNaN(evMs)) {
            return false;
          }
          var ageDays = (refMs - evMs) / 86400000;
          if (periodFilter === "30d" || periodFilter === "90d") {
            var limitDays = periodFilter === "30d" ? 30 : 90;
            var withinPub = ageDays <= limitDays;
            var withinFetched = false;
            if (ev.is_live === true && ev.fetched_at) {
              var fetchedMs = Date.parse(ev.fetched_at);
              if (!Number.isNaN(fetchedMs)) {
                withinFetched = ((Date.now() - fetchedMs) / 86400000) <= limitDays;
              }
            }
            if (!withinPub && !withinFetched) {
              return false;
            }
          } else if (periodFilter === "2026" && new Date(evMs).getUTCFullYear() !== 2026) {
            return false;
          }
        }

        if (query) {
          var parts = [
            ev.title || "",
            ev.rationale || "",
            ev.source && ev.source.label ? ev.source.label : ""
          ];
          if (Array.isArray(ev.articles)) {
            for (var i = 0; i < ev.articles.length; i += 1) {
              parts.push(ev.articles[i].title || "");
              parts.push(ev.articles[i].publisher || "");
            }
          }
          var haystack = parts.join(" ").toLowerCase();
          if (haystack.indexOf(query) === -1) {
            return false;
          }
        }

        return true;
      });

      return {
        meta: buildMeta(),
        events: deepClone(filtered)
      };
    }

    function getDashboard() {
      var currentDrivers = computeDrivers();
      var coxResult = cox.computeCox(currentDrivers);
      var bayesResult = cox.computeBayes(coxResult, publicVotes);
      return {
        current_drivers: currentDrivers,
        public_votes: deepClone(publicVotes),
        cox: coxResult,
        bayes: bayesResult,
        last_updated: lastUpdated
      };
    }

    function getTimeline() {
      return {
        series: deepClone(series),
        milestones: deepClone(milestones),
        last_updated: lastUpdated
      };
    }

    function postVote(body) {
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw createValidationError("Ongeldige stem-payload: JSON-object vereist");
      }

      var choice = body.choice;
      if (choice !== "ja" && choice !== "nee") {
        throw createValidationError("Ongeldige keuze: choice moet 'ja' of 'nee' zijn");
      }

      var nuance = body.nuance;
      var validNuances = ["regie", "zoo", "mier", null, undefined];
      if (validNuances.indexOf(nuance) === -1) {
        throw createValidationError("Ongeldige nuance: gebruik 'regie', 'zoo', 'mier' of laat leeg");
      }

      publicVotes[choice] = (publicVotes[choice] || 0) + 1;
      if (nuance === "regie" || nuance === "zoo" || nuance === "mier") {
        var nuanceKey = "m_" + nuance;
        publicVotes[nuanceKey] = (publicVotes[nuanceKey] || 0) + 1;
      }

      lastUpdated = new Date().toISOString();

      var currentDrivers = computeDrivers();
      var coxResult = cox.computeCox(currentDrivers);
      var bayesResult = cox.computeBayes(coxResult, publicVotes);

      return {
        public_votes: deepClone(publicVotes),
        cox: coxResult,
        bayes: bayesResult,
        last_updated: lastUpdated
      };
    }

    async function classifyArticles(payload) {
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createValidationError("Ongeldige pipeline-payload: JSON-object vereist");
      }
      if (!Array.isArray(payload.articles) || payload.articles.length === 0) {
        throw createValidationError("Ongeldige pipeline-payload: minstens 1 artikel vereist");
      }
      // Elke cluster kost 3 LLM-calls: begrens de batch zodat één request de API-key niet leegtrekt.
      if (payload.articles.length > MAX_ARTICLES_PER_BATCH) {
        throw createValidationError("Te veel artikelen in één batch (max " + MAX_ARTICLES_PER_BATCH + ")");
      }

      var result = await pipeline.runClassificationPipeline({
        articles: deepClone(payload.articles),
        existingEvents: deepClone(events),
        mode: payload.mode || "simulator",
        provider: payload.provider,
        apiKey: payload.apiKey,
        geminiApiKey: payload.geminiApiKey,
        openaiApiKey: payload.openaiApiKey,
        model: payload.model,
        geminiModel: payload.geminiModel,
        openaiModel: payload.openaiModel,
        maxClusters: payload.maxClusters,
        markLive: payload.markLive,
        fetchImpl: payload.fetchImpl,
        similarityThreshold: payload.similarityThreshold
      });

      if (payload.commit !== false && Array.isArray(result.events)) {
        var clusterMatchedIds = {};
        if (Array.isArray(result.clusters)) {
          for (var c = 0; c < result.clusters.length; c += 1) {
            if (result.clusters[c].matchedEventId) {
              clusterMatchedIds[result.clusters[c].clusterId] = result.clusters[c].matchedEventId;
            }
          }
        }

        // Merge updated events in place; prepend genuinely new events at the top.
        var newEvents = [];
        for (var i = 0; i < result.events.length; i += 1) {
          var nextEv = deepClone(result.events[i]);
          var targetId = nextEv.matchedEventId || (nextEv.clusterId && clusterMatchedIds[nextEv.clusterId]) || nextEv.id;
          var matchIdx = -1;
          for (var j = 0; j < events.length; j += 1) {
            if (events[j].id === targetId || events[j].id === nextEv.id) {
              matchIdx = j;
              break;
            }
          }

          if (matchIdx !== -1) {
            if (seedIds.has(events[matchIdx].id)) {
              nextEv.updatedFromSeed = true;
            }
            events[matchIdx] = nextEv;
          } else {
            newEvents.push(nextEv);
          }
        }

        if (newEvents.length > 0) {
          events = newEvents.concat(events);
        }

        lastUpdated = new Date().toISOString();
      }

      return Object.assign({}, result, {
        meta: buildMeta()
      });
    }

    // Fetch live news articles and classify them into clustered events.
    async function ingestLiveNews(options) {
      var opts = options || {};
      var lf = opts.liveFetcher || liveFetcher;
      if (!lf || typeof lf.fetchLiveNews !== "function") {
        var missingErr = new Error("LiveFetcher module is niet beschikbaar");
        missingErr.status = 500;
        missingErr.statusCode = 500;
        throw missingErr;
      }

      var fetched = await lf.fetchLiveNews({
        query: opts.q || opts.query || "",
        theme: opts.theme,
        sources: opts.sources,
        limit: opts.limit,
        browserOnly: opts.browserOnly,
        fetchImpl: opts.fetchImpl,
        timeoutMs: opts.timeoutMs
      });

      var fetchedArticles = Array.isArray(fetched.articles) ? fetched.articles : [];
      var batch = capArticlesPerSource(fetchedArticles, MAX_ARTICLES_PER_BATCH);

      var classificationResult;
      if (batch.length > 0) {
        classificationResult = await classifyArticles({
          articles: batch,
          mode: opts.mode || "auto",
          provider: opts.provider,
          apiKey: opts.apiKey,
          geminiApiKey: opts.geminiApiKey,
          openaiApiKey: opts.openaiApiKey,
          model: opts.model,
          geminiModel: opts.geminiModel,
          openaiModel: opts.openaiModel,
          commit: opts.commit,
          markLive: true,
          maxClusters: opts.maxClusters,
          fetchImpl: opts.fetchImpl
        });
      } else {
        classificationResult = {
          deduplicated_count: 0,
          duplicate_urls_removed: 0,
          clusters: [],
          events: [],
          llm_provider_used: null,
          llm_model_used: null,
          llm_fallback_reason: null
        };
      }

      return Object.assign({}, classificationResult, {
        live_fetch: {
          fetched_articles: fetchedArticles.length,
          classified_articles: batch.length,
          truncated: batch.length < fetchedArticles.length,
          query_used: fetched.query_used,
          fetched_at: fetched.fetched_at,
          source_statuses: fetched.source_statuses,
          browser_only: Boolean(fetched.browser_only)
        },
        meta: buildMeta()
      });
    }

    function getConfig() {
      var sources = liveFetcher && Array.isArray(liveFetcher.LIVE_SOURCES)
        ? deepClone(liveFetcher.LIVE_SOURCES)
        : [];
      return {
        has_server_gemini_key: false,
        has_server_openai_key: false,
        live_sources: sources,
        default_models: {
          gemini: "gemini-2.5-flash",
          openai: "gpt-4o-mini"
        }
      };
    }

    function getSchema() {
      return {
        schema: deepClone(schema.LLM_CLASSIFICATION_SCHEMA),
        themes: deepClone(schema.THEMES),
        source_weights: deepClone(schema.SOURCE_WEIGHTS),
        source_labels: deepClone(schema.SOURCE_LABELS)
      };
    }

    function reset() {
      events = deepClone(seedData.SEED_EVENTS);
      publicVotes = deepClone(seedData.DEFAULT_VOTES);
      lastUpdated = seedData.REFERENCE_NOW;
      milestones = deepClone(seedData.MILESTONES);
      series = deepClone(seedData.SERIES_ALL);
      return {
        ok: true,
        meta: buildMeta()
      };
    }

    return {
      getEvents: getEvents,
      getDashboard: getDashboard,
      getTimeline: getTimeline,
      postVote: postVote,
      classifyArticles: classifyArticles,
      ingestLiveNews: ingestLiveNews,
      getConfig: getConfig,
      getSchema: getSchema,
      reset: reset
    };
  }

  return {
    createApiEngine: createApiEngine
  };
});
