<?php
declare(strict_types=1);

/**
 * Open PDO SQLite connection with WAL mode and foreign keys enabled.
 */
function pdoom_open_db(string $dbPath): PDO
{
    $dir = dirname($dbPath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }

    $pdo = new PDO('sqlite:' . $dbPath, null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_TIMEOUT => 5,
    ]);
    $pdo->exec('PRAGMA journal_mode = WAL;');
    $pdo->exec('PRAGMA foreign_keys = ON;');
    return $pdo;
}

function pdoom_parse_json(?string $raw, mixed $fallback = []): mixed
{
    if ($raw === null || trim($raw) === '') {
        return $fallback;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : $fallback;
}

/**
 * Maak platte tekst van een feedfragment: geen tags, geen HTML-entiteiten zoals &nbsp;, enkele spaties.
 */
function pdoom_plain_text(string $text): string
{
    $plain = html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    return trim((string) preg_replace('/[\s\x{00A0}]+/u', ' ', $plain));
}

/**
 * Synchronize one event and its linked articles into events_fts (FTS5).
 */
function pdoom_sync_event_fts(PDO $db, int $eventId): bool
{
    $stmt = $db->prepare('
        SELECT e.id, e.title_nl, e.summary_nl, e.rationale_nl, t.name AS theme_name
        FROM events e
        JOIN themes t ON t.id = e.primary_theme_id
        WHERE e.id = ?
    ');
    $stmt->execute([$eventId]);
    $ev = $stmt->fetch();

    $del = $db->prepare('DELETE FROM events_fts WHERE event_id = ?');
    $del->execute([$eventId]);

    if (!$ev) {
        return false;
    }

    $artStmt = $db->prepare('
        SELECT title, publisher, summary
        FROM articles
        WHERE event_id = ?
        ORDER BY published_at DESC
    ');
    $artStmt->execute([$eventId]);
    $articles = $artStmt->fetchAll();

    $articleParts = [];
    foreach ($articles as $a) {
        $chunks = array_filter([
            $a['title'] ?? '',
            $a['publisher'] ?? '',
            $a['summary'] ?? '',
        ], static fn($v) => trim((string) $v) !== '');
        if ($chunks) {
            $articleParts[] = implode(' ', $chunks);
        }
    }
    $articlesText = implode(' | ', $articleParts);

    $ins = $db->prepare('
        INSERT INTO events_fts (event_id, title_nl, summary_nl, rationale_nl, theme_name, articles_text)
        VALUES (?, ?, ?, ?, ?, ?)
    ');
    $ins->execute([
        (int) $ev['id'],
        (string) ($ev['title_nl'] ?? ''),
        (string) ($ev['summary_nl'] ?? ''),
        (string) ($ev['rationale_nl'] ?? ''),
        (string) ($ev['theme_name'] ?? ''),
        $articlesText,
    ]);
    return true;
}

function pdoom_resolve_theme_id(PDO $db, mixed $themeIdOrSlug): ?int
{
    if ($themeIdOrSlug === null || $themeIdOrSlug === '') {
        return null;
    }
    if (is_int($themeIdOrSlug) || ctype_digit((string) $themeIdOrSlug)) {
        $st = $db->prepare('SELECT id FROM themes WHERE id = ?');
        $st->execute([(int) $themeIdOrSlug]);
        $row = $st->fetch();
        return $row ? (int) $row['id'] : null;
    }
    $st = $db->prepare('SELECT id FROM themes WHERE slug = ?');
    $st->execute([trim((string) $themeIdOrSlug)]);
    $row = $st->fetch();
    return $row ? (int) $row['id'] : null;
}
