/* p-doom.be, opgeschoonde versie.
   Hergebruikt de engine van wesleyVaes/js (schema, cox, pipeline, seed-data, api-engine):
   geen gedupliceerde rekenlogica, enkel presentatie. */
(function () {
  "use strict";

  var Cox = window.PdoomCox;
  var Pipeline = window.PdoomPipeline;
  var Seed = window.PdoomSeedData;
  var Schema = window.PdoomSchema;
  var engine = window.PdoomApiEngine.createApiEngine();

  var VOTE_KEY = "pdoom-clean-vote-v1";
  var YEAR_MS = 365.25 * 24 * 3600 * 1000;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var SCENARIOS = [
    { key: "regie", name: "Menselijke regie", desc: "Geen superintelligentie binnen tien jaar, of een gecontroleerde vertraging onder menselijk toezicht.", color: "var(--c-regie)" },
    { key: "zoo", name: "p(zoo), de gouden kooi", desc: "Goed verzorgd, maar zonder zeggenschap.", color: "var(--c-zoo)" },
    { key: "mier", name: "De mierenhoop", desc: "AI is onverschillig. De mens leeft in de marge.", color: "var(--c-mier)" },
    { key: "doom", name: "p(doom), uitsterving", desc: "Een onomkeerbare crash.", color: "var(--c-doom)" }
  ];
  var SHORT = { regie: "Regie", zoo: "p(zoo)", mier: "Mierenhoop", doom: "p(doom)" };

  var DRIVERS = [
    { key: "gov", label: "Governance-rem", color: "var(--green)", goodWhenUp: true },
    { key: "zoo", label: "Kooi-druk", color: "var(--amber)", goodWhenUp: false },
    { key: "mier", label: "Mierenhoop-druk", color: "var(--slate)", goodWhenUp: false },
    { key: "doom", label: "Crash-druk", color: "var(--red)", goodWhenUp: false }
  ];

  var STATUS = {
    green: { text: "Status groen: waakzaam", cls: "is-green" },
    orange: { text: "Status oranje: audit-plicht", cls: "" },
    red: { text: "Status rood: noodrem", cls: "is-red" }
  };

  // ---------- Helpers ----------

  function $(id) { return document.getElementById(id); }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function nl(n, digits) {
    return Number(n).toLocaleString("nl-BE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function pct(p) { return Math.round(p * 100); }

  function signed(n) { return (n > 0 ? "+" : "") + n; }

  function themeName(id) {
    var t = (Schema.THEMES || []).find(function (x) { return x.id === id; });
    return t ? t.name : id;
  }

  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function renderSplit(splitEl, legendEl, probs) {
    if (!splitEl.children.length) {
      splitEl.innerHTML = SCENARIOS.map(function (s) {
        return "<span data-k=\"" + s.key + "\" style=\"background:" + s.color + "; flex-grow:25\"></span>";
      }).join("");
    }
    // Twee frames wachten zodat de overgang vanaf de vorige waarde zichtbaar is.
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        SCENARIOS.forEach(function (s) {
          splitEl.querySelector("[data-k=\"" + s.key + "\"]").style.flexGrow = String(probs[s.key] * 1000);
        });
      });
    });
    if (legendEl) {
      legendEl.innerHTML = SCENARIOS.map(function (s) {
        return "<li><i style=\"background:" + s.color + "\"></i>" + esc(SHORT[s.key]) + " <b>" + pct(probs[s.key]) + "%</b></li>";
      }).join("");
    }
  }

  // Telt een getal op van `from` naar `to`. Loopt op de pauzeerbare demoklok (zie later()),
  // zodat de pauzeknop ook deze animatie bevriest.
  function rollNumber(el, from, to, ms, fmt) {
    if (reduceMotion || ms <= 0) { el.textContent = fmt(to); return; }
    var start = demoClock.now;
    tweens.push(function (now) {
      var t = Math.min(1, (now - start) / ms);
      var e = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(from + (to - from) * e);
      return t < 1;
    });
  }

  // ---------- 1. Hero: de klok ----------

  var dashboard = engine.getDashboard();

  function renderHero() {
    var cox = dashboard.cox;
    $("t50Big").textContent = nl(cox.t50, 1);
    var st = STATUS[cox.govLevel.code] || STATUS.orange;
    $("statusLabel").textContent = st.text;
    $("statusPill").className = "status-pill " + st.cls;
    renderSplit($("heroSplit"), $("heroLegend"), cox.probs);

    var ref = Date.parse(dashboard.last_updated) || Date.now();
    var target = ref + cox.t50 * YEAR_MS;
    $("t50Year").textContent = String(new Date(target).getFullYear());

    function tick() {
      var ms = Math.max(0, target - Date.now());
      var years = Math.floor(ms / YEAR_MS);
      ms -= years * YEAR_MS;
      var days = Math.floor(ms / 86400000);
      ms -= days * 86400000;
      var h = Math.floor(ms / 3600000);
      var m = Math.floor((ms % 3600000) / 60000);
      var s = Math.floor((ms % 60000) / 1000);
      function two(x) { return x < 10 ? "0" + x : String(x); }
      $("tick").textContent = "nog " + years + " jaar " + days + " dagen " + two(h) + ":" + two(m) + ":" + two(s);
    }
    tick();
    setInterval(tick, 1000);
  }

  // ---------- 2. Stem ----------

  function readVote() {
    try { return JSON.parse(localStorage.getItem(VOTE_KEY) || "null"); } catch (_e) { return null; }
  }

  function renderVoteCount() {
    var v = engine.getDashboard().public_votes;
    $("voteCount").textContent = String(v.ja + v.nee);
  }

  function showVoteResult(choice, before, after) {
    var v = after.public_votes;
    var total = v.ja + v.nee;
    var jaPct = total ? v.ja / total : 0;
    var same = choice === "ja" ? jaPct : 1 - jaPct;

    $("voteButtons").hidden = true;
    $("voteResult").hidden = false;
    $("voteHeadline").textContent = "Jij zegt " + choice + ", net als " + pct(same) + "% van de " + total + " stemmers.";
    $("voteJaPct").textContent = "Ja " + pct(jaPct) + "%";
    $("voteNeePct").textContent = "Nee " + (100 - pct(jaPct)) + "%";
    requestAnimationFrame(function () { $("voteBarJa").style.width = (jaPct * 100).toFixed(1) + "%"; });

    var deltaHours = (after.bayes.t50 - before.bayes.t50) * 365.25 * 24;
    var abs = Math.abs(deltaHours);
    var amount = abs >= 48 ? nl(abs / 24, 1) + " dagen" : nl(abs, 0) + " uur";
    var dir = deltaHours < 0 ? "dichterbij" : "verder weg";
    $("voteImpact").innerHTML =
      "Met de stem van het volk erbij staat de klok op <strong>" + esc(nl(after.bayes.t50, 1)) + " jaar</strong>. " +
      "Jouw stem zette het kantelpunt " + esc(amount) + " " + esc(dir) + ".";
    renderVoteCount();
  }

  function castVote(choice) {
    var before = engine.getDashboard();
    var after = engine.postVote({ choice: choice });
    try { localStorage.setItem(VOTE_KEY, JSON.stringify({ choice: choice, at: Date.now() })); } catch (_e) { /* privé-modus */ }
    showVoteResult(choice, before, after);
  }

  function initVote() {
    renderVoteCount();
    document.querySelectorAll("[data-vote]").forEach(function (btn) {
      btn.addEventListener("click", function () { castVote(btn.getAttribute("data-vote")); });
    });

    // De engine leeft in het geheugen: een eerdere stem opnieuw toepassen zodat de tellingen kloppen.
    var stored = readVote();
    if (stored && (stored.choice === "ja" || stored.choice === "nee")) {
      var before = engine.getDashboard();
      var after = engine.postVote({ choice: stored.choice });
      showVoteResult(stored.choice, before, after);
    }

    $("revoteBtn").addEventListener("click", function () {
      try { localStorage.removeItem(VOTE_KEY); } catch (_e) { /* negeren */ }
      // Nieuwe engine: de vorige stem telt niet meer mee.
      engine = window.PdoomApiEngine.createApiEngine();
      $("voteResult").hidden = true;
      $("voteButtons").hidden = false;
      $("voteBarJa").style.width = "0";
      renderVoteCount();
    });

    $("shareBtn").addEventListener("click", function () {
      var url = location.href.split("#")[0];
      var text = "Ik stemde op p-doom.be. Volgens het model houdt de mens nog " + nl(dashboard.cox.t50, 1) +
        " jaar de regie over AI. Wat denk jij? #pdoom #SyntraPXL";
      if (navigator.share) {
        navigator.share({ title: "p-doom.be", text: text, url: url }).catch(function () {});
        return;
      }
      var full = text + " " + url;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(full).then(function () { toast("Gekopieerd, plak het waar je wil."); },
          function () { toast(full); });
      } else {
        toast(full);
      }
    });
  }

  // ---------- 3. Scenario's ----------

  function renderScenarios() {
    var probs = dashboard.cox.probs;
    $("scenarioGrid").innerHTML = SCENARIOS.map(function (s) {
      return (
        "<article class=\"scenario" + (s.key === "doom" ? " is-doom" : "") + "\" style=\"--c:" + s.color + "\">" +
          "<div class=\"scenario-pct\">" + pct(probs[s.key]) + "<small>%</small></div>" +
          "<h3 class=\"scenario-name\">" + esc(s.name) + "</h3>" +
          "<p class=\"scenario-desc\">" + esc(s.desc) + "</p>" +
        "</article>"
      );
    }).join("");
  }

  // ---------- 5. Nieuws ----------

  function effectChips(scores) {
    return DRIVERS.map(function (d) {
      var v = scores[d.key] || 0;
      if (!v) return "";
      var good = d.goodWhenUp ? v > 0 : v < 0;
      return "<span class=\"chip " + (good ? "chip-good" : "chip-bad") + "\">" + esc(d.label) + " " + esc(signed(v)) + "</span>";
    }).join("");
  }

  function renderNews() {
    var events = engine.getEvents({}).events.slice().sort(function (a, b) {
      return Date.parse(b.published_at) - Date.parse(a.published_at);
    }).slice(0, 4);
    $("newsList").innerHTML = events.map(function (ev) {
      return (
        "<li class=\"news-item\">" +
          "<div class=\"news-date\">" + esc(ev.date_label) + "</div>" +
          "<div><h3 class=\"news-title\">" + esc(ev.title) + "</h3>" +
          "<p class=\"news-why\">" + esc(ev.rationale) + "</p></div>" +
          "<div class=\"chips\">" + effectChips(ev.scores || {}) + "</div>" +
        "</li>"
      );
    }).join("");
  }

  // ---------- 4. Onder de motorkap ----------

  var STEPS = [
    { title: "Binnenhalen", sub: "Vijf artikels uit overheid, kranten en sociale media.", ms: 4200 },
    { title: "Ontdubbelen", sub: "Hetzelfde artikel met een trackinglink telt maar een keer.", ms: 4400 },
    { title: "Clusteren", sub: "Artikels over hetzelfde onderwerp binnen 72 uur worden een gebeurtenis.", ms: 4800 },
    { title: "Drie keer beoordelen", sub: "Een taalmodel scoort de gebeurtenis drie keer, los van elkaar.", ms: 6000 },
    { title: "Mediaan nemen", sub: "Uitschieters vallen weg. Betrouwbare bronnen wegen zwaarder.", ms: 5600 },
    { title: "De klok verschuift", sub: "De scores duwen het risicomodel, en dus de aftelklok.", ms: 7500 }
  ];

  var CATEGORY_LABEL = {
    official_policy: "overheid",
    quality_press: "krant",
    social_media: "sociaal",
    research: "onderzoek",
    lab_blog: "lab-blog"
  };

  var demo = null;

  // Draait de echte pipeline (simulatormodus, zonder API-key) op de demobatch.
  function buildDemo() {
    var batch = Seed.PRESET_ARTICLE_BATCHES[0];
    var articles = batch.articles.map(function (a, i) {
      return Object.assign({}, a, { _key: "a" + i, _canon: Pipeline.canonicalizeUrl(a.url) });
    });
    var seen = {};
    articles.forEach(function (a) {
      a._dup = Boolean(seen[a._canon]);
      seen[a._canon] = true;
    });

    return Pipeline.runClassificationPipeline({ articles: batch.articles, existingEvents: [], mode: "simulator" })
      .then(function (res) {
        var clusters = res.clusters.map(function (cl, i) {
          var keys = cl.articles.map(function (ca) {
            var hit = articles.find(function (a) { return !a._dup && a._canon === ca.canonical_url; });
            return hit ? hit._key : null;
          }).filter(Boolean);
          var ev = res.events[i];
          return { theme: cl.theme, keys: keys, event: ev };
        });
        clusters.sort(function (a, b) { return b.keys.length - a.keys.length; });

        var base = Seed.BASELINE_DRIVERS;
        var refIso = new Date().toISOString();
        // Demo: alsof beide gebeurtenissen vandaag binnenkomen (geen tijdsverval).
        var freshEvents = res.events.map(function (e) { return Object.assign({}, e, { published_at: refIso }); });
        var after = Cox.computeCurrentDriversFromEvents(freshEvents, base, refIso, []);

        return {
          articles: articles,
          removed: res.duplicate_urls_removed,
          clusters: clusters,
          focus: clusters[0],
          before: { drivers: base, cox: Cox.computeCox(base) },
          after: { drivers: after, cox: Cox.computeCox(after) }
        };
      });
  }

  function cardHtml(a, opts) {
    var o = opts || {};
    var cat = CATEGORY_LABEL[a.source_category] || a.source_category || "";
    var url = "";
    if (o.showUrl) {
      var qIdx = a.url.search(/[?#]/);
      url = qIdx === -1
        ? esc(a.url)
        : esc(a.url.slice(0, qIdx)) + "<s>" + esc(a.url.slice(qIdx)) + "</s>";
      url = "<div class=\"card-url\">" + url + "</div>";
    }
    return (
      "<div class=\"card" + (o.cls ? " " + o.cls : "") + "\" data-key=\"" + a._key + "\">" +
        "<div class=\"card-pub\">" + esc(a.publisher) + "</div>" +
        "<div class=\"card-title\">" + esc(a.title) + "</div>" +
        "<span class=\"card-tag\">" + esc(cat) + "</span>" +
        url +
      "</div>"
    );
  }

  // FLIP: kaartjes die in de vorige en de nieuwe stap bestaan, schuiven naar hun nieuwe plek.
  function flipRender(stage, html) {
    var first = {};
    stage.querySelectorAll("[data-key]").forEach(function (el) {
      first[el.getAttribute("data-key")] = el.getBoundingClientRect();
    });
    stage.innerHTML = html;
    var idx = 0;
    stage.querySelectorAll("[data-key]").forEach(function (el) {
      var k = el.getAttribute("data-key");
      var r0 = first[k];
      if (r0 && !reduceMotion) {
        var r1 = el.getBoundingClientRect();
        var dx = r0.left - r1.left;
        var dy = r0.top - r1.top;
        if (dx || dy) {
          el.style.transition = "none";
          el.style.transform = "translate(" + dx + "px," + dy + "px)";
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              el.style.transition = "transform .8s cubic-bezier(.2,.8,.2,1)";
              el.style.transform = "";
            });
          });
        }
      } else if (!r0) {
        el.classList.add("enter");
        el.style.animationDelay = (idx * 0.18) + "s";
        idx += 1;
      }
    });
  }

  // Pauzeerbare demoklok. demoClock.now is de verstreken tijd van de huidige stap en loopt
  // alleen wanneer de demo speelt en in beeld is. later() en rollNumber() hangen aan deze
  // klok in plaats van aan setTimeout en requestAnimationFrame, zodat Pauze alles bevriest.
  var demoClock = { now: 0 };
  var timers = [];
  var tweens = [];
  function later(fn, ms) { timers.push({ at: demoClock.now + (reduceMotion ? 0 : ms), fn: fn }); }
  function clearLater() { timers = []; tweens = []; }
  function tickDemo() {
    // Een callback kan zelf nieuwe later()-aanroepen doen; die worden in dezelfde lus meegenomen.
    var due;
    while ((due = timers.filter(function (x) { return x.at <= demoClock.now; })).length) {
      timers = timers.filter(function (x) { return x.at > demoClock.now; });
      due.sort(function (a, b) { return a.at - b.at; }).forEach(function (x) { x.fn(); });
    }
    tweens = tweens.filter(function (tw) { return tw(demoClock.now); });
  }

  function stageHead(title, sub, counterHtml) {
    return (
      (counterHtml ? "<div class=\"stage-counter\">" + counterHtml + "</div>" : "") +
      "<h3 class=\"stage-title\">" + esc(title) + "</h3>" +
      "<p class=\"stage-sub\">" + esc(sub) + "</p>"
    );
  }

  var RENDER = [
    // 1. Binnenhalen
    function (stage) {
      stage.innerHTML = "";
      flipRender(stage,
        stageHead("Het nieuws komt binnen", "Elke dag haalt de pipeline artikels op uit RSS-feeds, arXiv en nieuwssites.",
          "<b>" + demo.articles.length + "</b>artikels") +
        "<div class=\"cards\">" + demo.articles.map(function (a) { return cardHtml(a); }).join("") + "</div>");
    },
    // 2. Ontdubbelen
    function (stage) {
      var unique = demo.articles.length - demo.removed;
      flipRender(stage,
        stageHead("Dubbels eruit", "Trackingcodes zoals utm_source worden weggeknipt. Blijkt het dan dezelfde link, dan valt het artikel weg.",
          "<b id=\"dedupCount\">" + demo.articles.length + "</b>artikels") +
        "<div class=\"cards\">" + demo.articles.map(function (a) {
          return cardHtml(a, { showUrl: a._dup, cls: a._dup ? "is-dup" : "" });
        }).join("") + "</div>");
      later(function () {
        var dup = stage.querySelector(".card.is-dup");
        if (dup) dup.classList.add("is-gone");
        var c = $("dedupCount");
        if (c) rollNumber(c, demo.articles.length, unique, 600, function (v) { return String(Math.round(v)); });
      }, 1700);
    },
    // 3. Clusteren
    function (stage) {
      var byKey = {};
      demo.articles.forEach(function (a) { byKey[a._key] = a; });
      var html = demo.clusters.map(function (cl, i) {
        var focus = i === 0;
        return (
          "<div class=\"cluster" + (focus ? " is-focus" : "") + "\">" +
            "<div class=\"cluster-head\">" + esc(themeName(cl.theme)) + "<span>" + cl.keys.length + (cl.keys.length === 1 ? " artikel" : " artikels") + "</span></div>" +
            "<div class=\"cards\">" + cl.keys.map(function (k) { return cardHtml(byKey[k]); }).join("") + "</div>" +
            (focus
              ? "<p class=\"cluster-note\">Zelfde thema, sterk gelijkende titels, binnen 72 uur: een gebeurtenis.</p>"
              : "<p class=\"cluster-note\">Ander thema en 5 dagen later: een aparte gebeurtenis.</p>") +
          "</div>"
        );
      }).join("");
      flipRender(stage,
        stageHead("Samenvoegen tot gebeurtenissen", "Vier artikels, twee echte gebeurtenissen.",
          "<b>" + demo.clusters.length + "</b>gebeurtenissen") +
        "<div class=\"clusters\">" + html + "</div>");
    },
    // 4. Drie runs
    function (stage) {
      var ev = demo.focus.event;
      var runs = ev.runs || [];
      var html = runs.map(function (r, i) {
        var rows = DRIVERS.map(function (d) {
          var v = r.scores[d.key] || 0;
          var outlier = v !== (ev.scores[d.key] || 0);
          var cls = v > 0 ? (d.goodWhenUp ? "is-neg" : "is-pos") : v < 0 ? (d.goodWhenUp ? "is-pos" : "is-neg") : "";
          return "<div class=\"score " + cls + (outlier ? " is-outlier" : "") + "\" data-outlier=\"" + outlier + "\">" +
            esc(d.label) + "<b>" + esc(signed(v)) + "</b></div>";
        }).join("");
        return "<div class=\"run\" data-run=\"" + i + "\"><div class=\"run-head\"><span>Run " + (i + 1) + "</span><span class=\"thinking\">leest...</span></div><div class=\"scores\">" + rows + "</div></div>";
      }).join("");
      stage.innerHTML =
        stageHead("Drie onafhankelijke beoordelingen", "Het taalmodel krijgt de drie artikels en geeft per drijfveer een score van -2 tot +2, volgens een vast JSON-schema.") +
        "<div class=\"focus-chip\"><span>" + esc(ev.title) + "</span></div>" +
        "<div class=\"runs\">" + html + "</div>" +
        "<p class=\"callout\" id=\"outlierNote\" hidden></p>";
      runs.forEach(function (_r, i) {
        later(function () {
          var el = stage.querySelector("[data-run=\"" + i + "\"]");
          if (!el) return;
          el.classList.add("show");
          later(function () { el.querySelector(".thinking").textContent = "klaar"; }, 700);
        }, 400 + i * 1100);
      });
      later(function () {
        var o = stage.querySelector("[data-outlier=\"true\"]");
        var note = $("outlierNote");
        if (o && note) {
          note.hidden = false;
          note.textContent = "Let op de gele score: een run wijkt af. Daarom drie runs, en niet een.";
        }
      }, 400 + runs.length * 1100 + 600);
    },
    // 5. Mediaan
    function (stage) {
      var ev = demo.focus.event;
      var conf = ev.confidence || { score: 1, agreement: "3/3" };
      var w = ev.source ? ev.source.weight : 1;
      var cells = DRIVERS.map(function (d) {
        var v = ev.scores[d.key] || 0;
        var list = (ev.runs || []).map(function (r) { return signed(r.scores[d.key] || 0); }).join(", ");
        var cls = v > 0 ? (d.goodWhenUp ? "is-neg" : "is-pos") : v < 0 ? (d.goodWhenUp ? "is-pos" : "is-neg") : "";
        return "<div class=\"median-cell " + cls + "\"><div class=\"lbl\">" + esc(d.label) + "</div>" +
          "<div class=\"val\">" + esc(signed(v)) + "</div><div class=\"from\">uit " + esc(list) + "</div></div>";
      }).join("");
      var gov = ev.scores.gov || 0;
      var impact = gov * conf.score * w / 1.5;
      stage.innerHTML =
        stageHead("De mediaan beslist", "Per drijfveer telt de middelste van de drie scores. Daarna wegen eensgezindheid en bron mee.") +
        "<div class=\"median\">" + cells + "</div>" +
        "<div class=\"formula\">impact = score x eensgezindheid x brongewicht / 1,5<br>" +
          "Governance-rem: <b>" + esc(signed(gov)) + " x " + esc(nl(conf.score, 2)) + " x " + esc(nl(w, 2)) + " / 1,5 = " + esc(signed(nl(impact, 2))) + "</b></div>" +
        "<p class=\"callout\">Eensgezindheid " + esc(conf.agreement) + ". Bron: " + esc(ev.source ? ev.source.category_label : "") + " (gewicht " + esc(nl(w, 2)) + ").</p>";
      stage.querySelectorAll(".median-cell").forEach(function (el, i) {
        el.classList.add("enter");
        el.style.animationDelay = (i * 0.15) + "s";
      });
    },
    // 6. Model
    function (stage) {
      var b = demo.before, a = demo.after;
      var rows = DRIVERS.map(function (d) {
        return "<div class=\"driver\" data-d=\"" + d.key + "\"><span>" + esc(d.label) + "</span>" +
          "<div class=\"driver-track\"><div class=\"driver-fill\" style=\"background:" + d.color + "\"></div></div>" +
          "<span class=\"driver-val\">" + esc(nl(b.drivers[d.key], 2)) + "</span></div>";
      }).join("");
      var dYears = a.cox.t50 - b.cox.t50;
      stage.innerHTML =
        stageHead("Het model en de klok", "De nieuwe scores tellen op bij de drijfveren. Het risicomodel herverdeelt de vier scenario's en berekent een nieuwe mediaan.") +
        "<div class=\"drivers\">" + rows + "</div>" +
        "<div class=\"model-out\"><div><div class=\"model-label\">Aftelklok, als deze twee gebeurtenissen vandaag binnenkomen</div>" +
          "<div class=\"model-t50\"><span id=\"modelT50\">" + esc(nl(b.cox.t50, 1)) + "</span> <small>jaar</small></div>" +
          "<span class=\"model-delta" + (dYears < 0 ? " is-worse" : "") + "\" id=\"modelDelta\">" + esc((dYears >= 0 ? "+" : "") + nl(dYears, 1)) + " jaar regie</span></div></div>" +
        "<div class=\"split\" id=\"modelSplit\"></div><ul class=\"split-legend\" id=\"modelLegend\"></ul>";

      function setDrivers(drv) {
        DRIVERS.forEach(function (d) {
          var row = stage.querySelector("[data-d=\"" + d.key + "\"]");
          var v = Math.max(-3.5, Math.min(3.5, drv[d.key]));
          var half = Math.abs(v) / 3.5 * 50;
          var fill = row.querySelector(".driver-fill");
          fill.style.left = (v >= 0 ? 50 : 50 - half) + "%";
          fill.style.width = half + "%";
          row.querySelector(".driver-val").textContent = nl(drv[d.key], 2);
        });
      }
      setDrivers(b.drivers);
      renderSplit($("modelSplit"), $("modelLegend"), b.cox.probs);

      later(function () {
        setDrivers(a.drivers);
        renderSplit($("modelSplit"), $("modelLegend"), a.cox.probs);
        rollNumber($("modelT50"), b.cox.t50, a.cox.t50, 1400, function (v) { return nl(v, 1); });
        $("modelDelta").classList.add("show");
      }, 1200);
    }
  ];

  function initEngine() {
    var stepsEl = $("engineSteps");
    var stage = $("engineStage");
    var playBtn = $("enginePlay");
    var state = { idx: 0, playing: !reduceMotion, elapsed: 0, last: null, inView: false, seen: false, ended: false };

    stepsEl.innerHTML = STEPS.map(function (s, i) {
      return "<li><button type=\"button\" class=\"engine-step\" data-step=\"" + i + "\">" +
        "<span class=\"engine-step-title\">" + esc(s.title) + "</span>" +
        "<span class=\"engine-step-sub\">" + esc(s.sub) + "</span>" +
        "<span class=\"engine-progress\"></span></button></li>";
    }).join("");

    function syncPlayBtn() {
      playBtn.textContent = state.ended ? "Speel af" : state.playing ? "Pauze" : "Speel af";
      playBtn.setAttribute("aria-label", state.playing && !state.ended ? "Pauzeren" : "Afspelen");
    }

    function go(i) {
      clearLater();
      state.idx = i;
      state.elapsed = 0;
      demoClock.now = 0;
      state.ended = false;
      stepsEl.querySelectorAll(".engine-step").forEach(function (el, j) {
        el.classList.toggle("is-active", j === i);
        el.classList.toggle("is-done", j < i);
        el.setAttribute("aria-current", j === i ? "step" : "false");
        el.querySelector(".engine-progress").style.width = "0";
      });
      // Op smalle schermen is de stappenbalk horizontaal: actieve stap in beeld schuiven zonder de pagina te verplaatsen.
      var activeEl = stepsEl.querySelectorAll(".engine-step")[i];
      if (activeEl && stepsEl.scrollWidth > stepsEl.clientWidth) {
        var li = activeEl.parentElement;
        stepsEl.scrollTo({ left: li.offsetLeft - 8, behavior: reduceMotion ? "auto" : "smooth" });
      }
      // Stap 1 tot 3 delen kaartjes (FLIP); bij terugspringen of overslaan beginnen we leeg.
      if (i === 0 || i > 2) stage.innerHTML = "";
      RENDER[i](stage);
      tickDemo(); // voert later(fn, 0) meteen uit, o.a. bij prefers-reduced-motion
      syncPlayBtn();
    }

    function frame(ts) {
      if (state.last === null) state.last = ts;
      // Begrensd: na een verborgen tabblad springt de demo niet in een klap naar het einde.
      var dt = Math.min(250, ts - state.last);
      state.last = ts;
      if (state.playing && state.inView && !state.ended) {
        state.elapsed += dt;
        demoClock.now = state.elapsed;
        tickDemo();
        var step = STEPS[state.idx];
        var p = Math.min(1, state.elapsed / step.ms);
        var bar = stepsEl.querySelectorAll(".engine-progress")[state.idx];
        if (bar) bar.style.width = (p * 100) + "%";
        if (p >= 1) {
          if (state.idx < STEPS.length - 1) {
            go(state.idx + 1);
          } else {
            state.ended = true;
            state.playing = false;
            syncPlayBtn();
          }
        }
      }
      requestAnimationFrame(frame);
    }

    stepsEl.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-step]");
      if (!btn) return;
      go(Number(btn.getAttribute("data-step")));
    });

    playBtn.addEventListener("click", function () {
      if (state.ended) { state.playing = true; go(0); return; }
      state.playing = !state.playing;
      syncPlayBtn();
    });

    $("engineRestart").addEventListener("click", function () {
      state.playing = true;
      go(0);
    });

    if (reduceMotion) {
      $("engineHint").textContent = "Animaties staan uit op dit toestel. Klik op een stap of op Speel af.";
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          state.inView = en.isIntersecting;
          // Eerste keer in beeld: begin vooraan, zodat niemand midden in het verhaal valt.
          if (en.isIntersecting && !state.seen) {
            state.seen = true;
            go(0);
          }
        });
      }, { threshold: 0.35 }).observe(stage);
    } else {
      state.inView = true;
    }

    go(0);
    requestAnimationFrame(frame);
  }

  // ---------- Start ----------

  renderHero();
  initVote();
  renderScenarios();
  renderNews();
  buildDemo().then(function (d) {
    demo = d;
    initEngine();
  }).catch(function (err) {
    $("engineStage").textContent = "De demo kon niet starten: " + (err && err.message ? err.message : err);
  });
})();
