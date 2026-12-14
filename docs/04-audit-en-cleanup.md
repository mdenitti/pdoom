# Audit en cleanup van de repo (13 december 2026)

## Samenvatting

- **Security:** 1 kritiek lek (de server gaf `.env` met de API-keys gewoon vrij via `GET /.env`), 1 hoog risico (elke website kon de LLM-endpoints aanroepen op kosten van de server-key) en een XSS in de stemmodule. Alle drie zijn opgelost en getest, net als vijf kleinere punten. De open punten staan onderaan de securitysectie.
- **Beleving:** de drie versies tonen boven de vouw meer dan twintig elementen die allemaal even luid roepen. Er is een nieuwe, opgeschoonde versie in `massimoDeNittis/` met een boodschap per scherm. Die hergebruikt de engine van `wesleyVaes/js` en dupliceert geen rekenlogica.
- **Onder de motorkap:** de nieuwe versie bevat een eerste animatie die de echte pipeline in de browser draait. Onderaan staan suggesties om die verder uit te bouwen.
- **Tests:** `npm test` draait beide suites (7 + 12 tests, alles groen).

---

## 1. Security

### Opgelost

| # | Ernst | Waar | Probleem | Oplossing |
|---|---|---|---|---|
| 1 | Kritiek | `wesleyVaes/server.js` | De statische server gaf elk bestand in de map vrij, ook `.env`, `server.js` en `tests/`. `GET /.env` gaf letterlijk `GEMINI_API_KEY=...` terug. Getest en bevestigd. | Allowlist: enkel `/`, `/index.html`, `/js/*.js` en afbeeldingen in `img/` of `assets/`. De rest geeft 404. |
| 2 | Hoog | `wesleyVaes/server.js` | `Access-Control-Allow-Origin: *` samen met server-side API-keys. Een gewone `GET /api/events?live=1` (zelfs via een `<img>`-tag op een andere website) liet de server betaalde LLM-calls doen. De server luisterde bovendien op alle netwerkinterfaces. | Cross-site aanroepen geweigerd via `Origin` en `Sec-Fetch-Site`. Externe origins enkel via `ALLOWED_ORIGINS`. Standaard `HOST=127.0.0.1`. |
| 3 | Middel | `jeroen/index.html` | Stored XSS: een groepsnaam als `<img src=x onerror=...>` werd uitgevoerd in de groepskiezer en het auditlog. Via `localStorage` en `BroadcastChannel` ging dat ook naar andere tabs, zoals het klasbord op het digibord. Getest en bevestigd. | `esc()` op alle gebruikersinvoer in `innerHTML`. Opnieuw getest: de payload voert niet meer uit. |
| 4 | Middel | `wesleyVaes/js/pipeline.js` | De Gemini-key stond in de URL (`?key=...`). URL's komen terecht in proxy-, server- en foutlogs. | Key in de header `x-goog-api-key`. Tests aangepast. |
| 5 | Middel | `wesleyVaes/js/api-engine.js` | Geen limiet op het aantal artikels per classify-request. Elke cluster kost 3 LLM-calls, dus 1 MB JSON kon honderden betaalde calls opleveren. | Maximum 60 artikels per batch. |
| 6 | Laag | `wesleyVaes/server.js` | Interne foutmeldingen (500) gingen ongefilterd naar de client. | Bij 500 een generieke melding. De details gaan naar de serverlog. |
| 7 | Laag | `wesleyVaes/server.js` | Geen security headers. | `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` en een strikte CSP (`script-src 'self'`). De UI is nagekeken: geen CSP-fouten. |
| 8 | Laag | repo | Geen `.gitignore`, `.DS_Store` stond in git. Een `.env` kon dus per ongeluk mee gecommit worden. | `.gitignore` toegevoegd, `.DS_Store` verwijderd, `wesleyVaes/.env.example` toegevoegd. |

### Wat al goed zat

- `wesleyVaes/js/app.js` escapet consequent met `escapeHtml` en laat enkel http(s)-links toe via `safeUrl`.
- De bronnen voor live nieuws zijn een vaste lijst: een gebruiker kan geen eigen URL laten ophalen (geen SSRF).
- Er zijn checks tegen path traversal, een bodylimiet van 1 MB en timeouts op uitgaande fetches.
- LLM-output wordt tegen een strikt JSON-schema gevalideerd.
- Er zijn geen npm-dependencies, dus ook geen supply-chainrisico.

### Nog open (bewust niet aangepast)

1. **API-keys via de browser.** Het formulier stuurt keys als header naar de server. Lokaal is dat prima, maar in productie mogen keys alleen server-side bestaan.
2. **Prompt injection.** Artikeltekst gaat ongefilterd in de prompt. Het schema beperkt de schade, maar een artikel kan de scores nog altijd sturen. Voorstel: artikeltekst tussen duidelijke scheidingstekens zetten, het model expliciet vragen om die tekst als data te behandelen, en scores die sterk afwijken van het bronprofiel markeren.
3. **Stemmen zijn client-side.** Het token in `localStorage` is met een privévenster te omzeilen. In Laravel: rate limiting, een gezouten hash van IP plus user agent, CSRF en `throttle`-middleware.
4. **`/api/votes` en `/api/pipeline/reset` hebben geen authenticatie.** Iedereen op het netwerk kan stemmen of alles resetten. Reset hoort achter een admin-token.
5. **Google Fonts.** Volgens de GDPR-rechtspraak is zelf hosten veiliger.
6. **`docs/prototype.html` en `jeroen/`** bouwen nog veel HTML met template strings. Vandaag zit daar geen gebruikersinvoer in, maar het patroon is fragiel. Neem bij de Laravel-port Blade met `{{ }}`.

---

## 2. Kwaliteit en structuur

- **Drie kopieën van dezelfde hero.** `docs/prototype.html` (146 KB), `wesleyVaes/index.html` (84 KB) en `jeroen/index.html` (88 KB) bevatten grotendeels dezelfde CSS en markup. Het Cox-model staat twee keer in de code (`wesleyVaes/js/cox.js` en `jeroen/voting-engine.js`). Voorstel: maak `wesleyVaes/js` de enige bron van waarheid en bouw de stemlogica van Jeroen daar als module bovenop.
- **Het jaartal van de klok klopt niet.** `app.js` rekent `Math.round(2026 + T50)` en komt zo op 2032 uit. Gemeten vanaf 10 december 2026 valt de mediaan in maart 2033. De nieuwe versie rekent vanaf de echte datum.
- **Tests.** Goed opgezet, maar `node --test wesleyVaes/tests/` faalde omdat het een map is en geen bestand. Er is nu een `package.json` in de root met `npm test`.
- **`massimoDeNittis/index.htm`** was leeg en is vervangen door de nieuwe versie.

---

## 3. Beleving

### Wat er mis was

Op basis van screenshots op desktop (1440 px) en mobiel (390 px):

- **Te veel boven de vouw.** Twee metaregels, een zoekveld, vijf navigatielinks, drie even grote blokken (zwart, rood, donkerrood), een modusschakelaar, vier driverkaartjes, drie knoppen en een formule (`90%-tijdvenster: 0.5j - 27j`). Er is geen hiërarchie: alles schreeuwt even hard, dus niets valt op.
- **De kern verdrinkt.** Het enige getal dat telt (6,3 jaar) is even groot als de kop erboven.
- **Jargon vooraan.** Kolmogorov-som, Beta-BI, Cox competing-risks, z-waarden. Voor een krantenlezer of een leerling uit het middelbaar zegt dat niets en het schrikt af.
- **Stemmen zonder beloning.** De uitslag staat al vóór je stemt (kuddegedrag), en na je stem weet je niet wat jouw stem deed.
- **Monospace overal** maakt de pagina technisch en onrustig.
- **Mobiel.** De topbalk neemt vier regels in en het getal verschijnt pas na anderhalf scherm.
- **Zware embeds midden op de pagina.** De YouTube-iframe toont een zwart vlak zolang hij niet geladen is.

### Wat er veranderde (`massimoDeNittis/`)

- **Een boodschap per scherm, vijf schermen:** de klok, de stem, de vier toekomsten, onder de motorkap en het nieuws.
- **De klok** krijgt een enorm getal, een tikkende aftelling tot op de seconde en een balk met de vier scenario's. Verder niets.
- **De stem** staat op een volledig rood scherm met twee grote knoppen. De uitslag komt pas na je stem, samen met wat jij veranderde ("jouw stem zette het kantelpunt 2,5 dagen verder weg"), een deelknop en een link naar de I voted-kaart van Jeroen.
- **De vier toekomsten:** een groot percentage en een zin per scenario. Geen betrouwbaarheidsintervallen meer.
- **Het nieuws:** enkel de vier laatste gebeurtenissen, met in mensentaal wat ze deden (bv. "Crash-druk +2"). De volledige lijst, het verloop en de methode blijven in de volledige app.
- **Jargon** staat enkel nog op de methodepagina.
- **Titels** beginnen alleen met een hoofdletter, zonder uppercase.
- **Toegankelijkheid:** `prefers-reduced-motion` wordt gerespecteerd, er is een skiplink, focusstijlen zijn zichtbaar en het contrast is hoog.
- **Code:** 0 regels rekenlogica gedupliceerd. De pagina laadt `wesleyVaes/js/*.js`.

---

## 4. Onder de motorkap: de animatie

### Wat er nu staat

De animatie draait de **echte** pipeline (`PdoomPipeline.runClassificationPipeline` in simulatormodus, zonder API-key) op de demobatch van vijf artikels, en laat in zes stappen zien wat er gebeurt:

1. **Binnenhalen:** vijf artikelkaartjes schuiven binnen.
2. **Ontdubbelen:** de kopie met `?utm_source=...` licht rood op, de trackingcode wordt doorstreept en het kaartje valt weg (van 5 naar 4).
3. **Clusteren:** de kaartjes schuiven (FLIP-animatie) naar twee groepen: drie artikels over EU-handhaving binnen 72 uur, en het Wired-artikel apart.
4. **Drie keer beoordelen:** drie runs verschijnen na elkaar. Run 3 geeft een afwijkende kooi-druk (+1), die geel oplicht.
5. **Mediaan nemen:** per drijfveer de middelste score, met de formule `score x eensgezindheid x brongewicht / 1,5`. De uitschieter verdwijnt.
6. **De klok verschuift:** de drijfveerbalken bewegen, de scenariobalk herverdeelt zich en de klok rolt van 6,3 naar 9,3 jaar.

De animatie speelt automatisch zodra ze in beeld komt, kan gepauzeerd worden en elke stap is klikbaar. Met reduced motion speelt ze niet automatisch af.

### Suggesties, in volgorde van impact

1. **"Waarom bewoog de klok?"** Een klik op een gebeurtenis in het nieuwsoverzicht speelt de animatie af voor precies die gebeurtenis, met haar echte artikels en runs. Zo wordt de motorkap het antwoord op de vraag die elke bezoeker heeft.
2. **Scrollytelling in plaats van autoplay.** Het podium blijft vast staan (sticky) en elke stap is een stuk scrollen. Dat werkt beter op mobiel, de bezoeker bepaalt het tempo en niemand mist een stap.
3. **Saboteermodus voor de les.** Cursisten mogen een score van een run aanpassen of een brongewicht verschuiven, en zien dat de mediaan een enkele afwijkende run tegenhoudt. Dat is meteen lesmateriaal over robuustheid tegen prompt injection.
4. **Live-modus: "vandaag in de machine".** Dezelfde animatie, maar op de artikels van vandaag (`/api/events?live=1`). Begin met een vaste batch en schakel over wanneer de live fetch klaar is.
5. **Prompt en JSON openklappen.** In stap 4 een knop om het echte prompt en de ruwe JSON-respons te tonen. Voor cursisten is dat de sterkste les van het project.
6. **Tijdsverval als extra stap.** Een halfwaardetijd van 30 dagen en een venster van 90 dagen zijn nu onzichtbaar. Een stap waarin oude gebeurtenissen vervagen, maakt duidelijk waarom de klok ook zonder nieuws beweegt.
7. **Klasbord-variant.** Een fullscreen loop op het digibord, met de stemmen van de klas als zevende stap (de Bayes-update uit `jeroen/`).
8. **Deelbare eindframe.** De laatste stap exporteren als PNG van 1200 x 630 (hergebruik de canvascode van de I voted-kaart).
9. **Subtiel geluid** bij het verspringen van de klok, enkel opt-in.

Mijn advies: begin met 1 en 2. Daarmee wordt de animatie geen losse demo meer, maar een uitleg die bij elk stuk nieuws hoort.

---

## 5. Hoe draaien

```bash
npm run test:students    # testsuites van de studentmappen
npm run serve:static     # open http://127.0.0.1:8080/massimoDeNittis/ (enkel lokaal, enkel publieke bestanden)
npm run serve:wesley     # Wesley's app met API op http://127.0.0.1:3030 (keys in wesleyVaes/.env)
```

Gebruik geen `python3 -m http.server` in de root: die serveert de hele checkout, ook `wesleyVaes/.env`, op alle netwerkinterfaces.
