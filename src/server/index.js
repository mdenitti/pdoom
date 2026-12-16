import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import express from "express";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";
import { seedDatabase } from "./db/seeder.js";
import { startScheduler } from "./pipeline/scheduler.js";
import { createAdminRouter } from "./routes/api-admin.js";
import { createPublicRouter } from "./routes/api-public.js";
import { createVotesRouter } from "./routes/api-votes.js";
import { createSeoRouter, injectSpaSeo, resolveSpaSeo } from "./routes/seo.js";
import { createShareRouter } from "./routes/share.js";
import { createSearchService } from "./search/search-service.js";
import { parseCookies } from "./services/admin-auth.js";
import { refreshTodaySnapshot } from "./services/snapshot-service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");

/**
 * Create and configure the Express application, SQLite database, search service, and optional scheduler.
 */
export function createApp({ dbPath, config, enableScheduler = false } = {}) {
  const mergedOverrides = {
    ...(config || {}),
    ...(dbPath !== undefined ? { dbPath } : {})
  };
  const resolvedConfig = loadConfig(mergedOverrides);
  const db = openDatabase(resolvedConfig.dbPath);
  seedDatabase(db);

  const searchService = createSearchService(db, resolvedConfig);
  const app = express();
  app.disable("x-powered-by");

  app.use(express.json({ limit: "1mb" }));
  app.use((req, _res, next) => {
    req.cookies = parseCookies(req.headers?.cookie);
    next();
  });

  app.use(createPublicRouter({ db, config: resolvedConfig, searchService }));
  app.use(createVotesRouter({ db }));
  app.use(createAdminRouter({ db, config: resolvedConfig, searchService }));
  app.use(createShareRouter({ db }));
  app.use(createSeoRouter({ db, config: resolvedConfig }));

  app.use("/api/v1", (_req, res) => {
    res.status(404).json({ error: "API-endpoint niet gevonden." });
  });

  const indexHtmlPath = path.join(DIST_DIR, "index.html");
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR, { index: false }));
  }

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (req.path.startsWith("/api/v1/") || req.path === "/api/v1") return next();
    if (req.path.startsWith("/share/") || req.path === "/share") return next();
    if (!fs.existsSync(indexHtmlPath)) return next();
    const rawHtml = fs.readFileSync(indexHtmlPath, "utf8");
    const meta = resolveSpaSeo(req.path, db, resolvedConfig.siteUrl);
    const rendered = injectSpaSeo(rawHtml, meta);
    res.status(meta.status || 200).type("html");
    if (req.method === "HEAD") {
      return res.end();
    }
    return res.send(rendered);
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400) {
      return res.status(400).json({
        error: "Ongeldige JSON-payload.",
        code: "INVALID_JSON"
      });
    }
    const status = Number(err?.status || err?.statusCode) || 500;
    return res.status(status).json({
      error: err?.message || "Interne serverfout.",
      ...(err?.code ? { code: err.code } : {})
    });
  });

  let schedulerHandle = null;
  if (enableScheduler && resolvedConfig.schedulerEnabled) {
    schedulerHandle = startScheduler(db, resolvedConfig, () => {
      try {
        refreshTodaySnapshot(db);
      } catch (err) {
        console.error("[p-doom.be] Snapshot refresh error na scheduler-run:", err);
      }
    });
  }

  function close() {
    if (schedulerHandle && typeof schedulerHandle.stop === "function") {
      schedulerHandle.stop();
      schedulerHandle = null;
    }
    try {
      db.close();
    } catch {
      // ignore already closed database
    }
  }

  return {
    app,
    db,
    config: resolvedConfig,
    searchService,
    close
  };
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  if (import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    return true;
  }
  try {
    const entryReal = fs.realpathSync(path.resolve(process.argv[1]));
    const selfReal = fs.realpathSync(fileURLToPath(import.meta.url));
    return entryReal === selfReal;
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  const bootConfig = loadConfig();
  const instance = createApp({
    config: bootConfig,
    enableScheduler: bootConfig.schedulerEnabled
  });

  const server = instance.app.listen(instance.config.port, () => {
    console.log(
      `[p-doom.be] Server actief op http://127.0.0.1:${instance.config.port} (search=${instance.searchService.getMode()}, scheduler=${instance.config.schedulerEnabled})`
    );
  });

  const shutdown = () => {
    server.close(() => {
      instance.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
