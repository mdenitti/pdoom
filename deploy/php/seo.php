<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

/**
 * Canonical team member list matching src/client/data/team.js.
 */
function pdoom_seo_team_members(): array
{
    return [
        [
            'slug' => 'arda-aydemir',
            'name' => 'Arda Aydemir',
            'role' => 'Cursist',
            'focus' => 'Full-stack webarchitectuur & AI-automatisering',
        ],
        [
            'slug' => 'brett-brulez',
            'name' => 'Brett Brulez',
            'role' => 'Cursist',
            'focus' => 'Backend-integraties & dataworkflows',
        ],
        [
            'slug' => 'jeroen-pauwels',
            'name' => 'Jeroen Pauwels',
            'role' => 'Cursist',
            'focus' => 'AI-automatisering, softwarearchitectuur & interactieve data-applicaties',
        ],
        [
            'slug' => 'joachim-vandeuren',
            'name' => 'Joachim Vandeuren',
            'role' => 'Cursist',
            'focus' => 'AI-gedreven zoeksystemen & frontend interactiviteit',
        ],
        [
            'slug' => 'lily-stockmans',
            'name' => 'Lily Stockmans',
            'role' => 'Cursist',
            'focus' => 'UI/UX-vormgeving & educatieve storytelling',
        ],
        [
            'slug' => 'maarten-hoebeke',
            'name' => 'Maarten Hoebeke',
            'role' => 'Cursist',
            'focus' => 'Full-stack engineering, datamodellering, API-integraties & automatiseringspipelines',
        ],
        [
            'slug' => 'naomi-moschonas',
            'name' => 'Naomi Moschonas',
            'role' => 'Cursist',
            'focus' => 'Frontend-architectuur & publieksinteractie',
        ],
        [
            'slug' => 'narayan-sysmans',
            'name' => 'Narayan Sysmans',
            'role' => 'Cursist',
            'focus' => 'AI-workflows, prompts & model-evaluatie',
        ],
        [
            'slug' => 'robin-machiels',
            'name' => 'Robin Machiels',
            'role' => 'Cursist',
            'focus' => 'Full-stack applicatieontwikkeling & datavisualisatie',
        ],
        [
            'slug' => 'ruben-massart',
            'name' => 'Ruben Massart',
            'role' => 'Cursist',
            'focus' => 'Systeemintegratie & geautomatiseerde pipelines',
        ],
        [
            'slug' => 'timothy-maree',
            'name' => 'Timothy Maree',
            'role' => 'Cursist',
            'focus' => 'Webdevelopment, testing & AI-tooling',
        ],
        [
            'slug' => 'wesley-bogaerts',
            'name' => 'Wesley Bogaerts',
            'role' => 'Cursist',
            'focus' => 'Full-stack development & interactieve webapps',
        ],
        [
            'slug' => 'wesley-vaes',
            'name' => 'Wesley Vaes',
            'role' => 'Cursist',
            'focus' => 'Thema 1: Live Nieuws-pipeline, 72u-Clustering & 3-run LLM-classificatie',
        ],
        [
            'slug' => 'massimo-de-nittis',
            'name' => 'Massimo De Nittis',
            'role' => 'Docent',
            'focus' => 'Begeleidend docent, architectuur & Agentic Coding',
        ],
    ];
}

function pdoom_seo_site_origin(array $config): string
{
    $raw = trim((string) ($config['siteUrl'] ?? 'https://p-doom.be'));
    if ($raw === '') {
        return 'https://p-doom.be';
    }
    $origin = rtrim($raw, '/');
    $basePath = rtrim((string) ($config['basePath'] ?? ''), '/');
    if ($basePath !== '' && !str_ends_with($origin, $basePath)) {
        return $origin . $basePath;
    }
    return $origin;
}

function pdoom_seo_format_lastmod(mixed $raw): ?string
{
    if ($raw === null) {
        return null;
    }
    if (is_int($raw) || is_float($raw) || (is_string($raw) && preg_match('/^\d+(?:\.\d+)?$/', trim($raw)) === 1)) {
        $num = (float) $raw;
        if ($num <= 0) {
            return null;
        }
        $ts = $num > 100000000000 ? (int) floor($num / 1000.0) : (int) floor($num);
        return gmdate('Y-m-d\TH:i:s\Z', $ts);
    }

    $str = trim((string) $raw);
    if ($str === '') {
        return null;
    }
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $str) === 1) {
        return $str;
    }
    if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $str) === 1) {
        $str = str_replace(' ', 'T', $str) . 'Z';
    }
    $ts = strtotime($str);
    if ($ts === false || $ts <= 0) {
        return null;
    }
    return gmdate('Y-m-d\TH:i:s\Z', $ts);
}

function pdoom_seo_max_lastmod(mixed ...$candidates): ?string
{
    $bestTs = -1;
    $bestVal = null;
    foreach ($candidates as $candidate) {
        $formatted = pdoom_seo_format_lastmod($candidate);
        if ($formatted === null) {
            continue;
        }
        $tsInput = preg_match('/^\d{4}-\d{2}-\d{2}$/', $formatted) === 1
            ? $formatted . 'T00:00:00Z'
            : $formatted;
        $ts = strtotime($tsInput);
        if ($ts !== false && $ts > $bestTs) {
            $bestTs = $ts;
            $bestVal = $formatted;
        }
    }
    return $bestVal;
}

function pdoom_build_sitemap_entries(PDO $db, array $config): array
{
    $origin = pdoom_seo_site_origin($config);
    $staticFallback = '2026-12-16';

    $latestSnapshot = $db->query('SELECT MAX(snapshot_date) FROM daily_snapshots')->fetchColumn();
    $latestEvent = $db->query("SELECT MAX(COALESCE(NULLIF(fetched_at, ''), occurred_at)) FROM events WHERE status != 'rejected'")->fetchColumn();
    $latestMilestone = $db->query('SELECT MAX(occurred_on) FROM milestones WHERE is_active = 1')->fetchColumn();
    $latestVote = $db->query('SELECT MAX(updated_at) FROM public_votes')->fetchColumn();

    $entries = [
        [
            'loc' => $origin . '/',
            'lastmod' => pdoom_seo_max_lastmod($latestSnapshot, $latestEvent, $staticFallback),
            'changefreq' => 'daily',
            'priority' => '1.0',
        ],
        [
            'loc' => $origin . '/cijfers',
            'lastmod' => pdoom_seo_max_lastmod($latestSnapshot, $latestEvent, $staticFallback),
            'changefreq' => 'daily',
            'priority' => '0.9',
        ],
        [
            'loc' => $origin . '/stem',
            'lastmod' => pdoom_seo_max_lastmod($latestVote, $latestSnapshot, $staticFallback),
            'changefreq' => 'daily',
            'priority' => '0.9',
        ],
        [
            'loc' => $origin . '/motorkap',
            'lastmod' => pdoom_seo_max_lastmod($latestEvent, $latestSnapshot, $staticFallback),
            'changefreq' => 'daily',
            'priority' => '0.8',
        ],
        [
            'loc' => $origin . '/verloop',
            'lastmod' => pdoom_seo_max_lastmod($latestSnapshot, $latestMilestone, $staticFallback),
            'changefreq' => 'daily',
            'priority' => '0.8',
        ],
        [
            'loc' => $origin . '/methode',
            'lastmod' => pdoom_seo_max_lastmod($latestSnapshot, $staticFallback),
            'changefreq' => 'weekly',
            'priority' => '0.8',
        ],
        [
            'loc' => $origin . '/faq',
            'lastmod' => $staticFallback,
            'changefreq' => 'weekly',
            'priority' => '0.8',
        ],
        [
            'loc' => $origin . '/api',
            'lastmod' => $staticFallback,
            'changefreq' => 'weekly',
            'priority' => '0.8',
        ],
        [
            'loc' => $origin . '/team',
            'lastmod' => $staticFallback,
            'changefreq' => 'monthly',
            'priority' => '0.7',
        ],
    ];

    foreach (pdoom_seo_team_members() as $member) {
        $entries[] = [
            'loc' => $origin . '/team/' . rawurlencode($member['slug']),
            'lastmod' => $staticFallback,
            'changefreq' => 'monthly',
            'priority' => '0.6',
        ];
    }

    $evStmt = $db->query("
        SELECT slug, COALESCE(NULLIF(fetched_at, ''), occurred_at) AS lastmod
        FROM events
        WHERE status NOT IN ('rejected', 'archived')
        ORDER BY occurred_at DESC, id DESC
    ");
    foreach ($evStmt->fetchAll() as $row) {
        $slug = trim((string) ($row['slug'] ?? ''));
        if ($slug === '') {
            continue;
        }
        $entries[] = [
            'loc' => $origin . '/gebeurtenis/' . rawurlencode($slug),
            'lastmod' => pdoom_seo_format_lastmod($row['lastmod'] ?? null),
            'changefreq' => 'weekly',
            'priority' => '0.7',
        ];
    }

    return $entries;
}

function pdoom_render_sitemap_xml(PDO $db, array $config): string
{
    $entries = pdoom_build_sitemap_entries($db, $config);
    $lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ];

    foreach ($entries as $entry) {
        $lines[] = '  <url>';
        $lines[] = '    <loc>' . htmlspecialchars((string) $entry['loc'], ENT_QUOTES | ENT_XML1, 'UTF-8') . '</loc>';
        if (!empty($entry['lastmod'])) {
            $lines[] = '    <lastmod>' . htmlspecialchars((string) $entry['lastmod'], ENT_QUOTES | ENT_XML1, 'UTF-8') . '</lastmod>';
        }
        if (!empty($entry['changefreq'])) {
            $lines[] = '    <changefreq>' . htmlspecialchars((string) $entry['changefreq'], ENT_QUOTES | ENT_XML1, 'UTF-8') . '</changefreq>';
        }
        if (!empty($entry['priority'])) {
            $lines[] = '    <priority>' . htmlspecialchars((string) $entry['priority'], ENT_QUOTES | ENT_XML1, 'UTF-8') . '</priority>';
        }
        $lines[] = '  </url>';
    }

    $lines[] = '</urlset>';
    return implode("\n", $lines) . "\n";
}

function pdoom_render_robots_txt(array $config): string
{
    $origin = pdoom_seo_site_origin($config);
    return implode("\n", [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        '',
        'Sitemap: ' . $origin . '/sitemap.xml',
        '',
    ]);
}

function pdoom_seo_truncate(string $text, int $maxLen = 158): string
{
    $clean = trim((string) preg_replace('/\s+/', ' ', $text));
    if ($clean === '') {
        return '';
    }
    if (mb_strlen($clean, 'UTF-8') <= $maxLen) {
        return $clean;
    }
    return rtrim(mb_substr($clean, 0, $maxLen - 3, 'UTF-8')) . '...';
}

function pdoom_resolve_spa_seo(array $config, string $logicalPath): array
{
    $origin = pdoom_seo_site_origin($config);
    $clean = rtrim($logicalPath, '/');
    if ($clean === '') {
        $clean = '/';
    }

    $defaultMeta = [
        'status' => 200,
        'title' => 'p-doom.be · SyntraPXL Full stack & AI automation developer',
        'description' => 'p-doom.be: Vlaamse openbare AI-risico-index, Competing-Risks aftelklok en publiekspeiling door cursisten Full stack & AI automation developer van SyntraPXL.',
        'canonical' => $origin . '/',
        'ogType' => 'website',
        'robots' => null,
    ];

    if ($clean === '/') {
        return $defaultMeta;
    }

    $staticRoutes = [
        '/cijfers' => [
            'title' => "Alle cijfers, scenario's & nieuwsbronnen · p-doom.be",
            'description' => "Het volledige p-doom.be dashboard met vier AI-toekomstscenario's, 3D Motorkap, AI-2027 en alle doorzoekbare AI-gebeurtenissen.",
        ],
        '/motorkap' => [
            'title' => '3D Motorkap · p-doom.be AI-risicoradar',
            'description' => 'Verken de interactieve 3D Motorkap van p-doom.be met negen AI-risicothema\'s, nieuwsbakens en Competing-Risks scenario\'s.',
        ],
        '/verloop' => [
            'title' => 'Historisch Verloop (2023-2026) · p-doom.be',
            'description' => 'Volg de tijdlijn van p(doom), Competing-Risks T50-aftelklok en grote AI-veiligheidsmijlpalen tussen 2023 en 2026.',
        ],
        '/methode' => [
            'title' => 'Methode & Competing-Risks Wiskunde · p-doom.be',
            'description' => 'Hoe p-doom.be vier AI-toekomstscenario\'s (Regie, Gouden Kooi, Mierenhoop, Doom) modelleert met Cox-risico\'s en Bayesiaanse updates.',
        ],
        '/faq' => [
            'title' => 'FAQ & Begrippenlijst · p-doom.be',
            'description' => 'Antwoorden op veelgestelde vragen over p(doom), p(zoo), T50, LLM-classificatie en de publieksstemming op p-doom.be.',
        ],
        '/api' => [
            'title' => 'Publieke API & Live Badge · p-doom.be',
            'description' => 'Gratis open JSON-API zonder API-key en embeddable SVG-badge voor de p(doom) AI Risico-index onder CC BY 4.0.',
        ],
        '/stem' => [
            'title' => 'Publiekspeiling: Stem over AI & p(doom) · p-doom.be',
            'description' => 'Breng anoniem je stem uit op p-doom.be en vergelijk het publieksoordeel met het dagelijkse AI-nieuwsmodel.',
        ],
        '/team' => [
            'title' => 'Team SyntraPXL · p-doom.be',
            'description' => 'Maak kennis met de 13 cursisten en docent Full stack & AI automation developer bij SyntraPXL achter p-doom.be.',
        ],
    ];

    if (isset($staticRoutes[$clean])) {
        return array_merge($defaultMeta, $staticRoutes[$clean], [
            'canonical' => $origin . $clean,
        ]);
    }

    if ($clean === '/stem/algemeen') {
        return array_merge($defaultMeta, $staticRoutes['/stem'], [
            'canonical' => $origin . '/stem',
        ]);
    }

    if ($clean === '/admin') {
        return array_merge($defaultMeta, [
            'title' => 'Redactie & Pipeline Beheer · p-doom.be',
            'description' => 'Beheerconsole voor de nieuws-pipeline, mijlpalen en redactionele correcties van p-doom.be.',
            'canonical' => $origin . '/admin',
            'robots' => 'noindex, nofollow',
        ]);
    }

    if (preg_match('#^/team/([^/]+)$#', $clean, $m) === 1) {
        $slug = strtolower(trim(urldecode($m[1])));
        foreach (pdoom_seo_team_members() as $member) {
            if ($member['slug'] === $slug) {
                return array_merge($defaultMeta, [
                    'title' => $member['name'] . ' (' . $member['role'] . ') · Team p-doom.be',
                    'description' => pdoom_seo_truncate($member['name'] . ', ' . $member['role'] . ' Full stack & AI automation developer bij SyntraPXL. Focus: ' . $member['focus'] . '.'),
                    'canonical' => $origin . '/team/' . rawurlencode($member['slug']),
                    'ogType' => 'profile',
                ]);
            }
        }
        return array_merge($defaultMeta, [
            'status' => 404,
            'title' => 'Teamlid niet gevonden · p-doom.be',
            'description' => 'Het opgevraagde teamprofiel werd niet gevonden op p-doom.be.',
            'canonical' => $origin . '/team',
            'robots' => 'noindex, follow',
        ]);
    }

    if (preg_match('#^/stem/([^/]+)/live$#', $clean, $m) === 1) {
        $groupSlug = rawurlencode(urldecode($m[1]));
        return array_merge($defaultMeta, [
            'title' => 'Live Klasbord · p-doom.be',
            'description' => 'Realtime stemstand en QR-klasbord van p-doom.be.',
            'canonical' => $origin . '/stem/' . $groupSlug . '/live',
            'robots' => 'noindex, nofollow',
        ]);
    }

    if (preg_match('#^/stem/([^/]+)$#', $clean, $m) === 1) {
        $groupSlug = rawurlencode(urldecode($m[1]));
        return array_merge($defaultMeta, [
            'title' => 'Klasstemming · p-doom.be',
            'description' => 'Breng je stem uit in deze klas- of groepspeiling op p-doom.be.',
            'canonical' => $origin . '/stem/' . $groupSlug,
            'robots' => 'noindex, follow',
        ]);
    }

    if (preg_match('#^/gebeurtenis/([^/]+)$#', $clean, $m) === 1) {
        $slug = trim(urldecode($m[1]));
        try {
            $db = pdoom_open_db($config['dbPath']);
            $st = $db->prepare('
                SELECT e.*, t.name AS theme_name
                FROM events e
                LEFT JOIN themes t ON t.id = e.primary_theme_id
                WHERE e.slug = ? LIMIT 1
            ');
            $st->execute([$slug]);
            $ev = $st->fetch();
            if ($ev) {
                $descSource = trim((string) ($ev['summary_nl'] ?? '')) !== ''
                    ? (string) $ev['summary_nl']
                    : (string) ($ev['rationale_nl'] ?? $defaultMeta['description']);
                return array_merge($defaultMeta, [
                    'title' => trim((string) $ev['title_nl']) . ' · p-doom.be',
                    'description' => pdoom_seo_truncate(pdoom_plain_text($descSource)),
                    'canonical' => $origin . '/gebeurtenis/' . rawurlencode((string) $ev['slug']),
                    'ogType' => 'article',
                    'body' => pdoom_seo_event_body($db, $ev),
                ]);
            }
        } catch (Throwable) {
            // Fall through to 404 metadata when DB lookup fails
        }
        return array_merge($defaultMeta, [
            'status' => 404,
            'title' => 'Gebeurtenis niet gevonden · p-doom.be',
            'description' => 'De opgevraagde AI-gebeurtenis werd niet gevonden op p-doom.be.',
            'canonical' => $origin . '/',
            'robots' => 'noindex, follow',
        ]);
    }

    return array_merge($defaultMeta, [
        'status' => 404,
        'title' => 'Pagina niet gevonden · p-doom.be',
        'description' => $defaultMeta['description'],
        'canonical' => $origin . '/',
        'robots' => 'noindex, follow',
    ]);
}

/**
 * Inhoud van een gebeurtenis als HTML, zodat zoekmachines de pagina zonder JavaScript kunnen lezen.
 * De app vervangt dit blok zodra ze geladen is door dezelfde inhoud.
 */
function pdoom_seo_event_body(PDO $db, array $ev): string
{
    $esc = static fn(mixed $v): string => htmlspecialchars((string) $v, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $scores = static function (array $row): string {
        $parts = [];
        foreach (['Gov' => 'gov_score', 'Zoo' => 'zoo_score', 'Mier' => 'mier_score', 'Doom' => 'doom_score'] as $label => $col) {
            $n = (int) ($row[$col] ?? 0);
            $parts[] = $label . ' ' . ($n > 0 ? '+' : '') . $n;
        }
        return implode(' · ', $parts);
    };

    $assSt = $db->prepare('SELECT * FROM assessments WHERE event_id = ? ORDER BY run_index ASC');
    $assSt->execute([(int) $ev['id']]);
    $artSt = $db->prepare('SELECT title, canonical_url, publisher FROM articles WHERE event_id = ? ORDER BY published_at DESC');
    $artSt->execute([(int) $ev['id']]);

    $summary = trim((string) $ev['summary_nl']) !== '' ? $ev['summary_nl'] : $ev['rationale_nl'];
    $out = '<main class="section-block"><article class="white-card">'
        . '<p><a href="/cijfers">Terug naar alle cijfers</a></p>'
        . '<p>' . $esc($ev['theme_name'] ?? '') . ' · ' . $esc(substr((string) $ev['occurred_at'], 0, 10)) . '</p>'
        . '<h1 class="display event-detail-headline">' . $esc($ev['title_nl']) . '</h1>'
        . '<p>' . $esc(pdoom_plain_text((string) $summary)) . '</p>'
        . '<h2>Geaggregeerde mediaan-scores en motivering</h2>'
        . '<p>' . $scores($ev) . '</p><p>' . $esc($ev['rationale_nl']) . '</p>'
        . '<h2>Drie onafhankelijke beoordelingen naast elkaar</h2>';
    foreach ($assSt->fetchAll() as $run) {
        $raw = pdoom_parse_json($run['raw_json'] ?? '{}', []);
        $out .= '<h3>Run #' . (int) $run['run_index'] . '</h3><p>' . $scores($run) . '</p>'
            . '<p>' . $esc($raw['rationale'] ?? ($raw['rationale_nl'] ?? '')) . '</p>';
    }
    $out .= '<h2>Bronartikelen</h2><ul>';
    foreach ($artSt->fetchAll() as $art) {
        $url = (string) $art['canonical_url'];
        $label = $esc($art['title']) . ' (' . $esc($art['publisher'] ?: 'Onbekende uitgever') . ')';
        $out .= preg_match('#^https?://#i', $url) === 1
            ? '<li><a href="' . $esc($url) . '" rel="noopener noreferrer">' . $label . '</a></li>'
            : '<li>' . $label . '</li>';
    }
    return $out . '</ul></article></main>';
}

function pdoom_inject_spa_seo(string $html, array $meta): string
{
    // $ en \ hebben een betekenis in preg_replace, dus een titel met "$40 miljard" moet ontsnapt worden
    $esc = static fn(string $v): string => addcslashes(htmlspecialchars($v, ENT_QUOTES | ENT_HTML5, 'UTF-8'), '\\$');

    $title = $esc((string) ($meta['title'] ?? ''));
    $desc = $esc((string) ($meta['description'] ?? ''));
    $canonical = $esc((string) ($meta['canonical'] ?? 'https://p-doom.be/'));
    $ogType = $esc((string) ($meta['ogType'] ?? 'website'));

    $html = preg_replace('/<title>.*?<\/title>/is', '<title>' . $title . '</title>', $html, 1) ?? $html;
    $html = preg_replace(
        '/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i',
        '<meta name="description" content="' . $desc . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i',
        '<link rel="canonical" href="' . $canonical . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/i',
        '<meta property="og:type" content="' . $ogType . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i',
        '<meta property="og:url" content="' . $canonical . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i',
        '<meta property="og:title" content="' . $title . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i',
        '<meta property="og:description" content="' . $desc . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i',
        '<meta name="twitter:title" content="' . $title . '" />',
        $html,
        1
    ) ?? $html;
    $html = preg_replace(
        '/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i',
        '<meta name="twitter:description" content="' . $desc . '" />',
        $html,
        1
    ) ?? $html;

    if (($meta['body'] ?? '') !== '') {
        $html = str_replace('<div id="app"></div>', '<div id="app">' . $meta['body'] . '</div>', $html);
    }

    $robots = trim((string) ($meta['robots'] ?? ''));
    if ($robots !== '') {
        $robotsTag = '<meta name="robots" content="' . $esc($robots) . '" />';
        if (preg_match('/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i', $html) === 1) {
            $html = preg_replace('/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i', $robotsTag, $html, 1) ?? $html;
        } else {
            $html = preg_replace(
                '/(<meta\s+name="description"\s+content="[^"]*"\s*\/?>)/i',
                "$1\n  " . $robotsTag,
                $html,
                1
            ) ?? $html;
        }
    }

    return $html;
}

function pdoom_notify_indexnow(array $config, array $urls): array
{
    $key = trim((string) ($config['indexnowKey'] ?? ''));
    if ($key === '' || strtolower($key) === 'off') {
        return ['skipped' => true, 'reason' => 'indexnow_key_disabled', 'submitted' => 0];
    }
    if (!function_exists('curl_init')) {
        return ['skipped' => true, 'reason' => 'curl_unavailable', 'submitted' => 0];
    }

    $origin = pdoom_seo_site_origin($config);
    $originParts = @parse_url($origin);
    $host = strtolower((string) ($originParts['host'] ?? 'p-doom.be'));
    if ($host === '' || $host === 'localhost' || $host === '127.0.0.1') {
        return ['skipped' => true, 'reason' => 'non_public_host', 'submitted' => 0];
    }

    $cleanUrls = [];
    foreach ($urls as $rawUrl) {
        $u = trim((string) $rawUrl);
        if ($u === '') {
            continue;
        }
        if (str_starts_with($u, '/')) {
            $u = $origin . $u;
        }
        $uHost = strtolower((string) (@parse_url($u, PHP_URL_HOST) ?? ''));
        if ($uHost === $host) {
            $cleanUrls[$u] = true;
        }
    }

    $urlList = array_keys($cleanUrls);
    if (!$urlList) {
        return ['skipped' => true, 'reason' => 'empty_url_list', 'submitted' => 0];
    }

    $keyLocation = $origin . '/' . rawurlencode($key) . '.txt';
    $submitted = 0;
    $lastStatus = 0;
    $lastError = null;
    $allOk = true;

    foreach (array_chunk($urlList, 10000) as $chunk) {
        $payload = json_encode([
            'host' => $host,
            'key' => $key,
            'keyLocation' => $keyLocation,
            'urlList' => $chunk,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $ch = curl_init('https://api.indexnow.org/indexnow');
        if ($ch === false) {
            return ['ok' => false, 'status' => 0, 'submitted' => $submitted, 'error' => 'curl_init_failed'];
        }

        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json; charset=utf-8',
                'Accept: application/json, text/plain',
            ],
        ]);
        $resp = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        $lastStatus = $status;
        if ($resp === false || $status < 200 || $status >= 300) {
            $allOk = false;
            $lastError = $curlErr !== '' ? $curlErr : ('HTTP ' . $status . ': ' . substr((string) $resp, 0, 200));
        } else {
            $submitted += count($chunk);
        }
    }

    return [
        'ok' => $allOk,
        'status' => $lastStatus,
        'submitted' => $submitted,
        'error' => $lastError,
    ];
}
