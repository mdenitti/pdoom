<?php
declare(strict_types=1);

ini_set('display_errors', '0');

$appRoot = is_dir('/data/sites/web/hellocodebe/pdoom-app/php')
    ? '/data/sites/web/hellocodebe/pdoom-app'
    : dirname(__DIR__);

require_once $appRoot . '/php/router.php';

$config = pdoom_load_config($appRoot);
$rawDocRoot = (string) ($_SERVER['DOCUMENT_ROOT'] ?? '');
$docRoot = $rawDocRoot !== '' ? (realpath($rawDocRoot) ?: $rawDocRoot) : '';
$docRoot = rtrim(str_replace('\\', '/', $docRoot), '/');
$curDir = rtrim(str_replace('\\', '/', (realpath(__DIR__) ?: __DIR__)), '/');
if ($docRoot !== '' && $curDir === $docRoot) {
    $config['basePath'] = '';
} elseif ($docRoot !== '' && str_starts_with($curDir, $docRoot . '/')) {
    $config['basePath'] = substr($curDir, strlen($docRoot));
}
$rawUri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
$pathOnly = (string) (parse_url($rawUri, PHP_URL_PATH) ?? '/');
$base = $config['basePath'];
if ($base !== '' && ($pathOnly === $base || str_starts_with($pathOnly, $base . '/'))) {
    $logicalPath = substr($pathOnly, strlen($base));
    if ($logicalPath === '' || $logicalPath === false) {
        $logicalPath = '/';
    }
} else {
    $logicalPath = $pathOnly !== '' ? $pathOnly : '/';
}

$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

if (
    str_starts_with($logicalPath, '/api/')
    || str_starts_with($logicalPath, '/share/')
    || $logicalPath === '/badge.svg'
    || $logicalPath === '/sitemap.xml'
    || $logicalPath === '/robots.txt'
) {
    pdoom_handle_request($config, $logicalPath, $method);
    exit;
}

// Serve built Vite SPA entrypoint with route-specific canonical & SEO tags
$spaHtml = __DIR__ . '/index.html';
if (is_file($spaHtml)) {
    $html = file_get_contents($spaHtml);
    if ($html === false) {
        http_response_code(500);
        header('Content-Type: text/plain; charset=utf-8');
        echo "Kon frontend bundle niet lezen.";
        exit;
    }
    $meta = pdoom_resolve_spa_seo($config, $logicalPath);
    $rendered = pdoom_inject_spa_seo($html, $meta);
    http_response_code((int) ($meta['status'] ?? 200));
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-cache, must-revalidate');
    if ($method !== 'HEAD') {
        echo $rendered;
    }
    exit;
}

http_response_code(503);
header('Content-Type: text/plain; charset=utf-8');
echo "p-doom.be frontend bundle niet gevonden.";
