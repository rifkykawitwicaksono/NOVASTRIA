<?php
declare(strict_types=1);

/**
 * DUKUN CHEAT -> PANZZ STORE server-side proxy.
 * API key is loaded from /home/rymmbvlc/panzz-config.php and never returned.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function httpJson(string $url, array $headers, ?array $body = null): array {
    if (!function_exists('curl_init')) {
        throw new RuntimeException('Ekstensi cURL PHP belum aktif di hosting.');
    }
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
    ];
    if ($body !== null) {
        $opts[CURLOPT_POST] = true;
        $opts[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE);
    }
    curl_setopt_array($ch, $opts);
    $raw = curl_exec($ch);
    $error = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($raw === false) {
        throw new RuntimeException('Koneksi server gagal: ' . $error);
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        throw new RuntimeException('Respons layanan tidak valid (HTTP ' . $status . ').');
    }
    return ['status' => $status, 'data' => $decoded];
}

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        header('Allow: POST');
        respond(405, ['ok' => false, 'message' => 'Gunakan POST.']);
    }

    $configPath = '/home/rymmbvlc/panzz-config.php';
    if (!is_file($configPath) || !is_readable($configPath)) {
        throw new RuntimeException('File konfigurasi PANZZ tidak ditemukan di luar public_html.');
    }
    $config = require $configPath;
    if (!is_array($config) || empty($config['api_base']) || empty($config['api_key'])) {
        throw new RuntimeException('Konfigurasi PANZZ belum lengkap.');
    }

    $authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';\n    if ($authorization === '' && function_exists('getallheaders')) {\n        $allHeaders = getallheaders();\n        $authorization = $allHeaders['Authorization'] ?? $allHeaders['authorization'] ?? '';\n    }
    if (!preg_match('/^Bearer\s+(.+)$/i', $authorization, $matches)) {
        respond(401, ['ok' => false, 'message' => 'Sesi admin diperlukan.']);
    }
    $accessToken = trim($matches[1]);
    if ($accessToken === '') {
        respond(401, ['ok' => false, 'message' => 'Sesi admin tidak valid.']);
    }

    // Validate both the Supabase session and admin role. This RPC throws unless
    // the caller is an authenticated DUKUN CHEAT administrator.
    $guard = httpJson(
        'https://tuwthcllamszebhizayk.supabase.co/rest/v1/rpc/admin_list_store_orders',
        [
            'apikey: ' . 'sb_publishable_SOt1_Iz0mSjIuX6FrddpjQ_h_cpHjpM',
            'Authorization: Bearer ' . $accessToken,
            'Content-Type: application/json'
        ],
        []
    );
    if ($guard['status'] < 200 || $guard['status'] >= 300) {
        respond(403, ['ok' => false, 'message' => 'Akses ditolak. Silakan login sebagai admin DUKUN CHEAT.']);
    }

    $input = json_decode(file_get_contents('php://input') ?: '{}', true);
    if (!is_array($input)) {
        respond(400, ['ok' => false, 'message' => 'Format permintaan tidak valid.']);
    }
    $action = (string)($input['action'] ?? '');
    $base = rtrim((string)$config['api_base'], '/');
    $headers = [
        'Authorization: Bearer ' . (string)$config['api_key'],
        'Accept: application/json',
        'Content-Type: application/json'
    ];

    if ($action === 'health') {
        $result = httpJson($base . '/balance', $headers);
    } elseif ($action === 'balance') {
        $result = httpJson($base . '/balance', $headers);
    } elseif ($action === 'products') {
        $query = trim((string)($input['q'] ?? ''));
        $url = $base . '/products' . ($query !== '' ? '?q=' . rawurlencode($query) : '');
        $result = httpJson($url, $headers);
    } else {
        respond(400, ['ok' => false, 'message' => 'Aksi tidak dikenal.']);
    }

    if ($result['status'] < 200 || $result['status'] >= 300) {
        $upstreamMessage = (string)($result['data']['message'] ?? $result['data']['error'] ?? 'PANZZ menolak permintaan.');
        respond($result['status'] >= 400 && $result['status'] < 600 ? $result['status'] : 502, [
            'ok' => false,
            'message' => $upstreamMessage,
            'supplier_status' => $result['status']
        ]);
    }
    respond(200, ['ok' => true, 'action' => $action, 'data' => $result['data']]);
} catch (Throwable $e) {
    error_log('[DUKUN-PANZZ] ' . $e->getMessage());
    respond(500, ['ok' => false, 'message' => $e->getMessage()]);
}
