<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/risk_engine.php';
require_once __DIR__ . '/snapshot.php';
require_once __DIR__ . '/search.php';
require_once __DIR__ . '/voting.php';
require_once __DIR__ . '/pipeline.php';
require_once __DIR__ . '/seo.php';

function pdoom_json(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function pdoom_read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function pdoom_escape_xml(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_XML1, 'UTF-8');
}

function pdoom_admin_create_token(array $config): string
{
    $exp = time() + 12 * 3600;
    $payload = base64_encode(json_encode(['role' => 'admin', 'exp' => $exp]));
    $sig = hash_hmac('sha256', $payload, $config['sessionSecret']);
    return $payload . '.' . $sig;
}

function pdoom_admin_read_session(array $config): ?array
{
    $raw = $_COOKIE['pdoom_admin_session'] ?? '';
    if (!is_string($raw) || !str_contains($raw, '.')) {
        return null;
    }
    [$payload, $sig] = explode('.', $raw, 2);
    $expected = hash_hmac('sha256', $payload, $config['sessionSecret']);
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    $decoded = json_decode((string) base64_decode($payload, true), true);
    if (!is_array($decoded) || ($decoded['role'] ?? '') !== 'admin' || (int) ($decoded['exp'] ?? 0) < time()) {
        return null;
    }
    return $decoded;
}

function pdoom_admin_verify_password(string $input, string $expected): bool
{
    if ($input === '' || $expected === '') {
        return false;
    }
    return hash_equals(hash('sha256', $expected, true), hash('sha256', $input, true));
}

function pdoom_set_admin_cookie(string $token, string $cookiePath, int $ttl): void
{
    setcookie('pdoom_admin_session', $token, [
        'expires' => $ttl > 0 ? time() + $ttl : time() - 3600,
        'path' => $cookiePath !== '' ? $cookiePath : '/',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function pdoom_slugify_milestone(string $text): string
{
    $lower = mb_strtolower(trim($text), 'UTF-8');
    $trans = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $lower);
    if ($trans !== false) {
        $lower = $trans;
    }
    $clean = preg_replace('/[^a-z0-9]+/', '-', $lower) ?? '';
    $clean = substr(trim($clean, '-'), 0, 48);
    return $clean !== '' ? $clean : 'm-' . dechex(time());
}

function pdoom_clamp_delta(mixed $val): float
{
    if (!is_numeric($val)) {
        return 0.0;
    }
    return round(max(-0.5, min(0.5, (float) $val)) * 100.0) / 100.0;
}

function pdoom_is_social_crawler(string $userAgent): bool
{
    if ($userAgent === '') {
        return false;
    }
    return preg_match(
        '/(facebookexternalhit|facebot|linkedinbot|whatsapp|twitterbot|slackbot|discordbot|telegrambot|applebot|pinterest|skypeuripreview|embedly|quora link preview|vkshare|outbrain|googlebot|bingbot|crawler|spider|preview|\bbot\b)/i',
        $userAgent
    ) === 1;
}

function pdoom_find_ttf_font(string $role): ?string
{
    $appFontsDir = dirname(__DIR__) . '/fonts';
    $map = [
        'condensed' => [
            $appFontsDir . '/DejaVuSansCondensed-Bold.ttf',
            '/usr/share/fonts/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf',
            '/usr/share/fonts/fonts/truetype/liberation2/LiberationSans-Bold.ttf',
            '/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf',
            '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
        ],
        'bold' => [
            $appFontsDir . '/LiberationSans-Bold.ttf',
            '/usr/share/fonts/fonts/truetype/liberation2/LiberationSans-Bold.ttf',
            '/usr/share/fonts/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
            '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
        ],
        'regular' => [
            $appFontsDir . '/LiberationSans-Regular.ttf',
            '/usr/share/fonts/fonts/truetype/liberation2/LiberationSans-Regular.ttf',
            '/usr/share/fonts/fonts/truetype/dejavu/DejaVuSans.ttf',
            '/System/Library/Fonts/Supplemental/Arial.ttf',
        ],
        'mono' => [
            $appFontsDir . '/LiberationMono-Bold.ttf',
            '/usr/share/fonts/fonts/truetype/liberation2/LiberationMono-Bold.ttf',
            '/usr/share/fonts/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
            '/System/Library/Fonts/Supplemental/Andale Mono.ttf',
        ],
    ];
    foreach ($map[$role] ?? [] as $path) {
        if (@is_file($path) && @is_readable($path)) {
            return $path;
        }
    }
    return null;
}

function pdoom_gd_rounded_rect(
    $img,
    int $x,
    int $y,
    int $w,
    int $h,
    int $r,
    int $fillColor,
    ?int $strokeColor = null,
    int $strokeWidth = 0
): void {
    $r = min($r, (int) floor($w / 2), (int) floor($h / 2));
    if ($r <= 0) {
        imagefilledrectangle($img, $x, $y, $x + $w, $y + $h, $fillColor);
        if ($strokeColor !== null && $strokeWidth > 0) {
            imagesetthickness($img, $strokeWidth);
            imagerectangle($img, $x, $y, $x + $w, $y + $h, $strokeColor);
            imagesetthickness($img, 1);
        }
        return;
    }

    imagefilledrectangle($img, $x + $r, $y, $x + $w - $r, $y + $h, $fillColor);
    imagefilledrectangle($img, $x, $y + $r, $x + $w, $y + $h - $r, $fillColor);

    $d = $r * 2;
    imagefilledellipse($img, $x + $r, $y + $r, $d, $d, $fillColor);
    imagefilledellipse($img, $x + $w - $r, $y + $r, $d, $d, $fillColor);
    imagefilledellipse($img, $x + $r, $y + $h - $r, $d, $d, $fillColor);
    imagefilledellipse($img, $x + $w - $r, $y + $h - $r, $d, $d, $fillColor);

    if ($strokeColor !== null && $strokeWidth > 0) {
        imagesetthickness($img, $strokeWidth);
        imageline($img, $x + $r, $y, $x + $w - $r, $y, $strokeColor);
        imageline($img, $x + $r, $y + $h, $x + $w - $r, $y + $h, $strokeColor);
        imageline($img, $x, $y + $r, $x, $y + $h - $r, $strokeColor);
        imageline($img, $x + $w, $y + $r, $x + $w, $y + $h - $r, $strokeColor);
        imagearc($img, $x + $r, $y + $r, $d, $d, 180, 270, $strokeColor);
        imagearc($img, $x + $w - $r, $y + $r, $d, $d, 270, 360, $strokeColor);
        imagearc($img, $x + $w - $r, $y + $h - $r, $d, $d, 0, 90, $strokeColor);
        imagearc($img, $x + $r, $y + $h - $r, $d, $d, 90, 180, $strokeColor);
        imagesetthickness($img, 1);
    }
}

function pdoom_gd_fit_text_size(string $font, float $startSize, float $minSize, int $maxWidth, string $text): float
{
    $size = $startSize;
    while ($size > $minSize) {
        $box = @imagettfbbox($size, 0, $font, $text);
        if ($box === false) {
            break;
        }
        $width = $box[2] - $box[0];
        if ($width <= $maxWidth) {
            return $size;
        }
        $size -= 2.0;
    }
    return $minSize;
}

function pdoom_render_share_og_png(string $vote, ?string $nuance, array $state): ?string
{
    if (!extension_loaded('gd') || !function_exists('imagecreatetruecolor') || !function_exists('imagettftext')) {
        return null;
    }

    $fontCondensed = pdoom_find_ttf_font('condensed');
    $fontBold = pdoom_find_ttf_font('bold');
    $fontRegular = pdoom_find_ttf_font('regular');
    $fontMono = pdoom_find_ttf_font('mono');
    if (!$fontCondensed || !$fontBold || !$fontRegular || !$fontMono) {
        return null;
    }

    try {
        $nuanceMap = [
            'regie' => 'Menselijke Regie',
            'zoo' => 'De Gouden Kooi p(zoo)',
            'mier' => 'De Mierenhoop',
        ];
        $isJa = $vote === 'ja';
        $choiceHex = $isJa ? '#FF3521' : '#009B48';
        $choiceHeadline = $isJa ? 'JA, AI WORDT HET EINDE' : 'NEE, DE MENS OVERLEEFT';
        $nuanceLine = ($nuance && isset($nuanceMap[$nuance]))
            ? 'Scenario: ' . $nuanceMap[$nuance]
            : ($isJa ? 'Stem uitgebracht voor p(doom)' : 'Stem uitgebracht voor overleving');

        $t50Text = number_format((float) $state['bayes']['t50'], 2, '.', '') . ' JAAR';
        $pDoomNews = number_format((float) $state['cox']['probs']['doom'] * 100, 1, '.', '') . '%';
        $pDoomBayes = number_format((float) $state['bayes']['probs']['doom'] * 100, 1, '.', '') . '%';
        $jaPct = number_format((float) $state['votes']['ja_pct'], 1, '.', '') . '%';
        $neePct = number_format((float) $state['votes']['nee_pct'], 1, '.', '') . '%';
        $totalVotes = (int) $state['votes']['total'];
        $groupTitle = mb_strimwidth((string) ($state['group']['title'] ?? 'Algemeen Publiek'), 0, 48, '...', 'UTF-8');
        $statusLabel = (string) ($state['cox']['govLevel']['shortLabel'] ?? 'ACTIEF');
        $statusCode = (string) ($state['cox']['govLevel']['code'] ?? 'green');

        $scale = 2;
        $W = 1200 * $scale;
        $H = 630 * $scale;
        $img = imagecreatetruecolor($W, $H);
        if (!$img) {
            return null;
        }
        imagealphablending($img, true);
        imagesavealpha($img, true);

        $alloc = static function (string $hex) use ($img): int {
            $hex = ltrim($hex, '#');
            return imagecolorallocate(
                $img,
                hexdec(substr($hex, 0, 2)),
                hexdec(substr($hex, 2, 2)),
                hexdec(substr($hex, 4, 2))
            );
        };

        $cBg = $alloc('#22262D');
        $cDark = $alloc('#1A1D22');
        $cBorder = $alloc('#4E5460');
        $cWhite = $alloc('#FFFFFF');
        $cMuted = $alloc('#BFBFBF');
        $cYellow = $alloc('#FBBA00');
        $cRed = $alloc('#FF3521');
        $cCrimson = $alloc('#920000');
        $cChoice = $alloc($choiceHex);
        $cStatus = match ($statusCode) {
            'red' => $cRed,
            'orange' => $cYellow,
            default => $alloc('#009B48'),
        };

        // Canvas background, top accent strip, bottom footer
        imagefilledrectangle($img, 0, 0, $W, $H, $cBg);
        imagefilledrectangle($img, 0, 0, $W, 14 * $scale, $cChoice);
        imagefilledrectangle($img, 0, 556 * $scale, $W, $H, $cDark);

        // Top badges (solid corners 8px, no pills)
        $padX = 64 * $scale;
        $topY = 54 * $scale;
        pdoom_gd_rounded_rect($img, $padX, $topY, 184 * $scale, 46 * $scale, 8 * $scale, $cWhite);
        imagefilledellipse($img, $padX + 26 * $scale, $topY + 23 * $scale, 16 * $scale, 16 * $scale, $cChoice);
        imagettftext($img, 19 * $scale, 0, $padX + 46 * $scale, $topY + 32 * $scale, $cBg, $fontCondensed, 'I VOTED');

        $statusText = 'STATUS: ' . $statusLabel;
        $statusSize = pdoom_gd_fit_text_size($fontMono, 14 * $scale, 10 * $scale, 230 * $scale, $statusText);
        $statusW = 248 * $scale;
        $statusX = $padX + 202 * $scale;
        pdoom_gd_rounded_rect($img, $statusX, $topY, $statusW, 46 * $scale, 8 * $scale, $cDark, $cStatus, 2 * $scale);
        $sBox = imagettfbbox($statusSize, 0, $fontMono, $statusText);
        $sTw = $sBox[2] - $sBox[0];
        $sTh = $sBox[1] - $sBox[7];
        imagettftext(
            $img,
            $statusSize,
            0,
            $statusX + (int) (($statusW - $sTw) / 2) - $sBox[0],
            $topY + (int) ((46 * $scale + $sTh) / 2),
            $cStatus,
            $fontMono,
            $statusText
        );

        // Eyebrow, headline, nuance
        $eyebrowText = 'DE STEM VAN HET VOLK · ' . $groupTitle;
        $eyebrowSize = pdoom_gd_fit_text_size($fontBold, 19 * $scale, 13 * $scale, 1072 * $scale, $eyebrowText);
        imagettftext($img, $eyebrowSize, 0, $padX, 160 * $scale, $cMuted, $fontBold, $eyebrowText);

        $headSize = pdoom_gd_fit_text_size($fontCondensed, 52 * $scale, 34 * $scale, 1072 * $scale, $choiceHeadline);
        imagettftext($img, $headSize, 0, $padX, 240 * $scale, $cChoice, $fontCondensed, $choiceHeadline);

        $nuanceSize = pdoom_gd_fit_text_size($fontRegular, 21 * $scale, 15 * $scale, 1072 * $scale, $nuanceLine);
        imagettftext($img, $nuanceSize, 0, $padX, 294 * $scale, $cWhite, $fontRegular, $nuanceLine);

        // 3 stat cards
        $cardsY = 342 * $scale;
        $cardH = 166 * $scale;
        $c1W = 336 * $scale;
        $c2X = $padX + 364 * $scale;
        $c2W = 336 * $scale;
        $c3X = $padX + 728 * $scale;
        $c3W = 344 * $scale;
        $innerPad = 26 * $scale;

        // Card 1: T50
        pdoom_gd_rounded_rect($img, $padX, $cardsY, $c1W, $cardH, 16 * $scale, $cDark, $cBorder, 2 * $scale);
        imagettftext($img, 13 * $scale, 0, $padX + $innerPad, $cardsY + 38 * $scale, $cMuted, $fontBold, 'LIVE AFTELKLOK T50');
        $t50Size = pdoom_gd_fit_text_size($fontCondensed, 38 * $scale, 24 * $scale, $c1W - 2 * $innerPad, $t50Text);
        imagettftext($img, $t50Size, 0, $padX + $innerPad, $cardsY + 98 * $scale, $cWhite, $fontCondensed, $t50Text);
        $sub1 = 'Met publieksstemmen (N=' . $totalVotes . ')';
        $sub1Size = pdoom_gd_fit_text_size($fontMono, 12.5 * $scale, 9.5 * $scale, $c1W - 2 * $innerPad, $sub1);
        imagettftext($img, $sub1Size, 0, $padX + $innerPad, $cardsY + 138 * $scale, $cYellow, $fontMono, $sub1);

        // Card 2: p(doom)
        pdoom_gd_rounded_rect($img, $c2X, $cardsY, $c2W, $cardH, 16 * $scale, $cDark, $cBorder, 2 * $scale);
        imagettftext($img, 13 * $scale, 0, $c2X + $innerPad, $cardsY + 38 * $scale, $cMuted, $fontBold, 'P(DOOM) VERGELIJKING');
        $val2 = $pDoomBayes . ' Volk+Nieuws';
        $val2Size = pdoom_gd_fit_text_size($fontCondensed, 31 * $scale, 20 * $scale, $c2W - 2 * $innerPad, $val2);
        imagettftext($img, $val2Size, 0, $c2X + $innerPad, $cardsY + 96 * $scale, $cRed, $fontCondensed, $val2);
        $sub2 = 'Puur nieuwsmodel: ' . $pDoomNews;
        $sub2Size = pdoom_gd_fit_text_size($fontMono, 12.5 * $scale, 9.5 * $scale, $c2W - 2 * $innerPad, $sub2);
        imagettftext($img, $sub2Size, 0, $c2X + $innerPad, $cardsY + 138 * $scale, $cMuted, $fontMono, $sub2);

        // Card 3: Huidige stemstand
        pdoom_gd_rounded_rect($img, $c3X, $cardsY, $c3W, $cardH, 16 * $scale, $cCrimson);
        imagettftext($img, 13 * $scale, 0, $c3X + $innerPad, $cardsY + 38 * $scale, $cWhite, $fontBold, 'HUIDIGE STEMSTAND');
        $val3 = $jaPct . ' JA · ' . $neePct . ' NEE';
        $val3Size = pdoom_gd_fit_text_size($fontCondensed, 31 * $scale, 18 * $scale, $c3W - 2 * $innerPad, $val3);
        imagettftext($img, $val3Size, 0, $c3X + $innerPad, $cardsY + 96 * $scale, $cWhite, $fontCondensed, $val3);
        imagettftext($img, 14 * $scale, 0, $c3X + $innerPad, $cardsY + 138 * $scale, $cWhite, $fontRegular, 'Scan of bezoek p-doom.be/stem');

        // Footer
        imagettftext($img, 17 * $scale, 0, $padX, 601 * $scale, $cWhite, $fontBold, 'p-doom.be');
        imagettftext(
            $img,
            15.5 * $scale,
            0,
            $padX + 126 * $scale,
            601 * $scale,
            $cMuted,
            $fontRegular,
            '·  Initiatief van cursisten Full stack & AI automation developer · SyntraPXL'
        );

        $final = imagecreatetruecolor(1200, 630);
        if (!$final) {
            return null;
        }
        imagealphablending($final, false);
        imagesavealpha($final, true);
        imagecopyresampled($final, $img, 0, 0, 0, 0, 1200, 630, $W, $H);

        ob_start();
        $ok = imagepng($final, null, 6);
        $bytes = ob_get_clean();
        if (!$ok || !is_string($bytes) || $bytes === '') {
            return null;
        }
        return $bytes;
    } catch (Throwable) {
        return null;
    }
}

function pdoom_handle_request(array $config, string $logicalPath, string $method): bool
{
    $db = pdoom_open_db($config['dbPath']);
    $consts = pdoom_constants();
    $cookiePath = $config['basePath'] !== '' ? $config['basePath'] : '/';

    try {
        // ---------- Dynamic SEO: Sitemap & Robots ----------
        if (in_array($method, ['GET', 'HEAD'], true) && $logicalPath === '/sitemap.xml') {
            $xml = pdoom_render_sitemap_xml($db, $config);
            $etag = '"' . substr(hash('sha256', $xml), 0, 24) . '"';
            $ifNoneMatch = trim((string) ($_SERVER['HTTP_IF_NONE_MATCH'] ?? ''));
            if ($ifNoneMatch !== '') {
                $normalizedInm = preg_replace('/^W\//', '', $ifNoneMatch);
                if ($normalizedInm === $etag) {
                    http_response_code(304);
                    header('ETag: ' . $etag);
                    header('Cache-Control: public, max-age=600');
                    return true;
                }
            }
            header('Content-Type: application/xml; charset=utf-8');
            header('Cache-Control: public, max-age=600');
            header('ETag: ' . $etag);
            header('X-Content-Type-Options: nosniff');
            if ($method !== 'HEAD') {
                echo $xml;
            }
            return true;
        }

        if (in_array($method, ['GET', 'HEAD'], true) && $logicalPath === '/robots.txt') {
            header('Content-Type: text/plain; charset=utf-8');
            header('Cache-Control: public, max-age=3600');
            if ($method !== 'HEAD') {
                echo pdoom_render_robots_txt($config);
            }
            return true;
        }

        // ---------- SSE Live Vote Stream ----------
        if ($method === 'GET' && preg_match('#^/api/v1/stream/votes/([^/]+)$#', $logicalPath, $m)) {
            $slug = urldecode($m[1]);
            $st = $db->prepare('SELECT slug FROM vote_groups WHERE slug = ?');
            $st->execute([$slug]);
            if (!$st->fetch()) {
                pdoom_json(['error' => 'Stemgroep niet gevonden.'], 404);
            }

            if (function_exists('session_write_close')) {
                @session_write_close();
            }
            @set_time_limit(20);
            header('Content-Type: text/event-stream; charset=utf-8');
            header('Cache-Control: no-cache, no-transform');
            header('X-Accel-Buffering: no');

            echo "retry: 3000\n";
            $initial = pdoom_compute_live_state($db, $slug);
            echo 'data: ' . json_encode($initial, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n\n";
            @ob_flush();
            @flush();

            $lastSig = (string) ($db->query('SELECT COALESCE(MAX(updated_at), 0) || ":" || COUNT(*) FROM public_votes')->fetchColumn());
            for ($i = 0; $i < 6; $i++) {
                if (connection_aborted()) {
                    break;
                }
                sleep(2);
                $curSig = (string) ($db->query('SELECT COALESCE(MAX(updated_at), 0) || ":" || COUNT(*) FROM public_votes')->fetchColumn());
                if ($curSig !== $lastSig) {
                    $lastSig = $curSig;
                    $state = pdoom_compute_live_state($db, $slug);
                    $payload = [
                        'groupSlug' => $slug,
                        'votes' => $state['votes'],
                        'bayes' => $state['bayes'],
                        'dashboard' => $state,
                    ];
                    echo "event: vote_update\n";
                    echo 'data: ' . json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n\n";
                    @ob_flush();
                    @flush();
                } else {
                    echo ": keepalive\n\n";
                    @ob_flush();
                    @flush();
                }
            }
            return true;
        }

        // ---------- Public API ----------
        $isPublicReadEndpoint = $logicalPath === '/badge.svg'
            || in_array($logicalPath, [
                '/api/v1/health',
                '/api/v1/index',
                '/api/v1/dashboard',
                '/api/v1/events',
                '/api/v1/timeline',
                '/api/v1/benchmarks',
                '/api/v1/motorkap',
            ], true)
            || str_starts_with($logicalPath, '/api/v1/events/');

        if ($isPublicReadEndpoint) {
            header('Access-Control-Allow-Origin: *');
            header('Access-Control-Allow-Methods: GET, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type, Accept');
            if ($method === 'OPTIONS') {
                http_response_code(204);
                exit;
            }
        }

        if (($method === 'GET' || $method === 'HEAD') && $logicalPath === '/badge.svg') {
            $state = pdoom_compute_live_state($db, 'algemeen');
            $doomPct = number_format(round(((float) $state['cox']['probs']['doom']) * 100.0, 1), 1, '.', '');
            $isDark = ($_GET['style'] ?? '') === 'dark';
            $bg = $isDark ? '#1A1D22' : '#FFFFFF';
            $border = $isDark ? '#343943' : '#D0D3D8';
            $labelColor = $isDark ? '#E9EBEE' : '#22262D';
            $valueBg = '#FF3521';
            $labelText = 'p-doom.be';
            $valueText = $doomPct . '%';

            http_response_code(200);
            header('Content-Type: image/svg+xml; charset=utf-8');
            header('Cache-Control: public, max-age=300');
            if ($method === 'HEAD') {
                exit;
            }
            echo '<svg xmlns="http://www.w3.org/2000/svg" width="156" height="24" role="img" aria-label="' . $labelText . ': ' . $valueText . '">' . "\n"
                . '  <title>' . $labelText . ' p(doom): ' . $valueText . '</title>' . "\n"
                . '  <rect x="0.5" y="0.5" width="155" height="23" rx="4" fill="' . $bg . '" stroke="' . $border . '"/>' . "\n"
                . '  <rect x="96" y="1" width="59" height="22" rx="3" fill="' . $valueBg . '"/>' . "\n"
                . '  <rect x="96" y="1" width="4" height="22" fill="' . $valueBg . '"/>' . "\n"
                . '  <circle cx="14" cy="12" r="3.5" fill="#FF3521"/>' . "\n"
                . '  <text x="23" y="16" fill="' . $labelColor . '" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="600">' . $labelText . '</text>' . "\n"
                . '  <text x="125.5" y="16" fill="#FFFFFF" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" font-weight="700">' . $valueText . '</text>' . "\n"
                . '</svg>';
            exit;
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/health') {
            pdoom_json([
                'ok' => true,
                'status' => 'healthy',
                'runtime' => 'php-' . PHP_VERSION,
                'searchMode' => 'hybrid-sqlite',
                'scheduler' => ['enabled' => true, 'mode' => 'cron'],
                'timestamp' => gmdate('c'),
            ]);
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/index') {
            $groupSlug = trim((string) ($_GET['group'] ?? 'algemeen'));
            if ($groupSlug === '') {
                $groupSlug = 'algemeen';
            }
            $state = pdoom_compute_live_state($db, $groupSlug);
            $p = $state['cox']['probs'];
            $govLevel = $state['cox']['govLevel'];
            if (is_array($govLevel)) {
                $govLevel = $govLevel['shortLabel'] ?? ($govLevel['code'] ?? null);
            }

            pdoom_json([
                'name' => 'p-doom.be',
                'horizon_years' => 10,
                'updated_at' => gmdate('c'),
                'p_doom_pct' => round(((float) $p['doom']) * 100.0, 1),
                'p_zoo_pct' => round(((float) $p['zoo']) * 100.0, 1),
                'p_mier_pct' => round(((float) $p['mier']) * 100.0, 1),
                'p_regie_pct' => round(((float) $p['regie']) * 100.0, 1),
                'probs' => [
                    'regie' => round((float) $p['regie'], 4),
                    'zoo' => round((float) $p['zoo'], 4),
                    'mier' => round((float) $p['mier'], 4),
                    'doom' => round((float) $p['doom'], 4),
                ],
                't50_years' => round((float) $state['cox']['t50'], 2),
                'governance_level' => $govLevel,
                'drivers' => $state['drivers'],
                'counts' => [
                    'events' => (int) ($state['counts']['events'] ?? 0),
                    'articles' => (int) ($state['counts']['articles'] ?? 0),
                    'milestones' => (int) ($state['counts']['milestones'] ?? 0),
                ],
                'license' => 'CC BY 4.0',
                'url' => 'https://p-doom.be',
            ]);
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/dashboard') {
            $groupSlug = trim((string) ($_GET['group'] ?? 'algemeen'));
            if ($groupSlug === '') {
                $groupSlug = 'algemeen';
            }
            $state = pdoom_compute_live_state($db, $groupSlug);
            $voterHash = pdoom_resolve_voter_hash([], false, $cookiePath);
            $voterStatus = pdoom_get_voter_status($db, (string) $state['group']['slug'], $voterHash);

            pdoom_json(array_merge($state, [
                'voterStatus' => $voterStatus,
                'searchMode' => 'hybrid-sqlite',
                'calibration' => $consts['calibrationSummary'],
            ]));
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/events') {
            $res = pdoom_hybrid_search($db, [
                'q' => $_GET['q'] ?? '',
                'theme' => $_GET['theme'] ?? '',
                'driver' => $_GET['driver'] ?? '',
                'period' => $_GET['period'] ?? 'all',
                'tier' => $_GET['tier'] ?? '',
                'limit' => $_GET['limit'] ?? 60,
            ]);
            pdoom_json($res);
        }

        if ($method === 'GET' && preg_match('#^/api/v1/events/([^/]+)$#', $logicalPath, $m)) {
            $param = trim(urldecode($m[1]));
            $st = $db->prepare('
                SELECT e.*, t.slug AS theme_slug, t.name AS theme_name, t.accent_hex
                FROM events e
                JOIN themes t ON t.id = e.primary_theme_id
                WHERE e.slug = ? OR (? GLOB "[0-9]*" AND e.id = CAST(? AS INTEGER))
            ');
            $st->execute([$param, $param, $param]);
            $ev = $st->fetch();
            if (!$ev) {
                pdoom_json(['error' => 'Gebeurtenis niet gevonden.'], 404);
            }

            $artSt = $db->prepare('
                SELECT a.*, s.name AS source_name, s.tier AS source_tier, s.weight AS source_weight
                FROM articles a
                LEFT JOIN sources s ON s.id = a.source_id
                WHERE a.event_id = ?
                ORDER BY a.published_at DESC
            ');
            $artSt->execute([(int) $ev['id']]);
            $articles = $artSt->fetchAll();

            $assSt = $db->prepare('SELECT * FROM assessments WHERE event_id = ? ORDER BY run_index ASC');
            $assSt->execute([(int) $ev['id']]);
            $assessments = [];
            foreach ($assSt->fetchAll() as $row) {
                $raw = pdoom_parse_json($row['raw_json'] ?? '{}', []);
                $assessments[] = [
                    'id' => (int) $row['id'],
                    'event_id' => (int) $row['event_id'],
                    'run_index' => (int) $row['run_index'],
                    'model_id' => $row['model_id'],
                    'prompt_version' => $row['prompt_version'],
                    'event_title' => $raw['event_title'] ?? '',
                    'theme' => $raw['theme'] ?? '',
                    'scores' => [
                        'gov' => (int) $row['gov_score'],
                        'zoo' => (int) $row['zoo_score'],
                        'mier' => (int) $row['mier_score'],
                        'doom' => (int) $row['doom_score'],
                    ],
                    'rationale' => $raw['rationale'] ?? ($raw['rationale_nl'] ?? ''),
                    // Vlakke velden zoals de Node-API ze geeft: de gebeurtenispagina leest deze
                    'gov_score' => (int) $row['gov_score'],
                    'zoo_score' => (int) $row['zoo_score'],
                    'mier_score' => (int) $row['mier_score'],
                    'doom_score' => (int) $row['doom_score'],
                    'raw_json' => ['rationale' => $raw['rationale'] ?? ($raw['rationale_nl'] ?? '')],
                    'cost_usd' => (float) $row['cost_usd'],
                    'created_at' => $row['created_at'],
                ];
            }

            unset($ev['embedding_json']);
            $ev['scores'] = [
                'gov' => (int) $ev['gov_score'],
                'zoo' => (int) $ev['zoo_score'],
                'mier' => (int) $ev['mier_score'],
                'doom' => (int) $ev['doom_score'],
            ];
            pdoom_json([
                'event' => $ev,
                'articles' => $articles,
                'assessments' => $assessments,
            ]);
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/timeline') {
            $range = ($_GET['range'] ?? 'all') === '1y' ? '1y' : 'all';
            $snapshots = $db->query('SELECT * FROM daily_snapshots ORDER BY snapshot_date ASC')->fetchAll();
            $milestones = $db->query('
                SELECT m.*, t.slug AS theme_slug, t.name AS theme_name, t.accent_hex
                FROM milestones m
                LEFT JOIN themes t ON t.id = m.theme_id
                WHERE m.is_active = 1
                ORDER BY m.occurred_on ASC
            ')->fetchAll();

            if ($range === '1y' && $snapshots) {
                $latestDate = $snapshots[count($snapshots) - 1]['snapshot_date'];
                $latestTs = strtotime($latestDate . 'T00:00:00Z') ?: time();
                $cutoff = gmdate('Y-m-d', $latestTs - 366 * 86400);
                $snapshots = array_values(array_filter($snapshots, static fn($s) => $s['snapshot_date'] >= $cutoff));
                $milestones = array_values(array_filter($milestones, static fn($m) => $m['occurred_on'] >= $cutoff));
            }
            pdoom_json(['range' => $range, 'snapshots' => $snapshots, 'milestones' => $milestones]);
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/benchmarks') {
            $benchmarks = $db->query('SELECT * FROM external_benchmarks ORDER BY id ASC')->fetchAll();
            pdoom_json([
                'benchmarks' => $benchmarks,
                'calibration' => $consts['calibrationSummary'],
            ]);
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/motorkap') {
            $group = trim((string) ($_GET['group'] ?? 'algemeen'));
            if ($group === '') {
                $group = 'algemeen';
            }
            $mode = ($_GET['mode'] ?? 'news') === 'bayes' ? 'bayes' : 'news';
            pdoom_json(pdoom_build_motorkap_payload($db, $group, $mode));
        }

        // ---------- Votes API ----------
        if ($method === 'GET' && $logicalPath === '/api/v1/votes/groups') {
            pdoom_json(['groups' => pdoom_list_groups($db)]);
        }

        if ($method === 'POST' && $logicalPath === '/api/v1/votes/groups') {
            $body = pdoom_read_json_body();
            $group = pdoom_create_group($db, $body);
            pdoom_json(['ok' => true, 'group' => $group], 201);
        }

        if ($method === 'GET' && preg_match('#^/api/v1/votes/groups/([^/]+)$#', $logicalPath, $m)) {
            $slug = trim(urldecode($m[1]));
            $group = pdoom_get_group_with_stats($db, $slug);
            if (!$group) {
                pdoom_json(['error' => 'Stemgroep niet gevonden.'], 404);
            }
            $voterHash = pdoom_resolve_voter_hash([], false, $cookiePath);
            $voterStatus = pdoom_get_voter_status($db, $slug, $voterHash);
            pdoom_json(array_merge($group, ['voterStatus' => $voterStatus]));
        }

        if ($method === 'POST' && $logicalPath === '/api/v1/votes') {
            $body = pdoom_read_json_body();
            $voterHash = pdoom_resolve_voter_hash($body, true, $cookiePath);
            $ipHash = pdoom_resolve_ip_prefix_hash();
            $res = pdoom_cast_vote($db, [
                'groupSlug' => $body['groupSlug'] ?? ($body['vote_group_slug'] ?? ($body['group'] ?? 'algemeen')),
                'vote' => $body['vote'] ?? '',
                'survivalScenario' => $body['survivalScenario'] ?? ($body['survival_scenario'] ?? null),
                'topThemeId' => $body['topThemeId'] ?? ($body['top_theme_id'] ?? null),
                'voterTokenHash' => $voterHash,
                'ipPrefixHash' => $ipHash,
                'honeypot' => $body['honeypot'] ?? '',
            ]);
            pdoom_json($res, !empty($res['edited']) ? 200 : 201);
        }

        if ($method === 'POST' && preg_match('#^/api/v1/votes/groups/([^/]+)/simulate$#', $logicalPath, $m)) {
            $slug = trim(urldecode($m[1]));
            $body = pdoom_read_json_body();
            $count = (int) ($body['count'] ?? 18);
            pdoom_json(pdoom_simulate_classroom_batch($db, $slug, $count));
        }

        // ---------- Admin API ----------
        if ($method === 'POST' && $logicalPath === '/api/v1/admin/login') {
            $body = pdoom_read_json_body();
            $pw = (string) ($body['password'] ?? '');
            if (!pdoom_admin_verify_password($pw, $config['adminPassword'])) {
                pdoom_json(['error' => 'Ongeldig beheerderswachtwoord.'], 401);
            }
            $token = pdoom_admin_create_token($config);
            pdoom_set_admin_cookie($token, $cookiePath, 12 * 3600);
            pdoom_json(['ok' => true, 'authenticated' => true]);
        }

        if ($method === 'POST' && $logicalPath === '/api/v1/admin/logout') {
            pdoom_set_admin_cookie('', $cookiePath, 0);
            pdoom_json(['ok' => true, 'authenticated' => false]);
        }

        if ($method === 'GET' && $logicalPath === '/api/v1/admin/session') {
            $sess = pdoom_admin_read_session($config);
            pdoom_json([
                'authenticated' => $sess !== null,
                'expiresAt' => $sess ? ($sess['exp'] * 1000) : null,
            ]);
        }

        if (str_starts_with($logicalPath, '/api/v1/admin/')) {
            if (pdoom_admin_read_session($config) === null) {
                pdoom_json(['error' => 'Authenticatie vereist voor redactioneel beheer.'], 401);
            }

            if ($method === 'GET' && $logicalPath === '/api/v1/admin/overview') {
                $counts = [
                    'events' => (int) $db->query('SELECT COUNT(*) FROM events')->fetchColumn(),
                    'articles' => (int) $db->query('SELECT COUNT(*) FROM articles')->fetchColumn(),
                    'assessments' => (int) $db->query('SELECT COUNT(*) FROM assessments')->fetchColumn(),
                    'milestones' => (int) $db->query('SELECT COUNT(*) FROM milestones')->fetchColumn(),
                    'groups' => (int) $db->query('SELECT COUNT(*) FROM vote_groups')->fetchColumn(),
                    'sources' => (int) $db->query('SELECT COUNT(*) FROM sources')->fetchColumn(),
                    'pipeline_runs' => (int) $db->query('SELECT COUNT(*) FROM pipeline_runs')->fetchColumn(),
                ];
                $runCost = (float) $db->query('SELECT COALESCE(SUM(total_cost_usd), 0) FROM pipeline_runs')->fetchColumn();
                $assCost = (float) $db->query('SELECT COALESCE(SUM(cost_usd), 0) FROM assessments')->fetchColumn();
                $totalCost = round(max($runCost, $assCost) * 10000.0) / 10000.0;

                $runs = [];
                foreach ($db->query('SELECT * FROM pipeline_runs ORDER BY id DESC LIMIT 20')->fetchAll() as $r) {
                    $r['details'] = pdoom_parse_json($r['details_json'] ?? null, null);
                    $runs[] = $r;
                }
                $sources = $db->query('SELECT * FROM sources ORDER BY weight DESC, id ASC')->fetchAll();
                $events = $db->query('
                    SELECT e.id, e.slug, e.primary_theme_id, e.title_nl, e.summary_nl, e.occurred_at,
                           e.fetched_at, e.is_live, e.max_source_weight, e.source_tier,
                           e.gov_score, e.zoo_score, e.mier_score, e.doom_score,
                           e.confidence, e.rationale_nl, e.prompt_version, e.model_id,
                           e.status, e.override_note,
                           t.slug AS theme_slug, t.name AS theme_name, t.accent_hex
                    FROM events e
                    JOIN themes t ON t.id = e.primary_theme_id
                    ORDER BY e.occurred_at DESC
                ')->fetchAll();
                $milestones = $db->query('
                    SELECT m.*, t.slug AS theme_slug, t.name AS theme_name
                    FROM milestones m
                    LEFT JOIN themes t ON t.id = m.theme_id
                    ORDER BY m.occurred_on DESC, m.id DESC
                ')->fetchAll();

                $articles = $db->query('
                    SELECT a.id, a.event_id, a.canonical_url, a.title, a.publisher,
                           a.source_category, a.summary, a.filter_status, a.published_at,
                           e.slug AS event_slug, e.title_nl AS event_title_nl,
                           e.fetched_at AS fetched_at, e.model_id AS event_model_id, e.is_live AS event_is_live
                    FROM articles a
                    LEFT JOIN events e ON e.id = a.event_id
                    ORDER BY COALESCE(e.fetched_at, a.published_at) DESC, a.id DESC
                    LIMIT 150
                ')->fetchAll();

                $lastDailyRun = $db->query("SELECT started_at FROM pipeline_runs WHERE run_type = 'daily' ORDER BY id DESC LIMIT 1")->fetchColumn();

                pdoom_json([
                    'counts' => $counts,
                    'totalLlmCostUsd' => $totalCost,
                    'pipeline_runs' => $runs,
                    'sources' => $sources,
                    'schedulerStatus' => [
                        'enabled' => true,
                        'running' => false,
                        'lastRunAt' => $lastDailyRun ? (string) $lastDailyRun : null,
                        'nextScheduledNote' => 'Dagelijks 04:30 CET via cron',
                    ],
                    'events' => $events,
                    'articles' => $articles,
                    'milestones' => $milestones,
                    'groups' => pdoom_list_groups($db),
                    'liveState' => pdoom_compute_live_state($db, 'algemeen'),
                    'providers' => [
                        'openrouter' => $config['openrouterApiKey'] !== '',
                        'gemini' => $config['geminiApiKey'] !== '',
                        'openai' => $config['openaiApiKey'] !== '',
                        'anthropic' => $config['anthropicApiKey'] !== '',
                    ],
                ]);
            }

            if ($method === 'POST' && $logicalPath === '/api/v1/admin/pipeline/run') {
                $body = pdoom_read_json_body();
                $runResult = pdoom_run_and_persist_pipeline($db, $config, [
                    'articles' => isset($body['articles']) && is_array($body['articles']) ? $body['articles'] : null,
                    'themeQuery' => (string) ($body['themeQuery'] ?? ''),
                    'provider' => (string) ($body['provider'] ?? 'auto'),
                    'trigger' => 'manual',
                    'limit' => (int) ($body['limit'] ?? 6),
                ]);
                $snapshot = pdoom_refresh_today_snapshot($db);
                $indexNow = ['skipped' => true, 'reason' => 'no_new_events', 'submitted' => 0];
                if (!empty($runResult['events']) && is_array($runResult['events'])) {
                    $notifyUrls = ['/', '/motorkap', '/verloop'];
                    foreach ($runResult['events'] as $evItem) {
                        $evSlug = trim((string) ($evItem['slug'] ?? ''));
                        if ($evSlug !== '') {
                            $notifyUrls[] = '/gebeurtenis/' . rawurlencode($evSlug);
                        }
                    }
                    $indexNow = pdoom_notify_indexnow($config, $notifyUrls);
                }
                pdoom_json(['ok' => true, 'run' => $runResult, 'snapshot' => $snapshot, 'indexnow' => $indexNow]);
            }

            if ($method === 'GET' && $logicalPath === '/api/v1/admin/milestones') {
                $milestones = $db->query('
                    SELECT m.*, t.slug AS theme_slug, t.name AS theme_name
                    FROM milestones m
                    LEFT JOIN themes t ON t.id = m.theme_id
                    ORDER BY m.occurred_on DESC, m.id DESC
                ')->fetchAll();
                pdoom_json(['milestones' => $milestones]);
            }

            if ($method === 'POST' && $logicalPath === '/api/v1/admin/milestones') {
                $body = pdoom_read_json_body();
                $titleNl = trim((string) ($body['title_nl'] ?? ''));
                $occurredOn = trim((string) ($body['occurred_on'] ?? ''));
                if ($titleNl === '' || $occurredOn === '') {
                    pdoom_json(['error' => 'title_nl en occurred_on zijn verplicht.'], 400);
                }
                $baseSlug = pdoom_slugify_milestone((string) ($body['slug'] ?? ($occurredOn . '-' . $titleNl)));
                $slug = $baseSlug;
                $suffix = 1;
                $chk = $db->prepare('SELECT id FROM milestones WHERE slug = ?');
                while (true) {
                    $chk->execute([$slug]);
                    if (!$chk->fetch()) {
                        break;
                    }
                    $slug = $baseSlug . '-' . (++$suffix);
                }
                $themeId = pdoom_resolve_theme_id($db, $body['theme_id'] ?? ($body['theme_slug'] ?? null));
                $ins = $db->prepare('
                    INSERT INTO milestones (
                      slug, theme_id, title_nl, description_nl, occurred_on,
                      d_gov, d_zoo, d_mier, d_doom, source_url, confirmed_by, is_active
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ');
                $ins->execute([
                    $slug,
                    $themeId,
                    $titleNl,
                    trim((string) ($body['description_nl'] ?? '')),
                    $occurredOn,
                    pdoom_clamp_delta($body['d_gov'] ?? 0),
                    pdoom_clamp_delta($body['d_zoo'] ?? 0),
                    pdoom_clamp_delta($body['d_mier'] ?? 0),
                    pdoom_clamp_delta($body['d_doom'] ?? 0),
                    !empty($body['source_url']) ? trim((string) $body['source_url']) : null,
                    trim((string) ($body['confirmed_by'] ?? 'Redactie p-doom.be')),
                    (isset($body['is_active']) && ((int) $body['is_active'] === 0 || $body['is_active'] === false)) ? 0 : 1,
                ]);
                $id = (int) $db->lastInsertId();
                $sel = $db->prepare('SELECT m.*, t.slug AS theme_slug, t.name AS theme_name FROM milestones m LEFT JOIN themes t ON t.id = m.theme_id WHERE m.id = ?');
                $sel->execute([$id]);
                $milestone = $sel->fetch();
                $snapshot = pdoom_refresh_today_snapshot($db);
                pdoom_json(['ok' => true, 'milestone' => $milestone, 'snapshot' => $snapshot], 201);
            }

            if ($method === 'PUT' && preg_match('#^/api/v1/admin/milestones/([^/]+)$#', $logicalPath, $m)) {
                $param = urldecode($m[1]);
                $st = ctype_digit($param)
                    ? $db->prepare('SELECT * FROM milestones WHERE id = ?')
                    : $db->prepare('SELECT * FROM milestones WHERE slug = ?');
                $st->execute([ctype_digit($param) ? (int) $param : $param]);
                $existing = $st->fetch();
                if (!$existing) {
                    pdoom_json(['error' => 'Mijlpaal niet gevonden.'], 404);
                }
                $body = pdoom_read_json_body();
                $themeId = (isset($body['theme_id']) || isset($body['theme_slug']))
                    ? pdoom_resolve_theme_id($db, $body['theme_id'] ?? $body['theme_slug'])
                    : $existing['theme_id'];
                $upd = $db->prepare('
                    UPDATE milestones
                    SET theme_id = ?, title_nl = ?, description_nl = ?, occurred_on = ?,
                        d_gov = ?, d_zoo = ?, d_mier = ?, d_doom = ?, source_url = ?, confirmed_by = ?, is_active = ?
                    WHERE id = ?
                ');
                $upd->execute([
                    $themeId,
                    isset($body['title_nl']) ? trim((string) $body['title_nl']) : $existing['title_nl'],
                    isset($body['description_nl']) ? trim((string) $body['description_nl']) : $existing['description_nl'],
                    isset($body['occurred_on']) ? trim((string) $body['occurred_on']) : $existing['occurred_on'],
                    isset($body['d_gov']) ? pdoom_clamp_delta($body['d_gov']) : $existing['d_gov'],
                    isset($body['d_zoo']) ? pdoom_clamp_delta($body['d_zoo']) : $existing['d_zoo'],
                    isset($body['d_mier']) ? pdoom_clamp_delta($body['d_mier']) : $existing['d_mier'],
                    isset($body['d_doom']) ? pdoom_clamp_delta($body['d_doom']) : $existing['d_doom'],
                    array_key_exists('source_url', $body) ? ($body['source_url'] ? trim((string) $body['source_url']) : null) : $existing['source_url'],
                    isset($body['confirmed_by']) ? trim((string) $body['confirmed_by']) : $existing['confirmed_by'],
                    isset($body['is_active']) ? ($body['is_active'] ? 1 : 0) : $existing['is_active'],
                    (int) $existing['id'],
                ]);
                $sel = $db->prepare('SELECT m.*, t.slug AS theme_slug, t.name AS theme_name FROM milestones m LEFT JOIN themes t ON t.id = m.theme_id WHERE m.id = ?');
                $sel->execute([(int) $existing['id']]);
                $snapshot = pdoom_refresh_today_snapshot($db);
                pdoom_json(['ok' => true, 'milestone' => $sel->fetch(), 'snapshot' => $snapshot]);
            }

            if ($method === 'DELETE' && preg_match('#^/api/v1/admin/milestones/([^/]+)$#', $logicalPath, $m)) {
                $param = urldecode($m[1]);
                $st = ctype_digit($param)
                    ? $db->prepare('SELECT id FROM milestones WHERE id = ?')
                    : $db->prepare('SELECT id FROM milestones WHERE slug = ?');
                $st->execute([ctype_digit($param) ? (int) $param : $param]);
                $existing = $st->fetch();
                if (!$existing) {
                    pdoom_json(['error' => 'Mijlpaal niet gevonden.'], 404);
                }
                $db->prepare('DELETE FROM milestones WHERE id = ?')->execute([(int) $existing['id']]);
                $snapshot = pdoom_refresh_today_snapshot($db);
                pdoom_json(['ok' => true, 'snapshot' => $snapshot]);
            }

            if ($method === 'PATCH' && preg_match('#^/api/v1/admin/events/([^/]+)/override$#', $logicalPath, $m)) {
                $param = trim(urldecode($m[1]));
                $st = ctype_digit($param)
                    ? $db->prepare('SELECT * FROM events WHERE id = ?')
                    : $db->prepare('SELECT * FROM events WHERE slug = ?');
                $st->execute([ctype_digit($param) ? (int) $param : $param]);
                $existing = $st->fetch();
                if (!$existing) {
                    pdoom_json(['error' => 'Gebeurtenis niet gevonden.'], 404);
                }

                $body = pdoom_read_json_body();
                $nextScores = [];
                foreach (['gov_score', 'zoo_score', 'mier_score', 'doom_score'] as $field) {
                    $shortKey = str_replace('_score', '', $field);
                    $raw = $body[$field] ?? ($body[$shortKey] ?? null);
                    if ($raw !== null) {
                        if (!is_numeric($raw) || (int) $raw < -2 || (int) $raw > 2) {
                            pdoom_json(['error' => "{$field} moet een geheel getal zijn tussen -2 en 2."], 400);
                        }
                        $nextScores[$field] = (int) $raw;
                    } else {
                        $nextScores[$field] = (int) $existing[$field];
                    }
                }
                $nextThemeId = (isset($body['primary_theme_id']) || isset($body['theme_slug']))
                    ? (pdoom_resolve_theme_id($db, $body['primary_theme_id'] ?? $body['theme_slug']) ?? (int) $existing['primary_theme_id'])
                    : (int) $existing['primary_theme_id'];
                $note = trim((string) ($body['override_note'] ?? '')) ?: 'Handmatige redactionele correctie';

                $db->prepare("
                    UPDATE events
                    SET primary_theme_id = ?, gov_score = ?, zoo_score = ?, mier_score = ?, doom_score = ?,
                        override_note = ?, status = 'manual_override'
                    WHERE id = ?
                ")->execute([
                    $nextThemeId,
                    $nextScores['gov_score'],
                    $nextScores['zoo_score'],
                    $nextScores['mier_score'],
                    $nextScores['doom_score'],
                    $note,
                    (int) $existing['id'],
                ]);
                pdoom_reindex_event($db, (int) $existing['id']);
                $sel = $db->prepare('SELECT e.*, t.slug AS theme_slug, t.name AS theme_name, t.accent_hex FROM events e JOIN themes t ON t.id = e.primary_theme_id WHERE e.id = ?');
                $sel->execute([(int) $existing['id']]);
                $snapshot = pdoom_refresh_today_snapshot($db);
                pdoom_json(['ok' => true, 'event' => $sel->fetch(), 'snapshot' => $snapshot]);
            }

            if ($method === 'POST' && $logicalPath === '/api/v1/admin/groups') {
                $group = pdoom_create_group($db, pdoom_read_json_body());
                pdoom_json(['ok' => true, 'group' => $group], 201);
            }

            if ($method === 'DELETE' && preg_match('#^/api/v1/admin/groups/([^/]+)$#', $logicalPath, $m)) {
                $param = trim(urldecode($m[1]));
                $st = ctype_digit($param)
                    ? $db->prepare('SELECT id, slug FROM vote_groups WHERE id = ?')
                    : $db->prepare('SELECT id, slug FROM vote_groups WHERE slug = ?');
                $st->execute([ctype_digit($param) ? (int) $param : $param]);
                $existing = $st->fetch();
                if (!$existing) {
                    pdoom_json(['error' => 'Stemgroep niet gevonden.'], 404);
                }
                if ($existing['slug'] === 'algemeen') {
                    pdoom_json(['error' => "De standaardgroep 'algemeen' kan niet verwijderd worden."], 400);
                }
                $db->prepare('DELETE FROM vote_groups WHERE id = ?')->execute([(int) $existing['id']]);
                pdoom_json(['ok' => true]);
            }

            pdoom_json(['error' => 'Admin endpoint niet gevonden.'], 404);
        }

        // ---------- Open Graph Social Share ----------
        if ($method === 'GET' && preg_match('#^/share/(ja|nee)/og\.png$#i', $logicalPath, $m)) {
            $vote = strtolower($m[1]);
            $nuanceMap = [
                'regie' => 'Menselijke Regie',
                'zoo' => 'De Gouden Kooi p(zoo)',
                'mier' => 'De Mierenhoop',
            ];
            $rawNuance = strtolower(trim((string) ($_GET['nuance'] ?? '')));
            $nuance = ($vote === 'nee' && isset($nuanceMap[$rawNuance])) ? $rawNuance : null;
            $groupSlug = trim((string) ($_GET['group'] ?? 'algemeen')) ?: 'algemeen';
            $state = pdoom_compute_live_state($db, $groupSlug);

            $pngBytes = pdoom_render_share_og_png($vote, $nuance, $state);
            if ($pngBytes === null) {
                $docRoot = rtrim((string) ($_SERVER['DOCUMENT_ROOT'] ?? ''), '/');
                $fallbackPng = $docRoot !== '' ? $docRoot . '/og-image.png' : dirname(__DIR__) . '/public/og-image.png';
                if (is_file($fallbackPng)) {
                    $pngBytes = file_get_contents($fallbackPng) ?: null;
                }
            }

            if ($pngBytes === null) {
                http_response_code(500);
                header('Content-Type: text/plain; charset=utf-8');
                echo 'Open Graph PNG kon niet gegenereerd worden.';
                return true;
            }

            header('Content-Type: image/png');
            header('Cache-Control: public, max-age=300');
            echo $pngBytes;
            return true;
        }

        if ($method === 'GET' && preg_match('#^/share/(ja|nee)/og\.svg$#i', $logicalPath, $m)) {
            $vote = strtolower($m[1]);
            $nuanceMap = [
                'regie' => 'Menselijke Regie',
                'zoo' => 'De Gouden Kooi p(zoo)',
                'mier' => 'De Mierenhoop',
            ];
            $rawNuance = strtolower(trim((string) ($_GET['nuance'] ?? '')));
            $nuance = ($vote === 'nee' && isset($nuanceMap[$rawNuance])) ? $rawNuance : null;
            $groupSlug = trim((string) ($_GET['group'] ?? 'algemeen')) ?: 'algemeen';
            $state = pdoom_compute_live_state($db, $groupSlug);

            $isJa = $vote === 'ja';
            $choiceColor = $isJa ? '#FF3521' : '#009B48';
            $choiceHeadline = $isJa ? 'JA, AI WORDT HET EINDE' : 'NEE, DE MENS OVERLEEFT';
            $nuanceLine = $nuance
                ? 'Scenario: ' . $nuanceMap[$nuance]
                : ($isJa ? 'Stem uitgebracht voor p(doom)' : 'Stem uitgebracht voor overleving');

            $t50Text = number_format($state['bayes']['t50'], 2, '.', '') . ' JAAR';
            $pDoomNews = number_format($state['cox']['probs']['doom'] * 100, 1, '.', '') . '%';
            $pDoomBayes = number_format($state['bayes']['probs']['doom'] * 100, 1, '.', '') . '%';
            $jaPct = number_format($state['votes']['ja_pct'], 1, '.', '') . '%';
            $neePct = number_format($state['votes']['nee_pct'], 1, '.', '') . '%';
            $statusLabel = $state['cox']['govLevel']['shortLabel'];
            $statusColor = match ($state['cox']['govLevel']['code']) {
                'red' => '#FF3521',
                'orange' => '#FBBA00',
                default => '#009B48',
            };

            header('Content-Type: image/svg+xml; charset=utf-8');
            header('Cache-Control: no-cache, max-age=0');
            echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
            echo '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="p-doom.be I VOTED deelkaart">'
                . '<rect width="1200" height="630" fill="#22262D" />'
                . '<rect x="0" y="0" width="1200" height="14" fill="' . $choiceColor . '" />'
                . '<rect x="0" y="556" width="1200" height="74" fill="#1A1D22" />'
                . '<g transform="translate(64, 58)">'
                . '<rect x="0" y="0" width="184" height="44" rx="22" fill="#FFFFFF" />'
                . '<circle cx="24" cy="22" r="8" fill="' . $choiceColor . '" />'
                . '<text x="44" y="29" font-family="Barlow Condensed, Arial, sans-serif" font-size="24" font-weight="700" fill="#22262D" letter-spacing="1.5">I VOTED</text>'
                . '<rect x="200" y="0" width="210" height="44" rx="22" fill="#1A1D22" stroke="' . $statusColor . '" stroke-width="2" />'
                . '<text x="305" y="29" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="18" font-weight="700" fill="' . $statusColor . '">STATUS: ' . pdoom_escape_xml($statusLabel) . '</text>'
                . '</g>'
                . '<text x="64" y="168" font-family="Lato, Arial, sans-serif" font-size="26" font-weight="700" fill="#BFBFBF">DE STEM VAN HET VOLK · ' . pdoom_escape_xml($state['group']['title']) . '</text>'
                . '<text x="64" y="246" font-family="Barlow Condensed, Arial, sans-serif" font-size="76" font-weight="700" fill="' . $choiceColor . '" letter-spacing="1">' . pdoom_escape_xml($choiceHeadline) . '</text>'
                . '<text x="64" y="296" font-family="Lato, Arial, sans-serif" font-size="28" fill="#FFFFFF">' . pdoom_escape_xml($nuanceLine) . '</text>'
                . '<g transform="translate(64, 344)">'
                . '<rect x="0" y="0" width="336" height="162" rx="24" fill="#1A1D22" stroke="#4E5460" stroke-width="1.5" />'
                . '<text x="28" y="42" font-family="Lato, Arial, sans-serif" font-size="18" font-weight="700" fill="#BFBFBF">LIVE AFTELKLOK T50</text>'
                . '<text x="28" y="102" font-family="Barlow Condensed, Arial, sans-serif" font-size="56" font-weight="700" fill="#FFFFFF">' . pdoom_escape_xml($t50Text) . '</text>'
                . '<text x="28" y="138" font-family="IBM Plex Mono, monospace" font-size="18" fill="#FBBA00">Met publieksstemmen (N=' . (int) $state['votes']['total'] . ')</text>'
                . '<rect x="364" y="0" width="336" height="162" rx="24" fill="#1A1D22" stroke="#4E5460" stroke-width="1.5" />'
                . '<text x="392" y="42" font-family="Lato, Arial, sans-serif" font-size="18" font-weight="700" fill="#BFBFBF">P(DOOM) VERGELIJKING</text>'
                . '<text x="392" y="96" font-family="Barlow Condensed, Arial, sans-serif" font-size="48" font-weight="700" fill="#FF3521">' . pdoom_escape_xml($pDoomBayes) . ' Volk+Nieuws</text>'
                . '<text x="392" y="138" font-family="IBM Plex Mono, monospace" font-size="18" fill="#BFBFBF">Puur nieuwsmodel: ' . pdoom_escape_xml($pDoomNews) . '</text>'
                . '<rect x="728" y="0" width="344" height="162" rx="24" fill="#920000" />'
                . '<text x="756" y="42" font-family="Lato, Arial, sans-serif" font-size="18" font-weight="700" fill="#FFFFFF">HUIDIGE STEMSTAND</text>'
                . '<text x="756" y="96" font-family="Barlow Condensed, Arial, sans-serif" font-size="46" font-weight="700" fill="#FFFFFF">' . pdoom_escape_xml($jaPct) . ' JA · ' . pdoom_escape_xml($neePct) . ' NEE</text>'
                . '<text x="756" y="138" font-family="Lato, Arial, sans-serif" font-size="20" fill="#FFFFFF">Scan of bezoek p-doom.be/stem</text>'
                . '</g>'
                . '<text x="64" y="601" font-family="Lato, Arial, sans-serif" font-size="22" font-weight="700" fill="#FFFFFF">p-doom.be</text>'
                . '<text x="200" y="601" font-family="Lato, Arial, sans-serif" font-size="20" fill="#BFBFBF">Initiatief van cursisten Full stack &amp; AI automation developer · SyntraPXL</text>'
                . '</svg>';
            return true;
        }

        if ($method === 'GET' && preg_match('#^/share/(ja|nee)$#i', $logicalPath, $m)) {
            $vote = strtolower($m[1]);
            $nuanceMap = [
                'regie' => 'Menselijke Regie',
                'zoo' => 'De Gouden Kooi p(zoo)',
                'mier' => 'De Mierenhoop',
            ];
            $rawNuance = strtolower(trim((string) ($_GET['nuance'] ?? '')));
            $nuance = ($vote === 'nee' && isset($nuanceMap[$rawNuance])) ? $rawNuance : null;
            $groupSlug = trim((string) ($_GET['group'] ?? 'algemeen')) ?: 'algemeen';
            $state = pdoom_compute_live_state($db, $groupSlug);

            $isJa = $vote === 'ja';
            $voteLabel = $isJa ? 'JA, AI wordt het einde' : 'NEE, de mens overleeft';
            $nuanceSuffix = $nuance ? ' (' . $nuanceMap[$nuance] . ')' : '';
            $title = 'Ik stemde ' . strtoupper($vote) . $nuanceSuffix . ' op p-doom.be · T50 = ' . number_format($state['bayes']['t50'], 1, '.', '') . ' jaar';
            $description = "{$voteLabel}{$nuanceSuffix}. Live publieksstand in '{$state['group']['title']}': "
                . number_format($state['votes']['ja_pct'], 1, '.', '') . '% JA vs '
                . number_format($state['votes']['nee_pct'], 1, '.', '') . "% NEE ({$state['votes']['total']} stemmen). Initiatief van cursisten Full stack & AI automation developer · SyntraPXL.";

            $host = $_SERVER['HTTP_HOST'] ?? 'p-doom.be';
            $proto = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
            $baseUrl = $proto . '://' . $host . $config['basePath'];
            $targetPath = $config['basePath'] . '/stem/' . rawurlencode((string) $state['group']['slug']);
            $qArr = ['group' => $state['group']['slug']];
            if ($nuance) {
                $qArr['nuance'] = $nuance;
            }
            $qs = http_build_query($qArr);
            $ogImageUrl = $baseUrl . '/share/' . $vote . '/og.png?' . $qs;
            $canonicalUrl = $baseUrl . '/share/' . $vote . '?' . $qs;
            $accent = $isJa ? '#FF3521' : '#009B48';
            $isCrawler = pdoom_is_social_crawler((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''));
            $metaRefresh = $isCrawler
                ? ''
                : '<meta http-equiv="refresh" content="0;url=' . pdoom_escape_xml($targetPath) . '">';
            $ogImageAlt = 'p-doom.be I VOTED (' . strtoupper($vote) . ') deelkaart';

            header('Content-Type: text/html; charset=utf-8');
            header('Vary: User-Agent');
            echo '<!doctype html><html lang="nl"><head>'
                . '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
                . '<title>' . pdoom_escape_xml($title) . '</title>'
                . '<link rel="canonical" href="' . pdoom_escape_xml($canonicalUrl) . '">'
                . '<link rel="icon" type="image/svg+xml" href="/favicon.svg">'
                . '<link rel="icon" href="/favicon.ico" sizes="any">'
                . '<meta name="description" content="' . pdoom_escape_xml($description) . '">'
                . '<meta property="og:type" content="website">'
                . '<meta property="og:locale" content="nl_BE">'
                . '<meta property="og:site_name" content="p-doom.be · SyntraPXL">'
                . '<meta property="og:title" content="' . pdoom_escape_xml($title) . '">'
                . '<meta property="og:description" content="' . pdoom_escape_xml($description) . '">'
                . '<meta property="og:url" content="' . pdoom_escape_xml($canonicalUrl) . '">'
                . '<meta property="og:image" content="' . pdoom_escape_xml($ogImageUrl) . '">'
                . '<meta property="og:image:secure_url" content="' . pdoom_escape_xml($ogImageUrl) . '">'
                . '<meta property="og:image:type" content="image/png">'
                . '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
                . '<meta property="og:image:alt" content="' . pdoom_escape_xml($ogImageAlt) . '">'
                . '<meta name="twitter:card" content="summary_large_image">'
                . '<meta name="twitter:title" content="' . pdoom_escape_xml($title) . '">'
                . '<meta name="twitter:description" content="' . pdoom_escape_xml($description) . '">'
                . '<meta name="twitter:image" content="' . pdoom_escape_xml($ogImageUrl) . '">'
                . '<meta name="twitter:image:alt" content="' . pdoom_escape_xml($ogImageAlt) . '">'
                . $metaRefresh
                . '<style>body{margin:0;font-family:Lato,Arial,sans-serif;background:#22262D;color:#FFFFFF;display:grid;place-items:center;min-height:100vh;padding:24px;}'
                . '.card{max-width:620px;background:#1A1D22;border-radius:16px;padding:32px;border:1px solid #4E5460;}'
                . '.badge{display:inline-block;background:' . $accent . ';color:#FFFFFF;font-weight:700;border-radius:6px;padding:6px 14px;font-size:13px;letter-spacing:.08em;}'
                . 'h1{margin:16px 0 8px;font-size:28px;line-height:1.2;}p{color:#BFBFBF;line-height:1.5;margin:0 0 20px;}'
                . 'a.btn{display:inline-block;background:#FF3521;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;}</style>'
                . '</head><body><main class="card">'
                . '<span class="badge">I VOTED · ' . strtoupper($vote) . '</span>'
                . '<h1>' . pdoom_escape_xml($voteLabel . $nuanceSuffix) . '</h1>'
                . '<p>' . pdoom_escape_xml($description) . '</p>'
                . '<a class="btn" href="' . pdoom_escape_xml($targetPath) . '">Ga naar het stembriefje van ' . pdoom_escape_xml($state['group']['title']) . '</a>'
                . '</main></body></html>';
            return true;
        }

        if (str_starts_with($logicalPath, '/api/')) {
            pdoom_json(['error' => 'API-route niet gevonden.'], 404);
        }

        return false;
    } catch (PdoomHttpException $e) {
        pdoom_json(['error' => $e->getMessage(), 'code' => $e->errorCode], $e->statusCode);
    } catch (Throwable $e) {
        pdoom_json(['error' => 'Interne serverfout: ' . $e->getMessage()], 500);
    }
}
