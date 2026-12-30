// Unified Risk Engine for p-doom.be: Cox Competing-Risks + Exact Beta-Binomial/Dirichlet Bayes + Driver Aggregation

export const MODEL = Object.freeze({
  horizonYears: 10,
  baseYear: 2026,
  pRegie0: 0.35,
  shares: Object.freeze({
    zoo: 22 / 65,
    mier: 18 / 65,
    doom: 25 / 65
  }),
  betaK: 0.25,
  betaG: 0.20,
  priorN0: 50,
  editWindowMs: 10 * 60 * 1000,
  cooldownMs: 24 * 60 * 60 * 1000,
  burstMaxPerHour: 60
});

export const MS_PER_YEAR = 365.2425 * 24 * 60 * 60 * 1000;

/**
 * Tijdstip waarop de T50 valt, geteld vanaf het begin van vandaag.
 * Eén berekening voor de klok op de homepage en voor elk jaartal op de andere pagina's.
 */
export function t50TargetMs(t50Years, now = new Date()) {
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return dayStart + Number(t50Years) * MS_PER_YEAR;
}

export function t50CalendarYear(t50Years, now = new Date()) {
  return new Date(t50TargetMs(t50Years, now)).getFullYear();
}

export const CURRENT_DRIVERS = Object.freeze({
  gov: 0.2,
  zoo: 0.5,
  mier: 0.1,
  doom: 0.4
});

export const Lambda0 = -Math.log(MODEL.pRegie0) / MODEL.horizonYears;
export const lambda0 = Object.freeze({
  zoo: Lambda0 * MODEL.shares.zoo,
  mier: Lambda0 * MODEL.shares.mier,
  doom: Lambda0 * MODEL.shares.doom
});

// ---------- Exact Beta Quantiles (Regularized Incomplete Beta + Bisection) ----------

function logGamma(z) {
  const c = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.001208650973866179, -0.000005395239384953
  ];
  const x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / (++y);
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a, b, x) {
  const MAXIT = 100;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/**
 * Evaluate the regularized incomplete beta CDF I_x(a, b).
 */
export function betaCDF(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) +
    a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/**
 * Invert the regularized incomplete beta CDF via 30-step bisection.
 */
export function betaQuantile(p, a, b) {
  const safeA = Math.max(0.05, a);
  const safeB = Math.max(0.05, b);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = 0.5 * (lo + hi);
    if (betaCDF(mid, safeA, safeB) < p) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Compute exact 90% Beta credible interval [q05, q95].
 */
export function betaInterval90(alpha, beta) {
  return [betaQuantile(0.05, alpha, beta), betaQuantile(0.95, alpha, beta)];
}

// ---------- Cox Competing-Risks Engine + 3-Level Governance Stoplicht ----------

/**
 * Map 5-year doom/zoo probabilities and median T50 to GROEN, ORANJE, or ROOD.
 */
export function getGovernanceLevel(p5Doom, p5Zoo, t50) {
  if (p5Doom >= 0.20 || t50 < 5.0) {
    return {
      code: "red",
      shortLabel: "ROOD",
      label: "STATUS: ROOD · NOODREM / PAUZE"
    };
  }
  if (p5Doom >= 0.10 || p5Zoo >= 0.12) {
    return {
      code: "orange",
      shortLabel: "ORANJE",
      label: "STATUS: ORANJE · AUDIT-PLICHT"
    };
  }
  return {
    code: "green",
    shortLabel: "GROEN",
    label: "STATUS: GROEN · WAAKZAAM"
  };
}

/**
 * Compute competing-risks scenario probabilities (sum === 1.0) and T50 window from driver z-scores.
 */
export function computeCox(z) {
  const zg = z && typeof z.gov === "number" ? z.gov : 0;
  const zz = z && typeof z.zoo === "number" ? z.zoo : 0;
  const zm = z && typeof z.mier === "number" ? z.mier : 0;
  const zd = z && typeof z.doom === "number" ? z.doom : 0;

  const lZoo = lambda0.zoo * Math.exp(MODEL.betaK * zz - MODEL.betaG * zg);
  const lMier = lambda0.mier * Math.exp(MODEL.betaK * zm - MODEL.betaG * zg);
  const lDoom = lambda0.doom * Math.exp(MODEL.betaK * zd - MODEL.betaG * zg);
  const L = lZoo + lMier + lDoom;

  const pRegie = Math.exp(-L * MODEL.horizonYears);
  const loss10 = 1 - pRegie;
  const pZoo = (lZoo / L) * loss10;
  const pMier = (lMier / L) * loss10;
  const pDoom = (lDoom / L) * loss10;

  const loss5 = 1 - Math.exp(-L * 5);
  const p5Zoo = (lZoo / L) * loss5;
  const p5Doom = (lDoom / L) * loss5;

  const t50 = Math.log(2) / L;
  const t05 = -Math.log(0.95) / L;
  const t95 = -Math.log(0.05) / L;

  return {
    probs: { regie: pRegie, zoo: pZoo, mier: pMier, doom: pDoom },
    hazards: { zoo: lZoo, mier: lMier, doom: lDoom, total: L },
    lambdaTotal: L,
    t50,
    t05,
    t95,
    p5Zoo,
    p5Doom,
    govLevel: getGovernanceLevel(p5Doom, p5Zoo, t50)
  };
}

// ---------- Beta-Binomial + Conditional Dirichlet Bayesian Update ----------

/**
 * Update Cox scenario probabilities with public JA/NEE votes and optional survival nuances.
 */
export function computeBayes(coxResult, votes, n0Override) {
  const n0 = typeof n0Override === "number" && n0Override > 0 ? n0Override : MODEL.priorN0;
  const nJa = Math.max(0, (votes && votes.ja) || 0);
  const nNee = Math.max(0, (votes && votes.nee) || 0);
  const sumVotes = nJa + nNee;
  const alphaTot = n0 + sumVotes;

  const alphaDoom = n0 * coxResult.probs.doom + nJa;
  const betaDoom = n0 * (1 - coxResult.probs.doom) + nNee;
  const pDoomPost = alphaDoom / alphaTot;
  const pNotDoomPost = 1 - pDoomPost;

  const mRegie = Math.max(0, (votes && votes.m_regie) || 0);
  const mZoo = Math.max(0, (votes && votes.m_zoo) || 0);
  const mMier = Math.max(0, (votes && votes.m_mier) || 0);
  const mTot = mRegie + mZoo + mMier;
  const m0 = n0 * (1 - coxResult.probs.doom);
  const denomSurv = m0 + mTot;

  const probs = {
    regie: pNotDoomPost * ((n0 * coxResult.probs.regie + mRegie) / denomSurv),
    zoo: pNotDoomPost * ((n0 * coxResult.probs.zoo + mZoo) / denomSurv),
    mier: pNotDoomPost * ((n0 * coxResult.probs.mier + mMier) / denomSurv),
    doom: pDoomPost
  };

  const intervals = {
    doom: betaInterval90(alphaDoom, betaDoom),
    regie: betaInterval90(alphaTot * probs.regie, alphaTot * (1 - probs.regie)),
    zoo: betaInterval90(alphaTot * probs.zoo, alphaTot * (1 - probs.zoo)),
    mier: betaInterval90(alphaTot * probs.mier, alphaTot * (1 - probs.mier))
  };

  const lambdaPost = -Math.log(Math.max(probs.regie, 0.001)) / MODEL.horizonYears;
  const t50 = Math.log(2) / lambdaPost;
  const t05 = -Math.log(0.95) / lambdaPost;
  const t95 = -Math.log(0.05) / lambdaPost;

  const loss10 = Math.max(1 - probs.regie, 1e-6);
  const loss5 = 1 - Math.exp(-lambdaPost * 5);
  const p5Zoo = (probs.zoo / loss10) * loss5;
  const p5Doom = (probs.doom / loss10) * loss5;

  return {
    n0,
    alphaTot,
    alphaDoom,
    betaDoom,
    m0,
    mTot,
    probs,
    intervals,
    lambdaTotal: lambdaPost,
    t50,
    t05,
    t95,
    p5Zoo,
    p5Doom,
    sumVotes,
    kolmogorovSum: probs.regie + probs.zoo + probs.mier + probs.doom,
    govLevel: getGovernanceLevel(p5Doom, p5Zoo, t50)
  };
}

// ---------- Two-Layer Driver Aggregation (Layer 1 Milestones + Layer 2 Decayed Events) ----------

function resolveEventScore(ev, driver) {
  if (ev.scores && typeof ev.scores[driver] === "number") {
    return ev.scores[driver];
  }
  const col = `${driver}_score`;
  if (typeof ev[col] === "number") {
    return ev[col];
  }
  return 0;
}

function resolveMilestoneDelta(m, driver) {
  if (m.drivers && typeof m.drivers[driver] === "number") {
    return m.drivers[driver];
  }
  const col = `d_${driver}`;
  if (typeof m[col] === "number") {
    return m[col];
  }
  return 0;
}

/**
 * Compute driver z-scores from Layer 1 milestones and 90-day half-life (30d) decayed events.
 */
export function computeCurrentDriversFromEvents(
  events,
  baselineDrivers,
  referenceDateIso,
  seedIds,
  milestones = []
) {
  const base = baselineDrivers || { gov: 0.2, zoo: 0.5, mier: 0.1, doom: 0.4 };
  const seedSet = seedIds instanceof Set
    ? seedIds
    : new Set(Array.isArray(seedIds) ? seedIds : []);

  let refMs = referenceDateIso ? new Date(referenceDateIso).getTime() : Date.now();
  if (Number.isNaN(refMs)) refMs = Date.now();

  const delta = { gov: 0, zoo: 0, mier: 0, doom: 0 };
  const milestoneDelta = { gov: 0, zoo: 0, mier: 0, doom: 0 };
  const drivers = ["gov", "zoo", "mier", "doom"];
  const msPerDay = 24 * 3600 * 1000;
  const sigmaMin = 1.5;

  // Layer 1: active structural milestones occurring on or before reference date
  const mList = Array.isArray(milestones) ? milestones : [];
  for (let i = 0; i < mList.length; i++) {
    const m = mList[i];
    if (!m || m.is_active === false || m.is_active === 0) continue;
    const rawDate = m.occurred_on || m.date;
    if (rawDate) {
      const mDate = String(rawDate).length === 7 ? `${rawDate}-01T00:00:00Z` : String(rawDate);
      const mMs = new Date(mDate).getTime();
      if (!Number.isNaN(mMs) && mMs > refMs) continue;
    }
    for (let j = 0; j < drivers.length; j++) {
      const d = drivers[j];
      milestoneDelta[d] += resolveMilestoneDelta(m, d);
    }
  }

  // Layer 2: 90-day sliding window of decayed news events (30-day half-life)
  const list = Array.isArray(events) ? events : [];
  for (let i = 0; i < list.length; i++) {
    const ev = list[i];
    if (!ev) continue;
    const isSeed = seedSet.has(ev.id) || (ev.slug && seedSet.has(ev.slug));
    if (isSeed && ev.updatedFromSeed !== true) continue;

    const evMs = new Date(ev.published_at || ev.occurred_at || ev.date).getTime();
    let ageDays = Number.isNaN(evMs) ? Infinity : (refMs - evMs) / msPerDay;
    const isLive = ev.is_live === true || ev.is_live === 1;
    if (isLive && ageDays > 90) {
      const fetchedMs = ev.fetched_at ? new Date(ev.fetched_at).getTime() : NaN;
      ageDays = Number.isNaN(fetchedMs) ? 0 : (refMs - fetchedMs) / msPerDay;
      if (ageDays > 90) ageDays = 0;
    }
    if (ageDays > 90 || ageDays < -1) continue;

    const decay = Math.pow(0.5, Math.max(0, ageDays) / 30);
    let confScore = 1.0;
    if (typeof ev.confidence === "number") {
      confScore = ev.confidence;
    } else if (ev.confidence && typeof ev.confidence.score === "number") {
      confScore = ev.confidence.score;
    }

    let srcWeight = 0.5;
    if (typeof ev.max_source_weight === "number") {
      srcWeight = ev.max_source_weight;
    } else if (ev.source && typeof ev.source.weight === "number") {
      srcWeight = ev.source.weight;
    }

    for (let j = 0; j < drivers.length; j++) {
      const d = drivers[j];
      const s = resolveEventScore(ev, d);
      delta[d] += s * confScore * srcWeight * decay;
    }
  }

  const out = {};
  for (let i = 0; i < drivers.length; i++) {
    const d = drivers[i];
    const raw = (typeof base[d] === "number" ? base[d] : 0) + milestoneDelta[d] + delta[d] / sigmaMin;
    const clamped = Math.max(-3.5, Math.min(3.5, raw));
    out[d] = Math.round(clamped * 100) / 100;
  }

  return out;
}

// ---------- Deterministic Voter Token Helpers ----------

/**
 * Compute deterministic non-PII voter token hash synchronously in browser and Node.
 */
export function hashToken(input) {
  const str = String(input || "");
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const partA = (h2 >>> 0).toString(16).padStart(8, "0");
  const partB = (h1 >>> 0).toString(16).padStart(8, "0");
  return `vt_${partA}${partB}`;
}

/**
 * Generate a fresh client voter token string.
 */
export function generateVoterToken() {
  const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `pdoom_${rand}`;
}
