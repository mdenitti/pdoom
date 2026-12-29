<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/search.php';

function pdoom_canonicalize_url(string $rawUrl): string
{
    $trimmed = trim($rawUrl);
    if ($trimmed === '') {
        return '';
    }
    $parts = @parse_url($trimmed);
    if (!$parts || empty($parts['host'])) {
        return strtolower(preg_replace('/#.*$/', '', rtrim($trimmed, '/')) ?? $trimmed);
    }
    $scheme = strtolower($parts['scheme'] ?? 'https');
    $host = strtolower($parts['host']);
    $path = rtrim($parts['path'] ?? '', '/');
    $queryOut = [];
    if (!empty($parts['query'])) {
        parse_str($parts['query'], $qp);
        foreach ($qp as $k => $v) {
            $lk = strtolower((string) $k);
            if (str_starts_with($lk, 'utm_') || $lk === 'ref' || $lk === 'fbclid' || $lk === 'gclid') {
                continue;
            }
            $queryOut[$k] = $v;
        }
        ksort($queryOut);
    }
    $qs = $queryOut ? '?' . http_build_query($queryOut) : '';
    return "{$scheme}://{$host}{$path}{$qs}";
}

function pdoom_infer_source_category(string $url, string $fallback = 'newsletter_blog'): string
{
    $host = strtolower((string) (parse_url($url, PHP_URL_HOST) ?? ''));
    $tiers = [
        'official_policy' => ['europa.eu', 'gov.uk', 'aisi.gov.uk', 'nist.gov', 'whitehouse.gov', 'congress.gov', 'federalregister.gov', 'un.org', 'oecd.org', 'iso.org'],
        'research' => ['arxiv.org', 'nature.com', 'science.org', 'epoch.ai', 'governance.ai', 'rand.org', 'safe.ai', 'alignmentforum.org', 'openreview.net'],
        'quality_press' => ['reuters.com', 'ft.com', 'theguardian.com', 'bbc.com', 'nytimes.com', 'bloomberg.com', 'technologyreview.com', 'wired.com', 'tijd.be', 'standaard.be', 'knack.be', 'vrt.be', 'nrc.nl', 'arstechnica.com', 'theverge.com'],
        'newsletter_blog' => ['anthropic.com', 'openai.com', 'deepmind.google', 'blog.google', 'substack.com', 'transformernews.ai', 'importai.net', 'lesswrong.com', 'ai-2027.com'],
        'social_media' => ['x.com', 'twitter.com', 'bsky.app', 'reddit.com', 'mastodon.social', 'news.ycombinator.com'],
    ];
    foreach ($tiers as $cat => $domains) {
        foreach ($domains as $d) {
            if ($host === $d || str_ends_with($host, '.' . $d)) {
                return $cat;
            }
        }
    }
    return $fallback;
}

function pdoom_http_get(string $url, int $timeoutSec = 7): ?string
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 4,
        CURLOPT_TIMEOUT => $timeoutSec,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_USERAGENT => 'pdoom-be-bot/1.0 (+https://p-doom.be)',
    ]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($res === false || $code < 200 || $code >= 400) {
        return null;
    }
    return (string) $res;
}

function pdoom_http_post_json(string $url, array $headers, array $payload, int $timeoutSec = 20): ?array
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $ch = curl_init($url);
    $hdrLines = array_merge(['Content-Type: application/json'], $headers);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => $hdrLines,
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_TIMEOUT => $timeoutSec,
        CURLOPT_CONNECTTIMEOUT => 5,
    ]);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($res === false || $code < 200 || $code >= 300) {
        return null;
    }
    $decoded = json_decode((string) $res, true);
    return is_array($decoded) ? $decoded : null;
}

function pdoom_http_post_json_multi_detailed(array $requests, int $timeoutSec = 25): array
{
    if (!function_exists('curl_multi_init') || !$requests) {
        return [];
    }
    $mh = curl_multi_init();
    $handles = [];
    foreach ($requests as $idx => $req) {
        $ch = curl_init($req['url']);
        $hdrLines = array_merge(['Content-Type: application/json'], $req['headers'] ?? []);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => $hdrLines,
            CURLOPT_POSTFIELDS => json_encode($req['payload'], JSON_UNESCAPED_UNICODE),
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_CONNECTTIMEOUT => 6,
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[$idx] = $ch;
    }
    do {
        $status = curl_multi_exec($mh, $active);
        if ($active) {
            curl_multi_select($mh, 1.0);
        }
    } while ($active && $status === CURLM_OK);

    $results = [];
    foreach ($handles as $idx => $ch) {
        $raw = curl_multi_getcontent($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        if (is_array($decoded) && $code >= 200 && $code < 300) {
            $results[$idx] = [
                'ok' => true,
                'status' => $code,
                'data' => $decoded,
                'error' => null,
            ];
            continue;
        }
        $apiErr = is_array($decoded) && !empty($decoded['error']['message'])
            ? (string) $decoded['error']['message']
            : null;
        $errMsg = $curlErr !== ''
            ? $curlErr
            : ($apiErr !== null ? "HTTP {$code}: {$apiErr}" : ($code > 0 ? "HTTP {$code}" : 'Geen geldig JSON-antwoord'));
        $results[$idx] = [
            'ok' => false,
            'status' => $code,
            'data' => null,
            'error' => mb_substr($errMsg, 0, 140, 'UTF-8'),
        ];
    }
    curl_multi_close($mh);
    return $results;
}

function pdoom_http_post_json_multi(array $requests, int $timeoutSec = 25): array
{
    $detailed = pdoom_http_post_json_multi_detailed($requests, $timeoutSec);
    $out = [];
    foreach ($detailed as $idx => $entry) {
        $out[$idx] = $entry['ok'] ? $entry['data'] : null;
    }
    return $out;
}

/**
 * Gaat deze tekst over risico's, veiligheid of regulering van AI?
 * Bewust op volledige uitdrukkingen: een los woord zoals "misalignment" komt ook in papers over peer review voor.
 */
function pdoom_is_ai_risk_text(string $text): bool
{
    $ai = '(?:\bAI\b|artificial intelligence|\bA\.I\.|\bLLMs?\b|language models?|\bAGI\b|superintelligen\w*|frontier models?)';
    $risk = '(?:safety|existential|catastroph\w*|loss of control|shutdown\w*|scheming|sandbagging|decepti\w*|misalign\w*|alignment'
        . '|power.seeking|reward hacking|self.improv\w*|red.team\w*|jailbreak\w*|bioweapon\w*|cyberattack\w*|governance|regulat\w*|\bbill\b|treaty|audits?|disempower\w*|takeover)';
    return preg_match('/' . $ai . '/iu', $text) === 1 && preg_match('/' . $risk . '/iu', $text) === 1;
}

function pdoom_is_recent(string $iso, int $days = 7): bool
{
    $ts = strtotime($iso);
    return $ts !== false && $ts >= time() - $days * 86400;
}

/** @return list<array> */
function pdoom_fetch_google_news(string $q, int $max): array
{
    $url = 'https://news.google.com/rss/search?q=' . urlencode($q . ' when:3d') . '&hl=en-US&gl=US&ceid=US:en';
    $body = pdoom_http_get($url, 8);
    $xml = $body !== null ? @simplexml_load_string($body) : false;
    $out = [];
    if ($xml && isset($xml->channel->item)) {
        foreach ($xml->channel->item as $item) {
            if (count($out) >= $max) {
                break;
            }
            $title = trim((string) $item->title);
            $link = trim((string) $item->link);
            if ($title === '' || $link === '' || !pdoom_is_ai_risk_text($title)) {
                continue;
            }
            $out[] = [
                'title' => $title,
                'url' => $link,
                'publisher' => trim((string) ($item->source ?: 'Google News')),
                'source_category' => pdoom_infer_source_category($link, 'quality_press'),
                'published_at' => gmdate('c', strtotime((string) $item->pubDate) ?: time()),
                'summary' => mb_substr(pdoom_plain_text((string) ($item->description ?: $title)), 0, 320, 'UTF-8'),
            ];
        }
    }
    return $out;
}

/** Recente papers die in titel of abstract over AI-veiligheid gaan. @return list<array> */
function pdoom_fetch_arxiv(int $max): array
{
    $topics = ['AI safety', 'AI alignment', 'existential risk', 'loss of control', 'deceptive alignment', 'AI governance', 'catastrophic risk'];
    $q = '(cat:cs.AI OR cat:cs.CY OR cat:cs.LG OR cat:cs.CL) AND ('
        . implode(' OR ', array_map(static fn($t) => 'abs:"' . $t . '"', $topics)) . ')';
    $url = 'https://export.arxiv.org/api/query?search_query=' . urlencode($q)
        . '&sortBy=submittedDate&sortOrder=descending&max_results=' . ($max * 4);
    $body = pdoom_http_get($url, 12);
    $xml = $body !== null ? @simplexml_load_string($body) : false;
    $out = [];
    if ($xml && isset($xml->entry)) {
        foreach ($xml->entry as $entry) {
            if (count($out) >= $max) {
                break;
            }
            $title = trim(preg_replace('/\s+/', ' ', (string) $entry->title) ?? '');
            $link = trim((string) $entry->id);
            // Enkel op de titel: het abstract noemt AI-veiligheid vaak maar zijdelings
            if ($title === '' || $link === '' || !pdoom_is_ai_risk_text($title) || !pdoom_is_recent((string) $entry->published)) {
                continue;
            }
            $out[] = [
                'title' => $title,
                'url' => $link,
                'publisher' => 'arXiv',
                'source_category' => 'research',
                'published_at' => (string) ($entry->published ?: gmdate('c')),
                'summary' => mb_substr(pdoom_plain_text((string) $entry->summary), 0, 320, 'UTF-8'),
            ];
        }
    }
    return $out;
}

/** @return list<array> */
function pdoom_fetch_hacker_news(string $q, int $max): array
{
    $url = 'https://hn.algolia.com/api/v1/search_by_date?query=' . urlencode($q) . '&tags=story&hitsPerPage=' . ($max * 5);
    $body = pdoom_http_get($url, 6);
    $hn = $body !== null ? json_decode($body, true) : null;
    $out = [];
    foreach ($hn['hits'] ?? [] as $hit) {
        if (count($out) >= $max) {
            break;
        }
        $title = trim((string) ($hit['title'] ?? ''));
        $link = (string) (($hit['url'] ?? '') ?: ('https://news.ycombinator.com/item?id=' . ($hit['objectID'] ?? '')));
        if ($title === '' || !pdoom_is_ai_risk_text($title) || !pdoom_is_recent((string) ($hit['created_at'] ?? ''))) {
            continue;
        }
        $out[] = [
            'title' => $title,
            'url' => $link,
            'publisher' => 'Hacker News',
            'source_category' => pdoom_infer_source_category($link, 'social_media'),
            'published_at' => (string) ($hit['created_at'] ?? gmdate('c')),
            'summary' => mb_substr(pdoom_plain_text((string) ($hit['story_text'] ?? $title)), 0, 320, 'UTF-8'),
        ];
    }
    return $out;
}

/**
 * Meng de bronnen: vier nieuwsberichten, een paper en een bericht van Hacker News per zes.
 * Er komen er meer terug dan $limit, want gekende links vallen pas daarna weg.
 *
 * @return list<array>
 */
function pdoom_fetch_live_articles(int $limit = 6, string $themeQuery = ''): array
{
    $newsQuery = $themeQuery !== ''
        ? $themeQuery
        : '"AI safety" OR "AI risk" OR "AI alignment" OR "superintelligence" OR "AI regulation"';
    $news = pdoom_fetch_google_news($newsQuery, $limit * 4);
    $papers = pdoom_fetch_arxiv($limit);
    $hn = pdoom_fetch_hacker_news($themeQuery !== '' ? $themeQuery : '"AI safety"', $limit);

    return pdoom_mix_sources($news, $papers, $hn);
}

/** @return list<array> */
function pdoom_mix_sources(array $news, array $papers, array $hn): array
{
    $out = [];
    while ($news || $papers || $hn) {
        array_push($out, ...array_splice($news, 0, 2), ...array_splice($papers, 0, 1), ...array_splice($news, 0, 2), ...array_splice($hn, 0, 1));
    }
    return $out;
}

function pdoom_detect_theme_from_text(string $text): string
{
    $lower = strtolower($text);
    $rules = [
        'policies' => ['eu ai act', 'ai office', 'audit', 'governance', 'regulation', 'nist', 'treaty', 'policy', 'beleid', 'toezicht'],
        'misalignment' => ['sandbagging', 'scheming', 'deceptive', 'misalignment', 'reward hacking', 'eval'],
        'takeover' => ['p(zoo)', 'disempowerment', 'companion', 'dependence', 'takeover', 'gouden kooi'],
        'capabilities' => ['gigawatt', 'datacenter', 'cluster', 'compute', 'benchmark', 'reasoning', 'frontier'],
        'rsi' => ['recursive', 'self-improvement', 'rsi', 'autonomous r&d', 'kernel'],
        'lab_race' => ['red-teaming', 'open-weight', 'safety team', 'race', 'competitie'],
        'cybersecurity' => ['zero-day', 'exploit', 'cyber', 'weights', 'vulnerability'],
        'instrumental' => ['power-seeking', 'shutdown', 'resource', 'instrumental'],
        'cbrn' => ['cbrn', 'biosecurity', 'pathogen', 'biological', 'biowapen'],
    ];
    foreach ($rules as $theme => $kws) {
        foreach ($kws as $kw) {
            if (str_contains($lower, $kw)) {
                return $theme;
            }
        }
    }
    return 'capabilities';
}

function pdoom_simulate_three_runs(array $articles, string $theme): array
{
    $title = mb_substr((string) ($articles[0]['title'] ?? 'Nieuwe AI-ontwikkeling'), 0, 115, 'UTF-8');
    $baseScores = match ($theme) {
        'policies' => ['gov' => 1, 'zoo' => 0, 'mier' => 0, 'doom' => -1],
        'misalignment' => ['gov' => 0, 'zoo' => 0, 'mier' => 1, 'doom' => 2],
        'takeover' => ['gov' => 0, 'zoo' => 2, 'mier' => 1, 'doom' => 0],
        'rsi' => ['gov' => 0, 'zoo' => 0, 'mier' => 2, 'doom' => 1],
        'cybersecurity', 'cbrn', 'instrumental' => ['gov' => 0, 'zoo' => 0, 'mier' => 1, 'doom' => 2],
        'lab_race' => ['gov' => -1, 'zoo' => 0, 'mier' => 1, 'doom' => 1],
        default => ['gov' => 0, 'zoo' => 1, 'mier' => 1, 'doom' => 1],
    };

    $runs = [];
    for ($r = 1; $r <= 3; $r++) {
        $runs[] = [
            'event_title' => $title,
            'theme' => $theme,
            'scores' => $baseScores,
            'rationale' => "Automatische 3-run classificatie (run {$r}) binnen thema {$theme} op basis van ingelezen nieuwsbron.",
        ];
    }
    return $runs;
}

function pdoom_parse_llm_json(string $rawText): ?array
{
    $trimmed = trim($rawText);
    $unfenced = preg_replace('/^```(?:json)?\s*/i', '', $trimmed) ?? $trimmed;
    $unfenced = trim(preg_replace('/\s*```$/i', '', $unfenced) ?? $unfenced);
    $decoded = json_decode($unfenced, true);
    if (is_array($decoded)) {
        return $decoded;
    }
    $start = strpos($unfenced, '{');
    $end = strrpos($unfenced, '}');
    if ($start !== false && $end !== false && $end > $start) {
        $slice = substr($unfenced, $start, $end - $start + 1);
        $decoded = json_decode($slice, true);
        if (is_array($decoded)) {
            return $decoded;
        }
    }
    return null;
}

function pdoom_resolve_provider(array $config, ?string $preferredProvider = null): string
{
    $provider = strtolower(trim((string) ($preferredProvider ?? '')));
    if ($provider !== '' && $provider !== 'auto') {
        return $provider;
    }
    if ($config['openrouterApiKey'] !== '') {
        return 'openrouter';
    }
    if ($config['geminiApiKey'] !== '') {
        return 'gemini';
    }
    if ($config['openaiApiKey'] !== '') {
        return 'openai';
    }
    if ($config['anthropicApiKey'] !== '') {
        return 'anthropic';
    }
    return 'simulator';
}

function pdoom_run_llm_three_runs(array $config, array $articles, string $theme, ?string $preferredProvider = null): array
{
    $provider = pdoom_resolve_provider($config, $preferredProvider);

    if ($provider === 'simulator') {
        return [
            'provider' => 'simulator',
            'model' => 'pdoom-simulator-v1',
            'costUsd' => 0.0,
            'fallbackReason' => 'Geen actieve API-key geconfigureerd; deterministische simulator actief.',
            'runs' => pdoom_simulate_three_runs($articles, $theme),
        ];
    }

    $prompt = "Classificeer deze AI-nieuwsgebeurtenis in strikt JSON (zonder extra uitleg of markdown) met exact deze velden: {\"event_title\":\"korte NL titel max 120 tekens\",\"theme\":\"een van misalignment,takeover,capabilities,policies,rsi,lab_race,cybersecurity,instrumental,cbrn\",\"scores\":{\"gov\":0,\"zoo\":0,\"mier\":0,\"doom\":0},\"rationale\":\"beknopte NL toelichting\"}. Gebruik gehele getallen van -2 tot 2 voor scores.\n\n"
        . "Betekenis van de 4 scores:\n"
        . "- gov is een rem: plus = meer toezicht, regels of veiligheid, min = minder toezicht of regels.\n"
        . "- zoo, mier en doom zijn risicometers: plus = slechter voor de mens, min = beter voor de mens.\n"
        . "- zoo = risico dat mensen de beslissingen aan AI overlaten. Verliezen mensen zeggenschap, dan is zoo plus. Beslissen mensen weer zelf, dan is zoo min.\n"
        . "- mier = risico dat AI zelfstandig doorgroeit zonder rekening te houden met mensen. Verbetert AI zichzelf zonder mensen, dan is mier plus. Wordt die groei geremd, dan is mier min.\n"
        . "- doom = risico op een onomkeerbare ramp door AI. Stijgt het gevaar, dan is doom plus. Daalt het gevaar, dan is doom min.\n"
        . "Voorbeelden:\n"
        . "- Rechtbank laat AI vonnissen vellen zonder rechter: gov -1, zoo 2, mier 0, doom 0.\n"
        . "- Land verplicht veiligheidstests voor AI-modellen: gov 2, zoo 0, mier 0, doom -1.\n"
        . "- AI ontwerpt zelfstandig een sterkere opvolger: gov 0, zoo 0, mier 2, doom 1.\n"
        . "- AI haalt een hogere score op een wiskundetest: gov 0, zoo 0, mier 0, doom 0.\n"
        . "Zoo en mier zijn beeldspraak voor de positie van de mens tegenover AI. Ze gaan nooit over dieren, dierentuinen, dierenwelzijn of mieren.\n"
        . "Geef 0 als het artikel geen duidelijke invloed heeft op een score. Gebruik in de rationale gewone taal en niet de woorden zoo of mier.\n\n"
        . "Artikelen:\n"
        . json_encode(array_map(static fn($a) => ['title' => $a['title'], 'publisher' => $a['publisher'] ?? '', 'summary' => $a['summary'] ?? ''], $articles), JSON_UNESCAPED_UNICODE);

    $runs = [];
    $errors = [];
    $modelUsed = 'pdoom-simulator-v1';
    $totalCost = 0.0;

    if ($provider === 'openrouter' && $config['openrouterApiKey'] !== '') {
        $modelUsed = $config['openrouterModel'] !== '' ? $config['openrouterModel'] : 'nvidia/nemotron-3.5-lightning:free';
        $isFreeModel = $modelUsed === 'openrouter/free' || str_ends_with($modelUsed, ':free');
        $buildOpenRouterRequest = static function (int $runIdx, array $freeChain) use ($config, $modelUsed, $isFreeModel, $prompt): array {
            $payload = [
                'temperature' => 0.2,
                'max_tokens' => 500,
                'messages' => [
                    ['role' => 'system', 'content' => 'Je bent een analytisch classificatiemodel voor p-doom.be. Antwoord uitsluitend met een geldig JSON-object in het Nederlands met velden event_title, theme, scores (gov, zoo, mier, doom in -2..2) en rationale.'],
                    ['role' => 'user', 'content' => "Onafhankelijke beoordelingsrun #{$runIdx}.\n\n{$prompt}"],
                ],
            ];
            if ($isFreeModel) {
                $payload['models'] = array_slice(array_values(array_unique($freeChain)), 0, 3);
                $payload['reasoning'] = ['enabled' => false];
            } else {
                $payload['model'] = $modelUsed;
                $payload['response_format'] = ['type' => 'json_object'];
            }
            return [
                'url' => 'https://openrouter.ai/api/v1/chat/completions',
                'headers' => [
                    'Authorization: Bearer ' . $config['openrouterApiKey'],
                    'HTTP-Referer: https://p-doom.be',
                    'X-Title: p-doom.be (SyntraPXL)',
                ],
                'payload' => $payload,
            ];
        };

        $consumeOpenRouterResponses = static function (array $responses) use (&$runs, &$errors, &$modelUsed, &$totalCost, $isFreeModel, $theme): void {
            foreach ($responses as $entry) {
                if (count($runs) >= 3) {
                    break;
                }
                if (empty($entry['ok']) || !is_array($entry['data'])) {
                    $errors[] = (string) ($entry['error'] ?? 'Onbekende OpenRouter-fout');
                    continue;
                }
                $resp = $entry['data'];
                if (!empty($resp['model']) && is_string($resp['model'])) {
                    $modelUsed = $resp['model'];
                }
                if (isset($resp['usage']['cost']) && is_numeric($resp['usage']['cost'])) {
                    $totalCost += (float) $resp['usage']['cost'];
                } else {
                    $totalCost += $isFreeModel ? 0.0 : 0.0008;
                }
                $txt = $resp['choices'][0]['message']['content'] ?? null;
                $parsed = is_string($txt) ? pdoom_parse_llm_json($txt) : null;
                if (is_array($parsed) && isset($parsed['scores']) && is_array($parsed['scores']) && !empty($parsed['event_title'])) {
                    $runs[] = [
                        'event_title' => mb_substr((string) $parsed['event_title'], 0, 120, 'UTF-8'),
                        'theme' => (string) ($parsed['theme'] ?? $theme),
                        'scores' => [
                            'gov' => max(-2, min(2, (int) ($parsed['scores']['gov'] ?? 0))),
                            'zoo' => max(-2, min(2, (int) ($parsed['scores']['zoo'] ?? 0))),
                            'mier' => max(-2, min(2, (int) ($parsed['scores']['mier'] ?? 0))),
                            'doom' => max(-2, min(2, (int) ($parsed['scores']['doom'] ?? 0))),
                        ],
                        'rationale' => (string) ($parsed['rationale'] ?? 'LLM-beoordeling afgerond.'),
                    ];
                } else {
                    $errors[] = 'lege of ongeldige JSON';
                }
            }
        };

        $primaryFreeChain = [$modelUsed, 'nvidia/nemotron-3.5-super-vl:free', 'openrouter/free'];
        $requests = [];
        for ($i = 1; $i <= 3; $i++) {
            $requests[$i] = $buildOpenRouterRequest($i, $primaryFreeChain);
        }
        $consumeOpenRouterResponses(pdoom_http_post_json_multi_detailed($requests, 25));

        if ($isFreeModel && count($runs) < 3) {
            $missing = 3 - count($runs);
            $retryFreeChain = ['nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'openrouter/free'];
            $retryRequests = [];
            for ($j = 1; $j <= $missing; $j++) {
                $retryRequests[$j] = $buildOpenRouterRequest(count($runs) + $j, $retryFreeChain);
            }
            $consumeOpenRouterResponses(pdoom_http_post_json_multi_detailed($retryRequests, 25));
        }
    } elseif ($provider === 'openrouter') {
        $errors[] = 'Geen OPENROUTER_API_KEY geconfigureerd';
    } else {
        for ($i = 0; $i < 3; $i++) {
            $parsed = null;
            if ($provider === 'gemini' && $config['geminiApiKey'] !== '') {
                $modelUsed = 'gemini-2.5-flash';
                $totalCost += 0.0008;
                $resp = pdoom_http_post_json(
                    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' . urlencode($config['geminiApiKey']),
                    [],
                    [
                        'contents' => [['parts' => [['text' => $prompt]]]],
                        'generationConfig' => ['responseMimeType' => 'application/json', 'temperature' => 0.2],
                    ]
                );
                $txt = $resp['candidates'][0]['content']['parts'][0]['text'] ?? null;
                if (is_string($txt)) {
                    $parsed = pdoom_parse_llm_json($txt);
                }
            } elseif ($provider === 'openai' && $config['openaiApiKey'] !== '') {
                $modelUsed = 'gpt-4o-mini';
                $totalCost += 0.0008;
                $resp = pdoom_http_post_json(
                    'https://api.openai.com/v1/chat/completions',
                    ['Authorization: Bearer ' . $config['openaiApiKey']],
                    [
                        'model' => 'gpt-4o-mini',
                        'temperature' => 0.2,
                        'response_format' => ['type' => 'json_object'],
                        'messages' => [['role' => 'user', 'content' => $prompt]],
                    ]
                );
                $txt = $resp['choices'][0]['message']['content'] ?? null;
                if (is_string($txt)) {
                    $parsed = pdoom_parse_llm_json($txt);
                }
            } elseif ($provider === 'anthropic' && $config['anthropicApiKey'] !== '') {
                $modelUsed = 'claude-3-5-haiku-latest';
                $totalCost += 0.0008;
                $resp = pdoom_http_post_json(
                    'https://api.anthropic.com/v1/messages',
                    ['x-api-key: ' . $config['anthropicApiKey'], 'anthropic-version: 2023-06-01'],
                    [
                        'model' => 'claude-3-5-haiku-latest',
                        'max_tokens' => 450,
                        'temperature' => 0.2,
                        'messages' => [['role' => 'user', 'content' => $prompt . "\nAntwoord uitsluitend met een geldig JSON-object."]],
                    ]
                );
                $txt = $resp['content'][0]['text'] ?? null;
                if (is_string($txt)) {
                    $parsed = pdoom_parse_llm_json($txt);
                }
            }

            if (is_array($parsed) && isset($parsed['scores']) && is_array($parsed['scores']) && !empty($parsed['event_title'])) {
                $runs[] = [
                    'event_title' => mb_substr((string) $parsed['event_title'], 0, 120, 'UTF-8'),
                    'theme' => (string) ($parsed['theme'] ?? $theme),
                    'scores' => [
                        'gov' => max(-2, min(2, (int) ($parsed['scores']['gov'] ?? 0))),
                        'zoo' => max(-2, min(2, (int) ($parsed['scores']['zoo'] ?? 0))),
                        'mier' => max(-2, min(2, (int) ($parsed['scores']['mier'] ?? 0))),
                        'doom' => max(-2, min(2, (int) ($parsed['scores']['doom'] ?? 0))),
                    ],
                    'rationale' => (string) ($parsed['rationale'] ?? 'LLM-beoordeling afgerond.'),
                ];
            }
        }
    }

    if (count($runs) < 3) {
        $diag = $errors ? ': ' . implode(' | ', array_slice(array_values(array_unique($errors)), 0, 2)) : '';
        $reason = 'Externe LLM-call onvolledig (' . count($runs) . '/3 geldig' . $diag . '); simulator-fallback gebruikt.';
        return [
            'provider' => 'simulator',
            'model' => 'pdoom-simulator-v1',
            'costUsd' => 0.0,
            'fallbackReason' => mb_substr($reason, 0, 260, 'UTF-8'),
            'runs' => pdoom_simulate_three_runs($articles, $theme),
        ];
    }

    return [
        'provider' => $provider,
        'model' => $modelUsed,
        'costUsd' => round($totalCost, 6),
        'fallbackReason' => null,
        'runs' => $runs,
    ];
}

/** Vanaf deze gelijkenis tussen twee koppen gaat het over hetzelfde voorval (geijkt op 109 artikels, 28/12/2026). */
const PDOOM_CLUSTER_MIN_SIMILARITY = 0.5;
const PDOOM_CLUSTER_WINDOW_SEC = 72 * 3600;

/**
 * Kop zonder " - Uitgever" op het einde, want Google News plakt die aan elke titel.
 * We vergelijken enkel koppen: samenvattingen van arXiv lijken onderling te sterk op elkaar.
 */
function pdoom_headline_vector(array $article): array
{
    $title = trim((string) ($article['title'] ?? ''));
    $publisher = trim((string) ($article['publisher'] ?? ''));
    if ($publisher !== '' && str_ends_with($title, ' - ' . $publisher)) {
        $title = substr($title, 0, -strlen(' - ' . $publisher));
    }
    return pdoom_compute_local_embedding($title);
}

/**
 * Bundel artikels over hetzelfde voorval binnen 72 uur. Een artikel dat past bij een bestaande
 * gebeurtenis krijgt daar het event_id van, zodat hetzelfde nieuws niet twee keer meetelt.
 *
 * @return list<array{event_id: int|null, articles: list<array>}>
 */
function pdoom_cluster_articles_72h(array $articles, array $recentArticles = []): array
{
    $clusters = [];
    $byEvent = [];
    foreach ($recentArticles as $a) {
        $id = (int) $a['event_id'];
        if (!isset($byEvent[$id])) {
            $byEvent[$id] = count($clusters);
            $clusters[] = ['event_id' => $id, 'articles' => [], 'members' => []];
        }
        $clusters[$byEvent[$id]]['members'][] = [pdoom_headline_vector($a), strtotime((string) $a['published_at']) ?: time()];
    }

    foreach ($articles as $art) {
        $vec = pdoom_headline_vector($art);
        $ts = strtotime((string) ($art['published_at'] ?? '')) ?: time();
        $best = null;
        $bestSim = PDOOM_CLUSTER_MIN_SIMILARITY;
        foreach ($clusters as $i => $cluster) {
            foreach ($cluster['members'] as [$memberVec, $memberTs]) {
                if (abs($ts - $memberTs) > PDOOM_CLUSTER_WINDOW_SEC) {
                    continue;
                }
                $sim = pdoom_cosine_similarity($vec, $memberVec);
                if ($sim >= $bestSim) {
                    $bestSim = $sim;
                    $best = $i;
                }
            }
        }
        if ($best === null) {
            $best = count($clusters);
            $clusters[] = ['event_id' => null, 'articles' => [], 'members' => []];
        }
        $clusters[$best]['articles'][] = $art;
        $clusters[$best]['members'][] = [$vec, $ts];
    }

    $out = [];
    foreach ($clusters as $cluster) {
        if ($cluster['articles'] !== []) {
            $out[] = ['event_id' => $cluster['event_id'], 'articles' => $cluster['articles']];
        }
    }
    return $out;
}

function pdoom_run_and_persist_pipeline(PDO $db, array $config, array $options = []): array
{
    $startedAt = gmdate('Y-m-d\TH:i:s\Z');
    $trigger = (string) ($options['trigger'] ?? 'manual');
    $limit = (int) ($options['limit'] ?? 6);
    $themeQuery = (string) ($options['themeQuery'] ?? '');
    $preferredProvider = isset($options['provider']) && $options['provider'] !== 'auto' ? (string) $options['provider'] : null;

    $rawArticles = isset($options['articles']) && is_array($options['articles'])
        ? $options['articles']
        : pdoom_fetch_live_articles($limit, $themeQuery);

    $consts = pdoom_constants();
    $seenCanon = [];
    $uniqueArticles = [];
    $checkUrlSt = $db->prepare('SELECT id FROM articles WHERE url_hash = ?');

    foreach ($rawArticles as $art) {
        $canon = pdoom_canonicalize_url((string) ($art['url'] ?? ($art['canonical_url'] ?? '')));
        if ($canon === '' || isset($seenCanon[$canon])) {
            continue;
        }
        $seenCanon[$canon] = true;
        $urlHash = hash('sha256', $canon);
        $checkUrlSt->execute([$urlHash]);
        if ($checkUrlSt->fetch()) {
            continue;
        }
        $art['canonical_url'] = $canon;
        $art['url_hash'] = $urlHash;
        $uniqueArticles[] = $art;
    }

    $eventsCreated = 0;
    $eventsUpdated = 0;
    $totalCost = 0.0;
    $providerUsed = pdoom_resolve_provider($config, $preferredProvider);
    $modelUsed = 'geen nieuwe artikelen';
    $fallbackReason = null;
    $createdEvents = [];

    $insArt = $db->prepare('
        INSERT OR IGNORE INTO articles (
          event_id, url_hash, canonical_url, title, publisher, source_category, summary, published_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $saveArticles = static function (int $eventId, array $arts) use ($insArt, $startedAt): void {
        foreach ($arts as $a) {
            $insArt->execute([
                $eventId,
                $a['url_hash'],
                $a['canonical_url'],
                $a['title'],
                $a['publisher'] ?? 'Live Feed',
                $a['source_category'] ?? 'newsletter_blog',
                $a['summary'] ?? '',
                $a['published_at'] ?? $startedAt,
            ]);
        }
    };

    $batch = array_slice($uniqueArticles, 0, $limit);
    $recent = [];
    if ($batch !== []) {
        $oldest = min(array_map(static fn($a) => strtotime((string) ($a['published_at'] ?? '')) ?: time(), $batch));
        $recentSt = $db->prepare('
            SELECT event_id, title, publisher, published_at
            FROM articles
            WHERE event_id IS NOT NULL AND datetime(published_at) >= datetime(?, \'unixepoch\')
        ');
        $recentSt->execute([$oldest - PDOOM_CLUSTER_WINDOW_SEC]);
        $recent = $recentSt->fetchAll();
    }

    foreach (pdoom_cluster_articles_72h($batch, $recent) as $cluster) {
        $clusterArts = $cluster['articles'];
        if ($cluster['event_id'] !== null) {
            // Zelfde voorval als een bestaande gebeurtenis: enkel de bron toevoegen, de scores blijven staan
            $saveArticles($cluster['event_id'], $clusterArts);
            pdoom_sync_event_fts($db, $cluster['event_id']);
            $eventsUpdated++;
            continue;
        }
        $themeSlug = pdoom_detect_theme_from_text(($clusterArts[0]['title'] ?? '') . ' ' . ($clusterArts[0]['summary'] ?? ''));
        $themeId = pdoom_resolve_theme_id($db, $themeSlug) ?? 1;
        $exec = pdoom_run_llm_three_runs($config, $clusterArts, $themeSlug, $preferredProvider);
        $providerUsed = $exec['provider'];
        $modelUsed = $exec['model'];
        $fallbackReason = $exec['fallbackReason'] ?? $fallbackReason;
        $totalCost += (float) $exec['costUsd'];
        $runs = $exec['runs'];

        $med = [];
        $agreements = [];
        foreach (['gov', 'zoo', 'mier', 'doom'] as $d) {
            $vals = [
                (int) $runs[0]['scores'][$d],
                (int) $runs[1]['scores'][$d],
                (int) $runs[2]['scores'][$d],
            ];
            sort($vals);
            $med[$d] = $vals[1];
            if ($vals[0] === $vals[1] && $vals[1] === $vals[2]) {
                $agreements[] = 1.0;
            } elseif ($vals[0] === $vals[1] || $vals[1] === $vals[2]) {
                $agreements[] = 0.67;
            } else {
                $agreements[] = 0.33;
            }
        }
        $conf = round((array_sum($agreements) / 4.0) * 100.0) / 100.0;

        $bestWeight = 0.5;
        $bestTier = 'newsletter_blog';
        foreach ($clusterArts as $a) {
            $cat = (string) ($a['source_category'] ?? 'newsletter_blog');
            $w = (float) ($consts['sourceWeights'][$cat] ?? 0.5);
            if ($w > $bestWeight) {
                $bestWeight = $w;
                $bestTier = $cat;
            }
        }
        if (count($clusterArts) >= 3 && $bestWeight >= 0.8) {
            $bestWeight = min(1.0, $bestWeight + 0.05);
        }

        $slug = 'evt_live_' . gmdate('Ymd_His') . '_' . $themeSlug . '_' . substr(bin2hex(random_bytes(3)), 0, 5);
        $titleNl = (string) $runs[0]['event_title'];
        $summaryNl = (string) ($clusterArts[0]['summary'] ?: $titleNl);
        $rationaleNl = (string) $runs[0]['rationale'];
        $occurredAt = (string) ($clusterArts[0]['published_at'] ?? $startedAt);
        $vec = pdoom_compute_local_embedding($titleNl . ' ' . $summaryNl . ' ' . $rationaleNl);

        $insEv = $db->prepare('
            INSERT INTO events (
              slug, primary_theme_id, title_nl, summary_nl, occurred_at, fetched_at, is_live,
              max_source_weight, source_tier, gov_score, zoo_score, mier_score, doom_score,
              confidence, rationale_nl, prompt_version, model_id, status, embedding_json
            )
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        $insEv->execute([
            $slug,
            $themeId,
            $titleNl,
            $summaryNl,
            $occurredAt,
            $startedAt,
            $bestWeight,
            $bestTier,
            $med['gov'],
            $med['zoo'],
            $med['mier'],
            $med['doom'],
            $conf,
            $rationaleNl,
            'v1.1',
            $modelUsed,
            'scored',
            json_encode($vec),
        ]);
        $eventId = (int) $db->lastInsertId();

        $saveArticles($eventId, $clusterArts);

        $insAss = $db->prepare('
            INSERT INTO assessments (
              event_id, run_index, model_id, prompt_version, raw_json,
              gov_score, zoo_score, mier_score, doom_score, cost_usd
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ');
        foreach ($runs as $idx => $run) {
            $insAss->execute([
                $eventId,
                $idx + 1,
                $modelUsed,
                'v1.1',
                json_encode($run, JSON_UNESCAPED_UNICODE),
                (int) $run['scores']['gov'],
                (int) $run['scores']['zoo'],
                (int) $run['scores']['mier'],
                (int) $run['scores']['doom'],
                round($totalCost / 3.0, 4),
            ]);
        }

        pdoom_sync_event_fts($db, $eventId);
        $eventsCreated++;
        $createdEvents[] = ['id' => $eventId, 'slug' => $slug, 'title_nl' => $titleNl];
    }

    $finishedAt = gmdate('Y-m-d\TH:i:s\Z');
    $runSt = $db->prepare('
        INSERT INTO pipeline_runs (
          run_type, status, articles_fetched, articles_deduped,
          events_created, events_scored, total_cost_usd, details_json, started_at, finished_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $runSt->execute([
        $trigger,
        'completed',
        count($rawArticles),
        count($uniqueArticles),
        $eventsCreated,
        $eventsCreated,
        $totalCost,
        json_encode(['provider' => $providerUsed, 'model' => $modelUsed, 'fallback_reason' => $fallbackReason], JSON_UNESCAPED_UNICODE),
        $startedAt,
        $finishedAt,
    ]);

    return [
        'run_id' => (int) $db->lastInsertId(),
        'status' => 'completed',
        'provider' => $providerUsed,
        'model' => $modelUsed,
        'fallback_reason' => $fallbackReason,
        'articles_fetched' => count($rawArticles),
        'articles_deduped' => count($uniqueArticles),
        'events_created' => $eventsCreated,
        'events_updated' => $eventsUpdated,
        'total_cost_usd' => $totalCost,
        'events' => $createdEvents,
    ];
}
