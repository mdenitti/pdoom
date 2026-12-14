"use strict";

var http = require("node:http");
var fs = require("node:fs");
var path = require("node:path");

var MAX_BODY_BYTES = 1024 * 1024;

var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

// ---------- Optional .env Loader & Key Helpers ----------

// Loads key=value pairs from optional .env without overwriting existing process.env vars.
function loadEnvFile(envPath) {
  try {
    if (!fs.existsSync(envPath)) {
      return;
    }
    var raw = fs.readFileSync(envPath, "utf8");
    var lines = raw.split(/\r?\n/);
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === "#") {
        continue;
      }
      if (line.indexOf("export ") === 0) {
        line = line.slice(7).trim();
      }
      var eqIdx = line.indexOf("=");
      if (eqIdx <= 0) {
        continue;
      }
      var key = line.slice(0, eqIdx).trim();
      var val = line.slice(eqIdx + 1).trim();
      if (
        (val.charAt(0) === "\"" && val.charAt(val.length - 1) === "\"") ||
        (val.charAt(0) === "'" && val.charAt(val.length - 1) === "'")
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (_err) {
    // negeer onleesbare optionele .env
  }
}

loadEnvFile(path.join(__dirname, ".env"));

function readNonEmptyString(val) {
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : undefined;
}

// Resolves Gemini/OpenAI keys from body > request headers > server environment.
function resolveLlmKeys(req, body) {
  var headers = (req && req.headers) || {};
  var bodyObj = body && typeof body === "object" && !Array.isArray(body) ? body : {};

  var geminiKey =
    readNonEmptyString(bodyObj.geminiApiKey) ||
    readNonEmptyString(headers["x-gemini-api-key"]) ||
    readNonEmptyString(process.env.GEMINI_API_KEY);

  var openaiKey =
    readNonEmptyString(bodyObj.openaiApiKey) ||
    readNonEmptyString(headers["x-openai-api-key"]) ||
    readNonEmptyString(process.env.OPENAI_API_KEY);

  var singleKey = readNonEmptyString(bodyObj.apiKey);

  return {
    geminiApiKey: geminiKey,
    openaiApiKey: openaiKey,
    apiKey: singleKey
  };
}

// ---------- Security Headers & Origin Policy ----------

// Extra origins die de API mogen aanspreken (komma-gescheiden), bv. "https://p-doom.be".
// Standaard: geen enkele externe origin. De UI draait same-origin en heeft geen CORS nodig.
var ALLOWED_ORIGINS = String(process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(function (o) { return o.trim(); })
  .filter(Boolean);

var SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};

// CSP voor de HTML-pagina: eigen scripts, Google Fonts en de YouTube-embed, verder niets.
var HTML_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "frame-src https://www.youtube-nocookie.com",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

function withSecurityHeaders(headers) {
  return Object.assign({}, SECURITY_HEADERS, headers || {});
}

// Geeft terug:
//   - de origin zelf wanneer die expliciet op de allowlist staat (CORS-header nodig)
//   - "" wanneer er geen Origin is of de Origin gelijk is aan de eigen host (geen CORS nodig)
//   - null wanneer de Origin vreemd is en niet op de lijst staat (weigeren)
function resolveCorsOrigin(req, allowedOrigins) {
  var headers = (req && req.headers) || {};
  var origin = headers.origin;
  if (!origin) return "";
  if (allowedOrigins.indexOf(origin) !== -1) return origin;
  var host = headers.host || "";
  if (origin === "http://" + host || origin === "https://" + host) return "";
  return null;
}

// Blokkeert cross-site aanroepen van de API. Zonder deze check kan elke website die een
// bezoeker opent via <img src> of fetch() de LLM-endpoints aanroepen op kosten van de server-key.
//
// Een <img src="https://p-doom.be/api/events?live=1"> stuurt geen Origin mee, enkel
// Sec-Fetch-Site. Een cross-site of same-site aanvraag (bv. een subdomein) mag daarom alleen
// door wanneer ze zelf een Origin meestuurt die expliciet op ALLOWED_ORIGINS staat.
// Requests zonder Sec-Fetch-Site (curl, tests, server-naar-server) blijven toegelaten.
function isCrossSiteBlocked(req, allowedOrigins) {
  var list = allowedOrigins || ALLOWED_ORIGINS;
  if (resolveCorsOrigin(req, list) === null) return true;
  var site = String(req.headers["sec-fetch-site"] || "").toLowerCase();
  if (site === "cross-site" || site === "same-site") {
    var origin = req.headers.origin;
    return !(origin && list.indexOf(origin) !== -1);
  }
  return false;
}

function corsHeaders(req, allowedOrigins) {
  var allowed = resolveCorsOrigin(req, allowedOrigins || ALLOWED_ORIGINS);
  if (!allowed) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Gemini-Api-Key, X-OpenAI-Api-Key"
  };
}

// ---------- HTTP Response & Body Helpers ----------

function sendJson(res, statusCode, payload, extraHeaders) {
  var body = JSON.stringify(payload);
  res.writeHead(statusCode, withSecurityHeaders(Object.assign({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }, extraHeaders || {})));
  res.end(body);
}

function sendText(res, statusCode, contentType, text) {
  res.writeHead(statusCode, withSecurityHeaders({
    "Content-Type": contentType
  }));
  res.end(text);
}

// Reads and parses a JSON request body up to 1 MB, rejecting invalid JSON with status 400.
function readJsonBody(req, allowEmpty) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    var totalBytes = 0;
    var aborted = false;

    req.on("data", function (chunk) {
      if (aborted) {
        return;
      }
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        var sizeErr = new Error("Payload te groot (limiet is 1 MB)");
        sizeErr.statusCode = 400;
        req.destroy();
        reject(sizeErr);
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", function () {
      if (aborted) {
        return;
      }
      var raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        if (allowEmpty) {
          resolve({});
          return;
        }
        var emptyErr = new Error("Lege JSON-body");
        emptyErr.statusCode = 400;
        reject(emptyErr);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        var parseErr = new Error("Ongeldige JSON-body");
        parseErr.statusCode = 400;
        reject(parseErr);
      }
    });

    req.on("error", function (err) {
      if (!aborted) {
        err.statusCode = 400;
        reject(err);
      }
    });
  });
}

// ---------- Static File Handler ----------

var PUBLIC_PATH_PATTERNS = [
  /^\/$/,
  /^\/index\.html$/,
  /^\/js\/[a-z0-9][a-z0-9-]*\.js$/,
  /^\/(img|assets)\/[a-z0-9][a-z0-9._-]*\.(png|jpe?g|svg|ico)$/
];

function isPublicPath(p) {
  for (var i = 0; i < PUBLIC_PATH_PATTERNS.length; i += 1) {
    if (PUBLIC_PATH_PATTERNS[i].test(p)) return true;
  }
  return false;
}

function serveStatic(req, res, staticRoot) {
  var rawPath = (req.url || "/").split("?")[0].split("#")[0];
  var decodedPath;

  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch (e) {
    sendJson(res, 400, { error: "Ongeldig URL-pad" });
    return;
  }

  if (decodedPath.indexOf("\0") !== -1 || decodedPath.indexOf("\\") !== -1) {
    sendJson(res, 403, { error: "Verboden pad" });
    return;
  }

  var segments = decodedPath.split("/");
  for (var i = 0; i < segments.length; i += 1) {
    if (segments[i] === "..") {
      sendJson(res, 403, { error: "Pad-traversal niet toegestaan" });
      return;
    }
  }

  // Alleen publieke bestanden serveren. Zonder deze allowlist waren .env, server.js en
  // tests/ gewoon op te vragen via de browser (GET /.env lekte de API-keys).
  if (!isPublicPath(decodedPath)) {
    sendText(res, 404, "text/plain; charset=utf-8", "Niet gevonden");
    return;
  }

  var relPath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  var targetPath = path.resolve(staticRoot, relPath);

  if (targetPath !== staticRoot && targetPath.indexOf(staticRoot + path.sep) !== 0) {
    sendJson(res, 403, { error: "Pad buiten werkmap" });
    return;
  }

  fs.stat(targetPath, function (statErr, stats) {
    if (statErr || !stats.isFile()) {
      sendText(res, 404, "text/plain; charset=utf-8", "Niet gevonden");
      return;
    }

    var ext = path.extname(targetPath).toLowerCase();
    var contentType = MIME_TYPES[ext] || "application/octet-stream";

    fs.readFile(targetPath, function (readErr, data) {
      if (readErr) {
        sendText(res, 500, "text/plain; charset=utf-8", "Leesfout");
        return;
      }
      var headers = { "Content-Type": contentType };
      if (ext === ".html") headers["Content-Security-Policy"] = HTML_CSP;
      res.writeHead(200, withSecurityHeaders(headers));
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.end(data);
    });
  });
}

// ---------- Server Factory ----------

// Creates the zero-dependency HTTP server wiring REST endpoints and static assets.
function createServer(options) {
  var opts = options || {};
  var staticRoot = path.resolve(opts.staticRoot || __dirname);
  var fetchImpl = typeof opts.fetchImpl === "function" ? opts.fetchImpl : undefined;
  var engine = opts.engine;
  var allowedOrigins = Array.isArray(opts.allowedOrigins) ? opts.allowedOrigins : ALLOWED_ORIGINS;

  if (!engine) {
    var apiEngineMod = require("./js/api-engine.js");
    engine = apiEngineMod.createApiEngine();
  }

  var server = http.createServer(async function (req, res) {
    var method = (req.method || "GET").toUpperCase();
    var urlObj;
    try {
      urlObj = new URL(req.url || "/", "http://127.0.0.1");
    } catch (e) {
      sendJson(res, 400, { error: "Ongeldige URL" });
      return;
    }

    var pathname = urlObj.pathname;

    if (pathname.indexOf("/api/") === 0) {
      if (isCrossSiteBlocked(req, allowedOrigins)) {
        sendJson(res, 403, { error: "Cross-site aanroep geweigerd" });
        return;
      }

      if (method === "OPTIONS") {
        res.writeHead(204, withSecurityHeaders(corsHeaders(req, allowedOrigins)));
        res.end();
        return;
      }

      var cors = corsHeaders(req, allowedOrigins);
      var reply = function (code, payload) { sendJson(res, code, payload, cors); };

      try {
        if (method === "GET" && pathname === "/api/events") {
          var q = urlObj.searchParams.get("q") || "";
          var theme = urlObj.searchParams.get("theme") || "all";
          var driver = urlObj.searchParams.get("driver") || "all";
          var period = urlObj.searchParams.get("period") || "all";
          var liveParam = (urlObj.searchParams.get("live") || "").toLowerCase();

          if (liveParam === "1" || liveParam === "true") {
            var rawSources = urlObj.searchParams.get("sources") || "";
            var sourcesList = rawSources
              ? rawSources.split(",").map(function (s) { return s.trim(); }).filter(Boolean)
              : undefined;
            var rawLimit = Number(urlObj.searchParams.get("limit"));
            var limitVal = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined;
            var modeParam = urlObj.searchParams.get("mode") || "auto";
            var providerParam = urlObj.searchParams.get("provider") || undefined;
            var eventKeys = resolveLlmKeys(req, null);

            var ingestResult = await engine.ingestLiveNews({
              q: q,
              theme: theme === "all" ? undefined : theme,
              sources: sourcesList,
              limit: limitVal,
              mode: modeParam,
              provider: providerParam,
              geminiApiKey: eventKeys.geminiApiKey,
              openaiApiKey: eventKeys.openaiApiKey,
              commit: true,
              fetchImpl: fetchImpl
            });

            var eventsResp = engine.getEvents({ q: q, theme: theme, driver: driver, period: period });
            eventsResp.meta.live_fetch = {
              fetched_articles: ingestResult.live_fetch ? ingestResult.live_fetch.fetched_articles : 0,
              new_or_updated_events: Array.isArray(ingestResult.events) ? ingestResult.events.length : 0,
              source_statuses: ingestResult.live_fetch ? ingestResult.live_fetch.source_statuses : [],
              llm_provider_used: ingestResult.llm_provider_used || null,
              llm_model_used: ingestResult.llm_model_used || null,
              llm_fallback_reason: ingestResult.llm_fallback_reason || null,
              fetched_at: ingestResult.live_fetch ? ingestResult.live_fetch.fetched_at : null
            };
            reply(200, eventsResp);
            return;
          }

          reply(200, engine.getEvents({ q: q, theme: theme, driver: driver, period: period }));
          return;
        }

        if (method === "GET" && pathname === "/api/dashboard") {
          reply(200, engine.getDashboard());
          return;
        }

        if (method === "GET" && pathname === "/api/timeline") {
          reply(200, engine.getTimeline());
          return;
        }

        if (method === "GET" && pathname === "/api/schema") {
          reply(200, engine.getSchema());
          return;
        }

        if (method === "GET" && pathname === "/api/config") {
          var baseConfig = typeof engine.getConfig === "function"
            ? engine.getConfig()
            : { live_sources: [], default_models: { gemini: "gemini-2.5-flash", openai: "gpt-4o-mini" } };
          reply(200, {
            has_server_gemini_key: Boolean(readNonEmptyString(process.env.GEMINI_API_KEY)),
            has_server_openai_key: Boolean(readNonEmptyString(process.env.OPENAI_API_KEY)),
            live_sources: baseConfig.live_sources,
            default_models: baseConfig.default_models
          });
          return;
        }

        if (method === "POST" && pathname === "/api/votes") {
          var voteBody = await readJsonBody(req);
          reply(200, engine.postVote(voteBody));
          return;
        }

        if (method === "POST" && pathname === "/api/pipeline/ingest") {
          var ingestBody = await readJsonBody(req, true);
          if (!ingestBody || typeof ingestBody !== "object" || Array.isArray(ingestBody)) {
            reply(400, { error: "Ongeldige ingest-payload: JSON-object vereist" });
            return;
          }
          var ingestKeys = resolveLlmKeys(req, ingestBody);
          var ingestPayload = Object.assign({}, ingestBody, {
            geminiApiKey: ingestKeys.geminiApiKey,
            openaiApiKey: ingestKeys.openaiApiKey,
            apiKey: ingestKeys.apiKey,
            fetchImpl: fetchImpl
          });
          var liveIngestRes = await engine.ingestLiveNews(ingestPayload);
          reply(200, liveIngestRes);
          return;
        }

        if (method === "POST" && pathname === "/api/pipeline/classify") {
          var pipelineBody = await readJsonBody(req);
          var reqMode = pipelineBody && typeof pipelineBody.mode === "string" ? pipelineBody.mode : "simulator";
          var classifyPayload = Object.assign({}, pipelineBody, { fetchImpl: fetchImpl });

          if (reqMode === "auto" || reqMode === "live" || reqMode === "gemini" || reqMode === "openai") {
            var classifyKeys = resolveLlmKeys(req, pipelineBody);
            classifyPayload.geminiApiKey = classifyKeys.geminiApiKey;
            classifyPayload.openaiApiKey = classifyKeys.openaiApiKey;
            classifyPayload.apiKey = classifyKeys.apiKey;
          }

          var pipelineResult = await engine.classifyArticles(classifyPayload);
          reply(200, pipelineResult);
          return;
        }

        if (method === "POST" && pathname === "/api/pipeline/reset") {
          reply(200, engine.reset());
          return;
        }

        reply(404, { error: "API-endpoint niet gevonden" });
        return;
      } catch (err) {
        var status = err && (err.statusCode || err.status) ? (err.statusCode || err.status) : 500;
        if (status >= 500) {
          // Interne details (stacktraces, upstream-fouten) enkel in de serverlog, niet naar de client.
          console.error("[api] " + method + " " + pathname + ":", err);
          reply(500, { error: "Interne serverfout" });
          return;
        }
        reply(status, { error: err && err.message ? err.message : "Ongeldige aanvraag" });
        return;
      }
    }

    if (method !== "GET" && method !== "HEAD") {
      sendText(res, 405, "text/plain; charset=utf-8", "Methode niet toegestaan");
      return;
    }

    serveStatic(req, res, staticRoot);
  });

  server.engine = engine;
  return server;
}

if (require.main === module) {
  var port = Number(process.env.PORT) || 3030;
  // Standaard enkel lokaal bereikbaar. Zet HOST=0.0.0.0 bewust wanneer je in een klas-netwerk demonstreert.
  var host = process.env.HOST || "127.0.0.1";
  var server = createServer();
  server.listen(port, host, function () {
    console.log("p-doom.be API & UI server actief op http://" + (host === "0.0.0.0" ? "localhost" : host) + ":" + port);
  });
}

module.exports = {
  createServer: createServer,
  isCrossSiteBlocked: isCrossSiteBlocked
};
