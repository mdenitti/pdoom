<?php
declare(strict_types=1);

/**
 * Load key=value pairs from a .env file into an array without overwriting real env vars.
 */
function pdoom_load_dotenv(string $envFile): array
{
    $out = [];
    if (!is_file($envFile) || !is_readable($envFile)) {
        return $out;
    }
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return $out;
    }
    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $pos = strpos($trimmed, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $pos));
        $val = trim(substr($trimmed, $pos + 1));
        if (strlen($val) >= 2 && (($val[0] === '"' && $val[-1] === '"') || ($val[0] === "'" && $val[-1] === "'"))) {
            $val = substr($val, 1, -1);
        }
        if ($key !== '') {
            $out[$key] = $val;
        }
    }
    return $out;
}

function pdoom_env(array $dotenv, string $key, string $default = ''): string
{
    $v = getenv($key);
    if ($v !== false && $v !== '') {
        return (string) $v;
    }
    if (isset($_ENV[$key]) && $_ENV[$key] !== '') {
        return (string) $_ENV[$key];
    }
    if (isset($dotenv[$key]) && $dotenv[$key] !== '') {
        return (string) $dotenv[$key];
    }
    return $default;
}

function pdoom_load_config(?string $appRoot = null): array
{
    $root = $appRoot ?? dirname(__DIR__);
    $dotenv = pdoom_load_dotenv($root . '/.env');
    $basePath = rtrim(pdoom_env($dotenv, 'BASE_PATH', ''), '/');

    return [
        'appRoot' => $root,
        'dbPath' => pdoom_env($dotenv, 'DB_PATH', $root . '/data/pdoom.sqlite'),
        'basePath' => $basePath,
        'siteUrl' => rtrim(pdoom_env($dotenv, 'SITE_URL', 'https://p-doom.be'), '/'),
        'indexnowKey' => pdoom_env($dotenv, 'INDEXNOW_KEY', 'b7e3c94a1f824d6ea059c3f184d27b60'),
        'adminPassword' => pdoom_env($dotenv, 'ADMIN_PASSWORD', 'syntrapxl-admin'),
        'sessionSecret' => pdoom_env($dotenv, 'SESSION_SECRET', 'pdoom-syntrapxl-dev-secret'),
        'openrouterApiKey' => pdoom_env($dotenv, 'OPENROUTER_API_KEY', ''),
        'openrouterModel' => pdoom_env($dotenv, 'OPENROUTER_MODEL', 'nvidia/nemotron-3.5-lightning:free'),
        'geminiApiKey' => pdoom_env($dotenv, 'GEMINI_API_KEY', ''),
        'openaiApiKey' => pdoom_env($dotenv, 'OPENAI_API_KEY', ''),
        'anthropicApiKey' => pdoom_env($dotenv, 'ANTHROPIC_API_KEY', ''),
    ];
}

function pdoom_constants(): array
{
    return [
        'baselineDrivers' => [
            'gov' => 0.2,
            'zoo' => 0.5,
            'mier' => 0.1,
            'doom' => 0.4,
        ],
        'seedEventIds' => [
            'evt_2026_12_06_vie_mccoy_p_zoo',
            'evt_2026_12_03_aisi_sandbagging',
            'evt_2026_11_22_eu_ai_office_audit',
            'evt_2026_11_14_gigawatt_datacentrum',
            'evt_2026_10_18_kernel_optimalisatie',
            'evt_2026_10_02_open_weight_release',
            'evt_2026_09_19_patch_exploit_agent',
            'evt_2026_06_11_resource_retentie',
            'evt_2026_04_08_bio_veiligheidsscreening',
        ],
        'seedEventScores' => [
            'evt_2026_12_06_vie_mccoy_p_zoo' => ['gov' => 0, 'zoo' => 2, 'mier' => 1, 'doom' => 0],
            'evt_2026_12_03_aisi_sandbagging' => ['gov' => 1, 'zoo' => 0, 'mier' => 1, 'doom' => 2],
            'evt_2026_11_22_eu_ai_office_audit' => ['gov' => 2, 'zoo' => -1, 'mier' => 0, 'doom' => -1],
            'evt_2026_11_14_gigawatt_datacentrum' => ['gov' => 0, 'zoo' => 1, 'mier' => 2, 'doom' => 1],
            'evt_2026_10_18_kernel_optimalisatie' => ['gov' => 0, 'zoo' => 0, 'mier' => 2, 'doom' => 1],
            'evt_2026_10_02_open_weight_release' => ['gov' => -1, 'zoo' => 0, 'mier' => 1, 'doom' => 1],
            'evt_2026_09_19_patch_exploit_agent' => ['gov' => 1, 'zoo' => 0, 'mier' => 0, 'doom' => 1],
            'evt_2026_06_11_resource_retentie' => ['gov' => 0, 'zoo' => 0, 'mier' => 1, 'doom' => 1],
            'evt_2026_04_08_bio_veiligheidsscreening' => ['gov' => 1, 'zoo' => 0, 'mier' => 0, 'doom' => -1],
        ],
        'seedMilestoneDeltas' => [
            'm-2023-01-chatgpt-scaling' => ['occurred_on' => '2023-01-15', 'd_gov' => 0.0, 'd_zoo' => 0.15, 'd_mier' => 0.10, 'd_doom' => 0.15],
            'm-2023-03-gpt4-fli-pauzebrief' => ['occurred_on' => '2023-03-22', 'd_gov' => 0.15, 'd_zoo' => 0.05, 'd_mier' => 0.05, 'd_doom' => 0.15],
            'm-2023-05-cais-statement' => ['occurred_on' => '2023-05-30', 'd_gov' => 0.10, 'd_zoo' => 0.0, 'd_mier' => 0.0, 'd_doom' => 0.10],
            'm-2023-10-us-eo-14110' => ['occurred_on' => '2023-10-30', 'd_gov' => 0.30, 'd_zoo' => -0.05, 'd_mier' => -0.05, 'd_doom' => -0.10],
            'm-2023-11-bletchley-uk-aisi' => ['occurred_on' => '2023-11-02', 'd_gov' => 0.35, 'd_zoo' => -0.05, 'd_mier' => -0.05, 'd_doom' => -0.10],
            'm-2024-03-frontier-safety-frameworks' => ['occurred_on' => '2024-03-14', 'd_gov' => 0.15, 'd_zoo' => 0.05, 'd_mier' => 0.05, 'd_doom' => 0.05],
            'm-2024-05-eu-ai-act-seoul' => ['occurred_on' => '2024-05-21', 'd_gov' => 0.40, 'd_zoo' => -0.10, 'd_mier' => -0.10, 'd_doom' => -0.15],
            'm-2024-09-o1-reasoning-paradigma' => ['occurred_on' => '2024-09-12', 'd_gov' => -0.05, 'd_zoo' => 0.15, 'd_mier' => 0.20, 'd_doom' => 0.20],
            'm-2024-12-apollo-scheming-evals' => ['occurred_on' => '2024-12-05', 'd_gov' => 0.05, 'd_zoo' => 0.05, 'd_mier' => 0.15, 'd_doom' => 0.25],
            'm-2025-01-open-weight-reasoning-race' => ['occurred_on' => '2025-01-20', 'd_gov' => -0.15, 'd_zoo' => 0.10, 'd_mier' => 0.20, 'd_doom' => 0.20],
            'm-2025-02-paris-ai-summit' => ['occurred_on' => '2025-02-11', 'd_gov' => -0.20, 'd_zoo' => 0.15, 'd_mier' => 0.10, 'd_doom' => 0.10],
            'm-2025-04-ai-2027-publicatie' => ['occurred_on' => '2025-04-03', 'd_gov' => 0.0, 'd_zoo' => 0.20, 'd_mier' => 0.20, 'd_doom' => 0.25],
            'm-2025-08-eu-gpai-regels-van-kracht' => ['occurred_on' => '2025-08-02', 'd_gov' => 0.25, 'd_zoo' => -0.05, 'd_mier' => 0.0, 'd_doom' => -0.10],
            'm-2025-11-autonome-coding-agents' => ['occurred_on' => '2025-11-18', 'd_gov' => -0.05, 'd_zoo' => 0.15, 'd_mier' => 0.25, 'd_doom' => 0.15],
            'm-2026-01-baseline-v2' => ['occurred_on' => '2026-01-01', 'd_gov' => 0.0, 'd_zoo' => 0.0, 'd_mier' => 0.0, 'd_doom' => 0.0],
            'm-2026-04-biosecurity-screening' => ['occurred_on' => '2026-04-08', 'd_gov' => 0.15, 'd_zoo' => 0.0, 'd_mier' => 0.0, 'd_doom' => -0.15],
            'm-2026-11-eu-systeemrisico-audits' => ['occurred_on' => '2026-11-22', 'd_gov' => 0.30, 'd_zoo' => -0.10, 'd_mier' => 0.0, 'd_doom' => -0.10],
            'm-2026-12-vie-mccoy-pzoo' => ['occurred_on' => '2026-12-06', 'd_gov' => 0.0, 'd_zoo' => 0.30, 'd_mier' => 0.05, 'd_doom' => 0.10],
        ],
        'hillCoords' => [
            'rsi' => ['x' => 0, 'z' => 0],
            'misalignment' => ['x' => -10, 'z' => -32],
            'cbrn' => ['x' => 20, 'z' => -32],
            'lab_race' => ['x' => 34, 'z' => -8],
            'policies' => ['x' => 28, 'z' => 22],
            'instrumental' => ['x' => 4, 'z' => 34],
            'takeover' => ['x' => -24, 'z' => 26],
            'capabilities' => ['x' => -34, 'z' => 2],
            'cybersecurity' => ['x' => -36, 'z' => -24],
        ],
        'driverColorHex' => [
            'gov' => '#009B48',
            'zoo' => '#FBBA00',
            'mier' => '#8C95A6',
            'doom' => '#FF3521',
        ],
        'sourceWeights' => [
            'official_policy' => 1.0,
            'research' => 0.9,
            'quality_press' => 0.8,
            'newsletter_blog' => 0.5,
            'social_media' => 0.2,
        ],
        'sourceLabels' => [
            'official_policy' => 'Officieel beleid',
            'research' => 'Paper arXiv',
            'quality_press' => 'Kwaliteitspers',
            'newsletter_blog' => 'Nieuwsbrief / Blog',
            'social_media' => 'Sociale media',
        ],
        'calibrationSummary' => [
            'totalItems' => 180,
            'itemsPerTheme' => 20,
            'humanRaters' => 2,
            'cohensKappa' => 0.78,
            'promptVersion' => 'v1.0',
            'targetAgreementPct' => 86.7,
            'notes' => 'IJkset van 180 artikelen (20 per thema), dubbel menselijk gescoord voor validatie van LLM-promptversies.',
        ],
    ];
}
