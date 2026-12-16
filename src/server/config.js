import fs from "node:fs";
import path from "node:path";

/**
 * Parse a .env file into process.env without overwriting already-defined environment variables.
 */
export function loadDotEnv(envPath = path.resolve(process.cwd(), ".env")) {
  if (!fs.existsSync(envPath)) return false;
  const content = fs.readFileSync(envPath, "utf8");
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;

    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"") && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }

  return true;
}

function parseBool(val, fallback) {
  if (typeof val === "boolean") return val;
  if (val == null || val === "") return fallback;
  const norm = String(val).trim().toLowerCase();
  if (norm === "false" || norm === "0" || norm === "no") return false;
  if (norm === "true" || norm === "1" || norm === "yes") return true;
  return fallback;
}

function parseNum(val, fallback) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (val == null || val === "") return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Load runtime configuration from .env, process.env, and explicit overrides.
 */
export function loadConfig(overrides = {}) {
  loadDotEnv();
  const env = process.env;

  return {
    port: parseNum(overrides.port ?? env.PORT, 3001),
    dbPath: overrides.dbPath ?? (env.DB_PATH || "./data/pdoom.sqlite"),
    siteUrl: String(overrides.siteUrl ?? (env.SITE_URL || "https://p-doom.be")).replace(/\/+$/, ""),
    adminPassword: overrides.adminPassword ?? (env.ADMIN_PASSWORD || "syntrapxl-admin"),
    sessionSecret: overrides.sessionSecret ?? (env.SESSION_SECRET || "change-me-in-production"),
    openrouterApiKey: overrides.openrouterApiKey ?? (env.OPENROUTER_API_KEY || ""),
    openrouterModel: overrides.openrouterModel ?? (env.OPENROUTER_MODEL || "nvidia/nemotron-3.5-lightning:free"),
    geminiApiKey: overrides.geminiApiKey ?? (env.GEMINI_API_KEY || ""),
    openaiApiKey: overrides.openaiApiKey ?? (env.OPENAI_API_KEY || ""),
    anthropicApiKey: overrides.anthropicApiKey ?? (env.ANTHROPIC_API_KEY || ""),
    meilisearchUrl: overrides.meilisearchUrl ?? (env.MEILISEARCH_URL || ""),
    meilisearchApiKey: overrides.meilisearchApiKey ?? (env.MEILISEARCH_API_KEY || ""),
    schedulerEnabled: parseBool(overrides.schedulerEnabled ?? env.SCHEDULER_ENABLED, true)
  };
}
