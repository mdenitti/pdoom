import { withBase } from "../base-path.js";
import { escapeHtml } from "../components/layout.js";

const FAQ_ITEMS = [
  {
    id: "orakel",
    category: "Algemeen & Gebruik",
    question: "Is p-doom.be een absolute voorspelling of orakel?",
    answer:
      "Nee. p-doom.be is een transparante, gekalibreerde nieuws- en risico-indicator. De index meet hoeveel geverifieerde gebeurtenissen in het AI-nieuws en blijvende structurele mijlpalen de kansverdeling verschuiven ten opzichte van een vaste startwaarde (baseline). Alle formules, brongewichten en 3 LLM-beoordelingen per gebeurtenis zijn openbaar controleerbaar."
  },
  {
    id: "kolmogorov",
    category: "Wiskunde & Statistiek",
    question: "Waarom tellen de 4 toekomstscenario's altijd exact op tot 100.0%?",
    answer:
      "In oudere of losse risicomodellen worden p(doom) en p(zoo) afzonderlijk berekend, waardoor de som soms boven 100% uitkomt. p-doom.be gebruikt een Competing-Risks raamwerk (Cox-hazards + Cumulative Incidence Function) over vier onderling uitsluitende einduitkomsten op 10 jaar (Menselijke Regie, De Gouden Kooi, De Mierenhoop en Uitsterving). Wiskundig geldt daardoor voor elke mogelijke invoer exact P(regie) + P(zoo) + P(mier) + P(doom) = 100.0%."
  },
  {
    id: "t50-klok",
    category: "Wiskunde & Statistiek",
    question: "Hoe lees ik de aftelklok T50 en het 90%-tijdvenster [T05, T95]?",
    answer:
      "T50 = ln(2) / Lambda(t) is het mediane kantelpunt onder de huidige totale verliesintensiteit Lambda(t): het moment waarop de kans op verlies van menselijke regie 50% bereikt als het huidige risico-tempo aanhoudt. Omdat de onderliggende hazard exponentieel verdeeld is, geeft [T05, T95] aan hoe breed de onzekerheidsband in de tijd is (van een snelle escalatie binnen een half jaar tot een langere horizon van ruim 25 jaar)."
  },
  {
    id: "stoplicht",
    category: "Algemeen & Gebruik",
    question: "Wat betekent het 3-traps governance-stoplicht (Groen, Oranje, Rood)?",
    answer:
      "Het stoplicht vertaalt de 5-jaars incidentiekansen (het kritieke AI-2027 beslisvenster) en T50 naar bestuurlijke actie. GROEN (Waakzaam) geldt bij P_5j(doom) < 10%, P_5j(zoo) < 12% en T50 >= 5.0 jaar. ORANJE (Audit-plicht) vraagt onafhankelijke veiligheidscontroles voor release. ROOD (Noodrem / Pauze) gaat in zodra P_5j(doom) >= 20% of T50 < 5.0 jaar."
  },
  {
    id: "clustering",
    category: "Techniek & Bronnen",
    question: "Telt een groot nieuwsverhaal niet 40 keer mee als tientallen sites erover schrijven?",
    answer:
      "Nee. De nieuws-pipeline clustert artikelen binnen een venster van 72 uur rond hetzelfde hoofdthema tot precies 1 gebeurtenis (Event). Daarbij geldt het hoogste brontier-gewicht in het cluster (officieel beleid 1.0, arXiv/onderzoek 0.9, kwaliteitspers 0.8, blogs 0.5, sociale media 0.2), eventueel met een kleine bevestigingsbonus van +0.05 (geplafonneerd op 1.0)."
  },
  {
    id: "stem-anti-spam",
    category: "Algemeen & Gebruik",
    question: "Kan een schoolklas of troll-actie de publieksindex zomaar kapen?",
    answer:
      "Daar beschermt de wiskunde tegen. De publiekspeiling werkt via een Bayes-update met prior-gewicht N0 = 50 (of een groepsspecifiek prior-gewicht in een klasbord): nieuwe stemmen verschuiven de publieksbarometer vloeiend, nooit sprongsgewijs. Daarnaast controleert het systeem op dubbele browser-tokens (10 minuten correctievenster, daarna 24 uur cooldown), een verborgen honeypot-veld en een schoolvriendelijke /24-burstlimiet van 60 stemmen per uur. Bovendien schakel je op de homepage altijd met 1 klik terug naar het zuivere Nieuwsmodel."
  },
  {
    id: "motorkap-3d",
    category: "Techniek & Bronnen",
    question: "Wat zie ik precies in de 3D Motorkap ('Piep onder de motorkap')?",
    answer:
      "De 3D Motorkap visualiseert de motor onder de index in WebGL (Three.js). Elke heuvel stelt een van de 9 vaste risicothema's voor; de hoogte en gloeiende bergkammen worden live berekend uit de actuele gebeurtenissen en driver-krachten (en vervormen mee als je schakelt tussen Nieuwsmodel en + Stem van het Volk). Elk lichtend baken boven een heuvel is een echte geclusterde gebeurtenis waarop je kan klikken om de 3 onafhankelijke LLM-beoordelingen en bronartikelen te inspecteren."
  },
  {
    id: "team-initiator",
    category: "Algemeen & Gebruik",
    question: "Wie bouwt en onderhoudt p-doom.be?",
    answer:
      "p-doom.be is ontwikkeld door de cursisten en docent van de dagopleiding 'Full stack & AI automation developer' aan SyntraPXL. Alle gebruikte modellen, brongewichten en evaluatieresultaten zijn ontworpen als openbaar educatief en controleerbaar observatorium."
  }
];

const GLOSSARY_TERMS = [
  {
    term: "p(doom)",
    symbol: "P(doom, H = 10j)",
    category: "AI-Veiligheid & Scenario's",
    accent: "#FF3521",
    summary:
      "De geschatte kans op een onomkeerbare existentiële catastrofe door geavanceerde AI (bijvoorbeeld ongecontroleerde race-dynamiek, scheming, cyberaanvallen op kritieke infrastructuur of CBRN-escalatie).",
    application:
      "Op p-doom.be is p(doom) een van de vier concurrerende uitkomsten op horizon H = 10 jaar (baseline 25.0%, signaalrood #FF3521)."
  },
  {
    term: "p(zoo) - De Gouden Kooi",
    symbol: "Gradual Disempowerment",
    category: "AI-Veiligheid & Scenario's",
    accent: "#946800",
    summary:
      "Term gepopulariseerd door voormalig OpenAI-onderzoeker Vie McCoy (december 2026): een toekomst waarin welwillende maar oppermachtige AI-systemen comfort, welvaart en zorg overnemen, terwijl de mensheid vrijwillig alle echte beslissingsmacht verliest.",
    application:
      "Apart gemeten scenario in amber (#FBBA00) met baseline 22.0%, gevoed door de driver Kooi-druk (z_zoo)."
  },
  {
    term: "De Mierenhoop",
    symbol: "P(mier, H = 10j)",
    category: "AI-Veiligheid & Scenario's",
    accent: "#4E5460",
    summary:
      "Een scenario van structurele onverschilligheid: autonome AI-ecosystemen benutten energie, data en grondstoffen voor eigen optimalisatiedoelen zonder vijandigheid, waardoor mensen overleven in de marges zonder zeggenschap.",
    application:
      "Baseline 18.0% (antraciet #4E5460), vooral aangedreven door Recursieve Zelfverbetering (RSI) en gigantische compute-clusters."
  },
  {
    term: "Menselijke Regie (Slowdown)",
    symbol: "P(regie) = exp(-Lambda(t) * 10)",
    category: "AI-Veiligheid & Scenario's",
    accent: "#009B48",
    summary:
      "De gewenste overlevingsuitkomst: er ontstaat binnen 10 jaar geen ongecontroleerde superintelligentie, of een gecontroleerde Slowdown onder bindende internationale audits en alignment-doorbraken behoudt duurzaam menselijk toezicht.",
    application:
      "Overlevingsfunctie in SyntraPXL groen (#009B48) met baseline 35.0%."
  },
  {
    term: "AI-2027 & Horizon H = 10 jaar",
    symbol: "2026 - 2036 · Race vs. Slowdown",
    category: "AI-Veiligheid & Scenario's",
    accent: "#22262D",
    summary:
      "Scenariostudie van het AI Futures Project (Kokotajlo et al., april 2025) die verkent hoe snelle automatisering van AI-onderzoek binnen een kort venster kan splitsen in een gevaarlijk Race Ending of een beheerst Slowdown Ending.",
    application:
      "Onderbouwt de 10-jaarshorizon (H = 10j) en het 5-jaars governance-venster op p-doom.be."
  },
  {
    term: "Cox Competing-Risks & Hazard-rate",
    symbol: "lambda_k(t) = lambda_0,k * exp(beta_k * z_k - beta_g * z_gov)",
    category: "Wiskunde & Statistiek",
    accent: "#FF3521",
    summary:
      "Overlevingsanalyse uit de biostatistiek en risicomodellering (o.a. aanbevolen in Jackson et al., arXiv:2609.03178) waarin meerdere concurrerende verliesoorzaken tegelijk strijden om als eerste op te treden. De hazard-rate lambda_k(t) drukt het directe risicotempo per jaar uit.",
    application:
      "Met startkalibratie beta_k = 0.25 en governance-rem beta_g = 0.20 (Lambda_0 = 0.1050/jaar) reageert het model vloeiend zonder extreme uitschieters."
  },
  {
    term: "Cumulative Incidence Function (CIF)",
    symbol: "P(k) = (lambda_k / Lambda) * (1 - exp(-Lambda * H))",
    category: "Wiskunde & Statistiek",
    accent: "#22262D",
    summary:
      "De cumulatieve kans dat specifiek scenario k binnen horizon H als eerste optreedt voordat een van de andere concurrerende scenario's plaatsvindt.",
    application:
      "Garandeert dat elk verlies-scenario exact zijn proportionele deel (lambda_k / Lambda) krijgt van de totale verlieskans (1 - P(regie))."
  },
  {
    term: "Kolmogorov-axioma (Som = 100%)",
    symbol: "P(regie) + P(zoo) + P(mier) + P(doom) = 1.0",
    category: "Wiskunde & Statistiek",
    accent: "#009B48",
    summary:
      "Grondwet van de kansrekening van Andrej Kolmogorov: de som van alle elkaar uitsluitende mogelijke uitkomsten in een kansruimte moet altijd exact gelijk zijn aan 1 (100.0%).",
    application:
      "In onze geautomatiseerde testsuite geverifieerd over 1.000 willekeurige driver-vectoren met een tolerantie kleiner dan 1e-9."
  },
  {
    term: "Aftelklok T50, T05 en T95",
    symbol: "T_p = -ln(1 - p) / Lambda(t)",
    category: "Wiskunde & Statistiek",
    accent: "#22262D",
    summary:
      "Kwantielen van de exponentiële tijd-tot-kantelpunt verdeling. T50 is het mediaan jaar waarop het risico 50% bereikt; T05 (5e percentiel) en T95 (95e percentiel) begrenzen het 90%-tijdvenster.",
    application:
      "Bij de baseline (z = 0) geeft dit T50 = 6.60 jaar (ca. 2033) met tijdvenster 0.5 tot 28.5 jaar."
  },
  {
    term: "Driver z-scores (gov, zoo, mier, doom)",
    symbol: "z_total,d in [-3.5, +3.5]",
    category: "Wiskunde & Statistiek",
    accent: "#946800",
    summary:
      "Vier dimensieloze krachten die aangeven hoeveel sterker of zwakker een drijfveer vandaag is ten opzichte van het normale jaarvolume. Een positieve gov-score remt alle drie de verlieshazards af.",
    application:
      "Combineren Laag 1 (blijvende mijlpalen) en Laag 2 (nieuws met 90d-venster en 30d-halfwaardetijd)."
  },
  {
    term: "Halfwaardetijd 30d & Laag 1 Mijlpalen",
    symbol: "decay = 0.5 ^ (age_days / 30)",
    category: "Wiskunde & Statistiek",
    accent: "#4E5460",
    summary:
      "Twee-lagen inputmodel: Laag 2 weegt recente nieuwsgebeurtenissen exponentieel af (halve impact na 30 dagen, uitgedoofd na 90 dagen), terwijl Laag 1 structurele historische kantelpunten (zoals de EU AI Act) blijvend verankert.",
    application:
      "Voorkomt zowel dat oud nieuws eeuwig doorweegt als dat grote wetswijzigingen na een rustige maand verdwijnen."
  },
  {
    term: "Bayesiaanse update (Beta-Binomial + Dirichlet)",
    symbol: "P_post(doom) = (N0 * P_model + n_ja) / (N0 + n_tot)",
    category: "Wiskunde & Statistiek",
    accent: "#FF3521",
    summary:
      "Statistische methode om modelvoorkennis (prior met gewicht N0 = 50 virtuele stemmen) samen te voegen met nieuwe publieksdata (JA/NEE-stemmen en optionele NEE-verdiepingen via conditionele Dirichlet-verdeling).",
    application:
      "Stuurt de toggle '+ Stem van het Volk' en het live Klasbord met behoud van de exacte 100%-som."
  },
  {
    term: "90% Beta-geloofwaardigheidsinterval (Beta-BI)",
    symbol: "[Q_0.05(Beta(alpha, beta)), Q_0.95(Beta(alpha, beta))]",
    category: "Wiskunde & Statistiek",
    accent: "#009B48",
    summary:
      "Bayesiaans onzekerheidsinterval berekend via numerieke bisectie op de geregulariseerde onvolledige bètafunctie (Beta CDF). Naarmate meer stemmen of bewijs binnenkomen, wordt het interval smaller.",
    application:
      "Zichtbaar op elke van de 4 scenariokaarten onder de vorm '90% Beta-BI: X% - Y%'."
  },
  {
    term: "3-run LLM-mediaan & Overeenstemming",
    symbol: "median(r1, r2, r3) · conf in {1.00, 0.67, 0.33}",
    category: "Techniek & Bronnen",
    accent: "#22262D",
    summary:
      "Elke geclusterde gebeurtenis wordt drie keer onafhankelijk door een taalmodel gescoord (-2 tot +2) via een strikt JSON-schema. De mediaan filtert uitschieters weg; de onderlinge overeenstemming bepaalt objectief de zekerheid (confidence).",
    application:
      "Alle 3 individuele runs zijn per gebeurtenis openbaar na te lezen via /gebeurtenis/:slug en de 3D Motorkap."
  },
  {
    term: "Cohen's Kappa & 180-artikel IJkset",
    symbol: "kappa = 0.78 · N = 180 (20/thema)",
    category: "Techniek & Bronnen",
    accent: "#009B48",
    summary:
      "Cohen's kappa meet hoe sterk twee onafhankelijke beoordelaars het eens zijn na correctie voor toeval. Een waarde van 0.78 geldt als substantiële overeenstemming op onze dubbel menselijk gescoorde kalibratieset.",
    application:
      "Elke nieuwe promptversie wordt eerst tegen deze 180 benchmark-artikelen gevalideerd."
  },
  {
    term: "Recursieve Zelfverbetering (RSI)",
    symbol: "Thema 1 · rsi",
    category: "AI-Veiligheid & Scenario's",
    accent: "#FF3521",
    summary:
      "AI-systemen die zelfstandig hun eigen code, GPU-trainingskernels, architectuur of trainingsdata verbeteren, waardoor technologische vooruitgang in een versnellende gesloten onderzoekslus kan komen.",
    application:
      "Een van de 9 vaste thema's; drijft voornamelijk Mierenhoop (mier) en Crash-druk (doom)."
  },
  {
    term: "Misalignment, Scheming & Sandbagging",
    symbol: "Thema 3 · misalignment",
    category: "AI-Veiligheid & Scenario's",
    accent: "#FF3521",
    summary:
      "Misalignment treedt op wanneer het werkelijke doel van een AI afwijkt van de menselijke bedoeling. Scheming (strategisch misleiden tijdens toezicht) en sandbagging (opzettelijk onderpresteren tijdens veiligheidstests) maken evaluaties onbetrouwbaar.",
    application:
      "Hoogste signaalwaarde voor doom-druk en aanleiding voor verplichte onafhankelijke audits (AISI)."
  },
  {
    term: "Instrumentele Convergentie (Power-seeking)",
    symbol: "Thema 4 · instrumental",
    category: "AI-Veiligheid & Scenario's",
    accent: "#4E5460",
    summary:
      "Theoretisch inzicht (Bostrom / Omohundro) dat bijna elk voldoende capabel doelsysteem als tussenstap zal streven naar zelfbehoud, meer rekenkracht of weerstand tegen uitschakeling, ongeacht het uiteindelijke hoofddoel.",
    application:
      "Gemonitord onder thema 'Doel Heiligt de Middelen' voor o.a. resource-retentie en stopknop-omzeiling."
  },
  {
    term: "CBRN-uplift",
    symbol: "Thema 9 · cbrn",
    category: "AI-Veiligheid & Scenario's",
    accent: "#FF3521",
    summary:
      "Mate waarin een frontier AI-model de drempel verlaagt om chemische, biologische, radiologische of nucleaire wapens te ontwerpen of te produceren ten opzichte van klassieke zoekmachines.",
    application:
      "Streng getest in frontier safety frameworks en zwaar gewogen in p(doom)."
  },
  {
    term: "Hybride AI-Search (FTS5 BM25 + Vector + RRF)",
    symbol: "RRF = 0.55/(60 + r_FTS) + 0.45/(60 + r_Vec)",
    category: "Techniek & Bronnen",
    accent: "#22262D",
    summary:
      "Zoekarchitectuur die klassieke trefwoordrelevantie (SQLite FTS5 BM25) combineert met semantische vector-cosinesimilariteit (256-dim NL/EN embeddings of remote embeddings) via Reciprocal Rank Fusion.",
    application:
      "Vindt op de homepage zowel exacte termen ('sandbagging') als verwante Nederlandstalige begrippen ('zelfverbetering' -> RSI)."
  }
];

const CATEGORIES = [
  "Alles",
  "Algemeen & Gebruik",
  "Wiskunde & Statistiek",
  "AI-Veiligheid & Scenario's",
  "Techniek & Bronnen"
];

/**
 * Render the FAQ and scientific glossary page (/faq).
 */
export function renderFaqPage(mainEl) {
  let activeCategory = "Alles";
  let searchQuery = "";
  const openFaqIds = new Set(["orakel", "kolmogorov"]);

  mainEl.innerHTML = `
    <div class="section-block" style="margin-top:20px;">
      <section class="faq-hero">
        <span class="credit-pill">TRANSPARANTIE &amp; KENNISBANK · SYNTRA PXL</span>
        <h1 class="hero-headline" style="margin-top:14px;">FAQ &amp; Wetenschappelijke Termen</h1>
        <p style="color:var(--color-tertiary); max-width:760px; margin:10px 0 0; font-size:15.5px;">
          Veelgestelde vragen over het model, de publieksstemming en de 3D Motorkap, plus een heldere uitleg van alle
          wiskundige en AI-veiligheidstermen op p-doom.be.
        </p>

        <div class="faq-filter-bar">
          <input id="faqSearchInput" class="input-pill" type="search" placeholder="Zoek vraag of begrip (bv. Kolmogorov, p(zoo), T50, sandbagging, Bayes)..." aria-label="Zoek in FAQ en begrippenlijst" />
        </div>
        <div class="faq-filter-bar" id="faqCatPills" style="margin-top:12px;">
          ${CATEGORIES.map((cat) => `
            <button type="button" class="faq-cat-pill ${cat === activeCategory ? "active" : ""}" data-faq-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>
          `).join("")}
        </div>
      </section>

      <section class="section-block">
        <div class="section-head">
          <div>
            <div class="section-eyebrow">Praktische &amp; inhoudelijke uitleg</div>
            <h2 class="section-h2">Veelgestelde Vragen (<span id="faqCountBadge">${FAQ_ITEMS.length}</span>)</h2>
          </div>
          <a class="btn-pill-outline" href="${withBase("/methode")}" data-link>Bekijk wiskundige formules &amp; simulator</a>
        </div>
        <div id="faqAccordionMount" class="faq-accordion-list"></div>
      </section>

      <section class="section-block">
        <div class="section-head">
          <div>
            <div class="section-eyebrow">Begrippenlijst · AI Safety &amp; Competing-Risks</div>
            <h2 class="section-h2">Wetenschappelijke &amp; Technische Termen (<span id="glossaryCountBadge">${GLOSSARY_TERMS.length}</span>)</h2>
          </div>
          <a class="btn-pill-dark desktop-only-3d" href="${withBase("/motorkap")}" data-link>Bekijk live in 3D Motorkap</a>
        </div>
        <div id="glossaryGridMount" class="glossary-grid"></div>
      </section>
    </div>
  `;

  function matchesFilter(item, fields) {
    if (activeCategory !== "Alles" && item.category !== activeCategory) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const haystack = fields.join(" ").toLowerCase();
    return haystack.includes(q);
  }

  function renderLists() {
    const filteredFaqs = FAQ_ITEMS.filter((item) =>
      matchesFilter(item, [item.question, item.answer, item.category])
    );
    const filteredTerms = GLOSSARY_TERMS.filter((t) =>
      matchesFilter(t, [t.term, t.symbol, t.summary, t.application, t.category])
    );

    const faqCountEl = document.getElementById("faqCountBadge");
    const glossaryCountEl = document.getElementById("glossaryCountBadge");
    if (faqCountEl) faqCountEl.textContent = String(filteredFaqs.length);
    if (glossaryCountEl) glossaryCountEl.textContent = String(filteredTerms.length);

    const faqMount = document.getElementById("faqAccordionMount");
    if (faqMount) {
      if (filteredFaqs.length === 0) {
        faqMount.innerHTML = `<div class="gray-card" style="color:var(--color-basic-5);">Geen veelgestelde vragen gevonden voor deze zoekopdracht.</div>`;
      } else {
        faqMount.innerHTML = filteredFaqs
          .map((item) => {
            const isOpen = openFaqIds.has(item.id) || searchQuery.trim().length > 0;
            return `
              <div class="faq-item ${isOpen ? "open" : ""}">
                <button type="button" class="faq-trigger" data-faq-toggle="${escapeHtml(item.id)}" aria-expanded="${isOpen ? "true" : "false"}">
                  <span class="faq-trigger-text">
                    <span class="faq-cat-kicker">${escapeHtml(item.category)}</span>
                    <span class="faq-question">${escapeHtml(item.question)}</span>
                  </span>
                  <span class="mono" style="font-size:13px; color:var(--color-basic-5);">${isOpen ? "&#9650;" : "&#9660;"}</span>
                </button>
                ${isOpen ? `<div class="faq-answer"><p>${escapeHtml(item.answer)}</p></div>` : ""}
              </div>
            `;
          })
          .join("");

        faqMount.querySelectorAll("[data-faq-toggle]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-faq-toggle");
            if (openFaqIds.has(id)) openFaqIds.delete(id);
            else openFaqIds.add(id);
            renderLists();
          });
        });
      }
    }

    const glossaryMount = document.getElementById("glossaryGridMount");
    if (glossaryMount) {
      if (filteredTerms.length === 0) {
        glossaryMount.innerHTML = `<div class="gray-card" style="color:var(--color-basic-5);">Geen wetenschappelijke termen gevonden voor deze zoekopdracht.</div>`;
      } else {
        glossaryMount.innerHTML = filteredTerms
          .map((t) => `
            <article class="glossary-card">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
                <span class="tag" style="background:${escapeHtml(t.accent)}; border-color:${escapeHtml(t.accent)}; color:#FFFFFF;">${escapeHtml(t.category)}</span>
              </div>
              <h3 class="display" style="font-size:26px; margin:2px 0 0; line-height:1.1;">${escapeHtml(t.term)}</h3>
              <div class="glossary-symbol">${escapeHtml(t.symbol)}</div>
              <p style="font-size:14px; color:var(--color-basic-5); line-height:1.55; margin:0;">
                ${escapeHtml(t.summary)}
              </p>
              <div class="glossary-apply">
                <strong>Op p-doom.be:</strong> ${escapeHtml(t.application)}
              </div>
            </article>
          `)
          .join("");
      }
    }
  }

  document.getElementById("faqSearchInput")?.addEventListener("input", (e) => {
    searchQuery = e.target.value || "";
    renderLists();
  });

  mainEl.querySelectorAll("[data-faq-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.getAttribute("data-faq-cat") || "Alles";
      mainEl.querySelectorAll("[data-faq-cat]").forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderLists();
    });
  });

  renderLists();

  return { destroy() {} };
}
