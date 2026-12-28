<?php
declare(strict_types=1);

/**
 * Eenmalig: haalt HTML-entiteiten zoals &nbsp; uit bestaande samenvattingen en werkt de zoekindex bij.
 * Zonder argument toont het script enkel wat er zou wijzigen. Met --apply schrijft het weg.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

$apply = in_array('--apply', $argv, true);
$config = pdoom_load_config(dirname(__DIR__));
$db = pdoom_open_db($config['dbPath']);

$touched = [];
$count = ['events' => 0, 'articles' => 0];
$db->beginTransaction();
foreach (['events' => 'summary_nl', 'articles' => 'summary'] as $table => $col) {
    $key = $table === 'events' ? 'id' : 'event_id';
    $upd = $db->prepare("UPDATE $table SET $col = ? WHERE id = ?");
    foreach ($db->query("SELECT id, $key AS event_ref, $col AS txt FROM $table WHERE $col LIKE '%&%;%'")->fetchAll() as $row) {
        $clean = pdoom_plain_text((string) $row['txt']);
        if ($clean === $row['txt']) {
            continue;
        }
        $count[$table]++;
        if ($count[$table] <= 3) {
            echo "- {$row['txt']}\n+ {$clean}\n";
        }
        $upd->execute([$clean, (int) $row['id']]);
        if ($row['event_ref'] !== null) {
            $touched[(int) $row['event_ref']] = true;
        }
    }
}
foreach (array_keys($touched) as $eventId) {
    pdoom_sync_event_fts($db, $eventId);
}
$apply ? $db->commit() : $db->rollBack();

echo ($apply ? 'Bijgewerkt: ' : 'Proefrun, niets gewijzigd: ')
    . "{$count['events']} gebeurtenissen, {$count['articles']} artikels, " . count($touched) . " zoekingangen\n";
