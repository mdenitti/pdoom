<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

const PDOOM_LOCAL_DIM = 256;

function pdoom_synonym_map(): array
{
    return [
        'zelfverbetering' => ['rsi', 'recursive', 'self', 'improvement', 'kernel', 'onderzoeksassistent', 'onderzoekslus'],
        'recursief' => ['rsi', 'recursive', 'self', 'improvement', 'zelfverbetering'],
        'recursieve' => ['rsi', 'recursive', 'self', 'improvement', 'zelfverbetering'],
        'rsi' => ['zelfverbetering', 'recursive', 'self', 'improvement', 'kernel', 'onderzoekslus'],
        'gouden' => ['zoo', 'disempowerment', 'companion', 'takeover', 'kooi', 'afhankelijkheid'],
        'kooi' => ['zoo', 'disempowerment', 'companion', 'takeover', 'gouden', 'afhankelijkheid'],
        'gouden kooi' => ['zoo', 'disempowerment', 'companion', 'takeover', 'comfortabele', 'afhankelijkheid'],
        'p(zoo)' => ['zoo', 'gouden', 'kooi', 'disempowerment', 'companion', 'takeover', 'afhankelijkheid'],
        'p-zoo' => ['zoo', 'gouden', 'kooi', 'disempowerment', 'companion', 'takeover', 'afhankelijkheid'],
        'afhankelijkheid' => ['zoo', 'gouden', 'kooi', 'companion', 'disempowerment', 'machtsoverdracht'],
        'machtsovername' => ['takeover', 'zoo', 'disempowerment', 'afhankelijkheid', 'beslissingsmacht'],
        'mierenhoop' => ['indifference', 'autonomous', 'mier', 'ecosystem', 'autonome'],
        'uitsterving' => ['doom', 'extinction', 'cbrn', 'catastrofe', 'crash'],
        'catastrofe' => ['doom', 'extinction', 'uitsterving', 'crash'],
        'beleid' => ['policies', 'governance', 'eu', 'ai', 'act', 'audit', 'richtlijn', 'toezicht', 'wetgeving'],
        'audits' => ['policies', 'governance', 'eu', 'ai', 'act', 'audit', 'toezicht'],
        'audit' => ['policies', 'governance', 'eu', 'ai', 'act', 'audits', 'toezicht'],
        'toezicht' => ['policies', 'governance', 'audit', 'beleid', 'handhaving'],
        'rekenkracht' => ['capabilities', 'compute', 'cluster', 'gigawatt', 'datacentrum', 'datacenter', 'flop'],
        'datacentrum' => ['capabilities', 'compute', 'cluster', 'gigawatt', 'rekenkracht', 'datacenter'],
        'datacenter' => ['capabilities', 'compute', 'cluster', 'gigawatt', 'rekenkracht', 'datacentrum'],
        'scheming' => ['misalignment', 'deceptive', 'sandbagging', 'misleiding', 'eval'],
        'sandbagging' => ['misalignment', 'deceptive', 'scheming', 'eval', 'aisi', 'onderprestatie'],
        'misleiding' => ['misalignment', 'deceptive', 'scheming', 'sandbagging'],
        'misleidend' => ['misalignment', 'deceptive', 'scheming', 'sandbagging'],
        'cyberaanval' => ['cybersecurity', 'zero', 'day', 'exploit', 'model', 'weights', 'kwetsbaarheid'],
        'kwetsbaarheid' => ['cybersecurity', 'zero', 'day', 'exploit', 'patch'],
        'gewichtendiefstal' => ['cybersecurity', 'model', 'weights', 'diefstal'],
        'biowapen' => ['cbrn', 'bio', 'biosecurity', 'biologisch', 'synthese', 'uplift', 'pathogeen'],
        'biologisch' => ['cbrn', 'biosecurity', 'synthese', 'uplift', 'bioveiligheid'],
        'stopknop' => ['instrumental', 'shutdown', 'power', 'seeking', 'resource', 'retentie'],
        'instrumenteel' => ['instrumental', 'power', 'seeking', 'resource', 'retentie', 'stopknop'],
        'wapenwedloop' => ['lab', 'race', 'competitie', 'open', 'weight', 'red', 'teaming'],
        'recursive' => ['rsi', 'zelfverbetering', 'kernel', 'onderzoeksassistent'],
        'disempowerment' => ['zoo', 'gouden', 'kooi', 'afhankelijkheid', 'takeover', 'machtsovername'],
        'companion' => ['zoo', 'gouden', 'kooi', 'afhankelijkheid', 'takeover'],
        'indifference' => ['mierenhoop', 'mier', 'autonomous', 'autonome'],
        'extinction' => ['uitsterving', 'doom', 'cbrn'],
        'governance' => ['beleid', 'policies', 'audit', 'toezicht', 'handhaving'],
        'compute' => ['rekenkracht', 'capabilities', 'cluster', 'datacentrum'],
        'deceptive' => ['scheming', 'misalignment', 'sandbagging', 'misleiding'],
        'alignment' => ['misalignment', 'scheming', 'sandbagging', 'veiligheid'],
    ];
}

function pdoom_normalize_text(string $raw): string
{
    $lower = mb_strtolower($raw, 'UTF-8');
    $trans = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $lower);
    if ($trans !== false) {
        $lower = $trans;
    }
    $clean = preg_replace('/[^a-z0-9]+/', ' ', $lower) ?? '';
    return trim($clean);
}

function pdoom_fnv1a32(string $str, int $seed = 2166136261): int
{
    $h = $seed & 0xFFFFFFFF;
    $len = strlen($str);
    for ($i = 0; $i < $len; $i++) {
        $h ^= ord($str[$i]);
        $h = ($h * 16777619) & 0xFFFFFFFF;
    }
    return $h & 0xFFFFFFFF;
}

function pdoom_add_hashed_feature(array &$vec, string $feature, float $weight): void
{
    $h1 = pdoom_fnv1a32($feature, 2166136261);
    $h2 = pdoom_fnv1a32($feature, 0x9e3779b9);
    $idx = $h1 % PDOOM_LOCAL_DIM;
    $sign = ($h2 & 1) === 0 ? 1.0 : -1.0;
    $vec[$idx] += $sign * $weight;
}

function pdoom_l2_normalize(array $vec): array
{
    $normSq = 0.0;
    foreach ($vec as $v) {
        $normSq += $v * $v;
    }
    if ($normSq <= 0.0) {
        return array_values($vec);
    }
    $inv = 1.0 / sqrt($normSq);
    $out = [];
    foreach ($vec as $v) {
        $out[] = round($v * $inv * 1e6) / 1e6;
    }
    return $out;
}

function pdoom_compute_local_embedding(string $text): array
{
    $norm = pdoom_normalize_text($text);
    $vec = array_fill(0, PDOOM_LOCAL_DIM, 0.0);
    if ($norm === '') {
        return $vec;
    }

    $synMap = pdoom_synonym_map();
    $tokens = array_values(array_filter(preg_split('/\s+/', $norm) ?: [], static fn($t) => strlen($t) >= 2));
    $expanded = [];
    $count = count($tokens);

    for ($i = 0; $i < $count; $i++) {
        $tok = $tokens[$i];
        pdoom_add_hashed_feature($vec, 'w:' . $tok, 2.2);

        if ($i + 1 < $count) {
            $bi = $tok . ' ' . $tokens[$i + 1];
            pdoom_add_hashed_feature($vec, 'b:' . $bi, 1.4);
            if (isset($synMap[$bi])) {
                foreach ($synMap[$bi] as $s) {
                    $expanded[] = $s;
                }
            }
        }

        if (isset($synMap[$tok])) {
            foreach ($synMap[$tok] as $s) {
                $expanded[] = $s;
            }
        }

        $padded = '#' . $tok . '#';
        $pLen = strlen($padded);
        for ($j = 0; $j <= $pLen - 3; $j++) {
            pdoom_add_hashed_feature($vec, 'c:' . substr($padded, $j, 3), 0.45);
        }
    }

    foreach ($expanded as $syn) {
        pdoom_add_hashed_feature($vec, 'w:' . $syn, 1.5);
        $paddedSyn = '#' . $syn . '#';
        $sLen = strlen($paddedSyn);
        for ($j = 0; $j <= $sLen - 3; $j++) {
            pdoom_add_hashed_feature($vec, 'c:' . substr($paddedSyn, $j, 3), 0.25);
        }
    }

    return pdoom_l2_normalize($vec);
}

function pdoom_cosine_similarity(array $a, array $b): float
{
    $n = count($a);
    if ($n === 0 || $n !== count($b)) {
        return 0.0;
    }
    $dot = 0.0;
    $normA = 0.0;
    $normB = 0.0;
    for ($i = 0; $i < $n; $i++) {
        $va = (float) $a[$i];
        $vb = (float) $b[$i];
        $dot += $va * $vb;
        $normA += $va * $va;
        $normB += $vb * $vb;
    }
    if ($normA <= 0.0 || $normB <= 0.0) {
        return 0.0;
    }
    $sim = $dot / (sqrt($normA) * sqrt($normB));
    return max(-1.0, min(1.0, $sim));
}

function pdoom_build_event_doc_text(array $ev, array $articles = []): string
{
    $parts = [
        $ev['title_nl'] ?? '',
        $ev['summary_nl'] ?? '',
        $ev['rationale_nl'] ?? '',
        $ev['theme_name'] ?? '',
        $ev['theme_slug'] ?? '',
    ];
    foreach ($articles as $a) {
        if (!empty($a['title'])) {
            $parts[] = $a['title'];
        }
        if (!empty($a['summary'])) {
            $parts[] = $a['summary'];
        }
        if (!empty($a['publisher'])) {
            $parts[] = $a['publisher'];
        }
    }
    return implode(' ', array_filter($parts, static fn($v) => trim((string) $v) !== ''));
}

function pdoom_sanitize_fts_query(string $rawQuery): string
{
    $norm = pdoom_normalize_text($rawQuery);
    if ($norm === '') {
        return '';
    }
    $stop = ['and' => true, 'or' => true, 'not' => true, 'near' => true];
    $tokens = array_values(array_filter(preg_split('/\s+/', $norm) ?: [], static function ($tok) use ($stop) {
        return strlen($tok) >= 2 && !isset($stop[$tok]);
    }));
    $tokens = array_slice($tokens, 0, 12);
    if (!$tokens) {
        return '';
    }
    return implode(' OR ', array_map(static fn($t) => '"' . $t . '"*', $tokens));
}

function pdoom_format_event_item(array $row, int $relevancePct, string $matchType): array
{
    return [
        'id' => (int) $row['id'],
        'slug' => $row['slug'],
        'primary_theme_id' => (int) $row['primary_theme_id'],
        'theme_slug' => $row['theme_slug'],
        'theme_name' => $row['theme_name'],
        'accent_hex' => $row['accent_hex'],
        'title_nl' => $row['title_nl'],
        'summary_nl' => $row['summary_nl'],
        'occurred_at' => $row['occurred_at'],
        'fetched_at' => $row['fetched_at'] ?? null,
        'is_live' => (int) ($row['is_live'] ?? 0) === 1,
        'max_source_weight' => (float) $row['max_source_weight'],
        'source_tier' => $row['source_tier'],
        'gov_score' => (int) $row['gov_score'],
        'zoo_score' => (int) $row['zoo_score'],
        'mier_score' => (int) $row['mier_score'],
        'doom_score' => (int) $row['doom_score'],
        'confidence' => (float) $row['confidence'],
        'rationale_nl' => $row['rationale_nl'],
        'status' => $row['status'],
        'override_note' => $row['override_note'] ?? null,
        'relevance_pct' => $relevancePct,
        'match_type' => $matchType,
        'articles_count' => (int) ($row['articles_count'] ?? 0),
    ];
}

function pdoom_backfill_missing_embeddings(PDO $db): void
{
    $missing = $db->query("
        SELECT e.id, e.title_nl, e.summary_nl, e.rationale_nl, t.name AS theme_name, t.slug AS theme_slug
        FROM events e
        JOIN themes t ON t.id = e.primary_theme_id
        WHERE e.embedding_json IS NULL OR e.embedding_json = ''
    ")->fetchAll();

    if (!$missing) {
        return;
    }

    $artSt = $db->prepare('SELECT title, publisher, summary FROM articles WHERE event_id = ?');
    $updSt = $db->prepare('UPDATE events SET embedding_json = ? WHERE id = ?');

    foreach ($missing as $row) {
        $artSt->execute([(int) $row['id']]);
        $arts = $artSt->fetchAll();
        $vec = pdoom_compute_local_embedding(pdoom_build_event_doc_text($row, $arts));
        $updSt->execute([json_encode($vec), (int) $row['id']]);
    }
}

function pdoom_reindex_event(PDO $db, int $eventId): bool
{
    $st = $db->prepare('
        SELECT e.id, e.title_nl, e.summary_nl, e.rationale_nl, t.name AS theme_name, t.slug AS theme_slug
        FROM events e
        JOIN themes t ON t.id = e.primary_theme_id
        WHERE e.id = ?
    ');
    $st->execute([$eventId]);
    $row = $st->fetch();
    if (!$row) {
        pdoom_sync_event_fts($db, $eventId);
        return false;
    }
    $artSt = $db->prepare('SELECT title, publisher, summary FROM articles WHERE event_id = ?');
    $artSt->execute([$eventId]);
    $arts = $artSt->fetchAll();
    $vec = pdoom_compute_local_embedding(pdoom_build_event_doc_text($row, $arts));
    $db->prepare('UPDATE events SET embedding_json = ? WHERE id = ?')->execute([json_encode($vec), $eventId]);
    pdoom_sync_event_fts($db, $eventId);
    return true;
}

function pdoom_hybrid_search(PDO $db, array $filters = []): array
{
    pdoom_backfill_missing_embeddings($db);

    $q = trim((string) ($filters['q'] ?? ''));
    $theme = trim((string) ($filters['theme'] ?? ''));
    $driver = strtolower(trim((string) ($filters['driver'] ?? '')));
    $period = strtolower(trim((string) ($filters['period'] ?? 'all')));
    $tier = strtolower(trim((string) ($filters['tier'] ?? '')));
    $limitRaw = (int) ($filters['limit'] ?? 60);
    $limit = $limitRaw > 0 ? min(200, $limitRaw) : 60;

    $consts = pdoom_constants();
    $conditions = ["e.status != 'archived'"];
    $params = [];

    if ($theme !== '' && $theme !== 'all') {
        $conditions[] = 't.slug = ?';
        $params[] = $theme;
    }
    if (in_array($driver, ['gov', 'zoo', 'mier', 'doom'], true)) {
        $conditions[] = "(ABS(e.{$driver}_score) > 0 OR t.primary_drivers LIKE ?)";
        $params[] = '%"' . $driver . '"%';
    }
    if ($period === '7d') {
        $conditions[] = "datetime(e.occurred_at) >= datetime('now', '-7 days')";
    } elseif ($period === '30d') {
        $conditions[] = "datetime(e.occurred_at) >= datetime('now', '-30 days')";
    } elseif ($period === '90d') {
        $conditions[] = "datetime(e.occurred_at) >= datetime('now', '-90 days')";
    }
    if ($tier !== '' && $tier !== 'all' && isset($consts['sourceWeights'][$tier])) {
        $conditions[] = 'e.source_tier = ?';
        $params[] = $tier;
    }

    $whereClause = $conditions ? 'WHERE ' . implode(' AND ', $conditions) : '';
    $st = $db->prepare("
        SELECT e.*, t.slug AS theme_slug, t.name AS theme_name, t.accent_hex, t.primary_drivers,
               (SELECT COUNT(*) FROM articles a WHERE a.event_id = e.id) AS articles_count
        FROM events e
        JOIN themes t ON t.id = e.primary_theme_id
        {$whereClause}
        ORDER BY e.occurred_at DESC
    ");
    $st->execute($params);
    $candidates = $st->fetchAll();

    if ($q === '') {
        $sliced = array_slice($candidates, 0, $limit);
        return [
            'mode' => 'hybrid-sqlite',
            'total' => count($candidates),
            'items' => array_map(static fn($r) => pdoom_format_event_item($r, 100, 'filter'), $sliced),
        ];
    }

    if (!$candidates) {
        return ['mode' => 'hybrid-sqlite', 'total' => 0, 'items' => []];
    }

    $ftsRankMap = [];
    $ftsQuery = pdoom_sanitize_fts_query($q);
    if ($ftsQuery !== '') {
        try {
            $ftsSt = $db->prepare('
                SELECT event_id, bm25(events_fts) AS bm25_score
                FROM events_fts
                WHERE events_fts MATCH ?
                ORDER BY bm25_score ASC
            ');
            $ftsSt->execute([$ftsQuery]);
            $idx = 1;
            foreach ($ftsSt->fetchAll() as $r) {
                $ftsRankMap[(int) $r['event_id']] = $idx++;
            }
        } catch (Throwable) {
            // Fall back safely to vector similarity
        }
    }

    $qVec = pdoom_compute_local_embedding($q);
    $vecScored = [];
    foreach ($candidates as $row) {
        $evVec = pdoom_parse_json($row['embedding_json'] ?? null, null);
        $sim = 0.0;
        if (is_array($evVec) && count($evVec) === count($qVec)) {
            $sim = pdoom_cosine_similarity($qVec, $evVec);
        } else {
            $docVec = pdoom_compute_local_embedding(pdoom_build_event_doc_text($row));
            $sim = pdoom_cosine_similarity($qVec, $docVec);
        }
        if ($sim >= 0.12) {
            $vecScored[] = ['id' => (int) $row['id'], 'sim' => $sim];
        }
    }

    usort($vecScored, static fn($a, $b) => $b['sim'] <=> $a['sim']);
    $vecRankMap = [];
    $vecSimMap = [];
    foreach ($vecScored as $i => $entry) {
        $vecRankMap[$entry['id']] = $i + 1;
        $vecSimMap[$entry['id']] = $entry['sim'];
    }

    $rrfK = 60.0;
    $wFts = 0.55;
    $wVec = 0.45;
    $maxRrf = $wFts / ($rrfK + 1.0) + $wVec / ($rrfK + 1.0);
    $fused = [];

    foreach ($candidates as $row) {
        $eid = (int) $row['id'];
        $rFts = $ftsRankMap[$eid] ?? null;
        $rVec = $vecRankMap[$eid] ?? null;
        if ($rFts === null && $rVec === null) {
            continue;
        }

        $rrfScore = ($rFts !== null ? $wFts / ($rrfK + $rFts) : 0.0)
            + ($rVec !== null ? $wVec / ($rrfK + $rVec) : 0.0);

        $matchType = 'trefwoord';
        if ($rFts !== null && $rVec !== null) {
            $matchType = 'hybride';
        } elseif ($rVec !== null) {
            $matchType = 'semantisch';
        }

        $sim = $vecSimMap[$eid] ?? 0.0;
        $rawPct = (int) round((($rrfScore / $maxRrf) * 0.8 + $sim * 0.2) * 100.0);
        $relPct = max(1, min(100, $rawPct));

        $fused[] = [
            'row' => $row,
            'rrfScore' => $rrfScore,
            'sim' => $sim,
            'relevancePct' => $relPct,
            'matchType' => $matchType,
        ];
    }

    usort($fused, static function ($a, $b) {
        if (abs($b['rrfScore'] - $a['rrfScore']) > 1e-9) {
            return $b['rrfScore'] <=> $a['rrfScore'];
        }
        if (abs($b['sim'] - $a['sim']) > 1e-9) {
            return $b['sim'] <=> $a['sim'];
        }
        return strcmp((string) $b['row']['occurred_at'], (string) $a['row']['occurred_at']);
    });

    $sliced = array_slice($fused, 0, $limit);
    return [
        'mode' => 'hybrid-sqlite',
        'total' => count($fused),
        'items' => array_map(
            static fn($e) => pdoom_format_event_item($e['row'], $e['relevancePct'], $e['matchType']),
            $sliced
        ),
    ];
}
