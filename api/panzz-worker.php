<?php
declare(strict_types=1);

/**
 * DUKUN CHEAT - PANZZ Cron Worker
 * CLI only. Keep config outside public_html and never log API keys or delivered keys.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

date_default_timezone_set('Asia/Jakarta');
const MAX_ORDERS_PER_RUN = 10;
const HELD_ORDER_CODES = ['RKW-9390415'];

function logLine(string $message): void {
    error_log('[DUKUN-PANZZ-CRON] ' . date('Y-m-d H:i:s') . ' ' . $message);
}
function requestJson(string $url, array $headers, ?array $body = null, string $method = 'GET', int $timeout = 35): array {
    if (!function_exists('curl_init')) throw new RuntimeException('Ekstensi cURL PHP belum aktif.');
    $ch = curl_init($url);
    $opts = [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_CUSTOMREQUEST => $method
    ];
    if ($body !== null) $opts[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    curl_setopt_array($ch, $opts);
    $raw = curl_exec($ch);
    $error = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($raw === false) throw new RuntimeException('Koneksi gagal: ' . $error);
    if ($status === 204 && trim((string)$raw) === '') return ['status' => $status, 'data' => [], 'raw' => ''];
    $decoded = json_decode((string)$raw, true);
    if (!is_array($decoded)) {
        if ($status >= 200 && $status < 300 && trim((string)$raw) === '') $decoded = [];
        else throw new RuntimeException('Respons bukan JSON (HTTP ' . $status . ').');
    }
    return ['status' => $status, 'data' => $decoded, 'raw' => (string)$raw];
}
function supa(array $cfg, string $path, string $method = 'GET', ?array $body = null, string $prefer = ''): array {
    $headers = [
        'apikey: ' . $cfg['supabase_secret_key'],
        'Content-Type: application/json',
        'Accept: application/json'
    ];
    if ($prefer !== '') $headers[] = 'Prefer: ' . $prefer;
    return requestJson(rtrim($cfg['supabase_url'], '/') . '/rest/v1/' . ltrim($path, '/'), $headers, $body, $method);
}
function supaRows(array $response, string $what): array {
    if ($response['status'] < 200 || $response['status'] >= 300) {
        $message = $response['data']['message'] ?? $response['data']['details'] ?? ('HTTP ' . $response['status']);
        throw new RuntimeException($what . ': ' . $message);
    }
    return is_array($response['data']) ? $response['data'] : [];
}
function panzz(array $cfg, string $path, string $method = 'GET', ?array $body = null): array {
    $headers = [
        'Authorization: Bearer ' . $cfg['api_key'],
        'Accept: application/json',
        'Content-Type: application/json'
    ];
    return requestJson(rtrim($cfg['api_base'], '/') . '/' . ltrim($path, '/'), $headers, $body, $method);
}
function extractKeys(array $data): array {
    $raw = $data['keys'] ?? [];
    if (!is_array($raw)) return [];
    $keys = [];
    foreach ($raw as $item) {
        $key = is_string($item) ? trim($item) : (is_array($item) ? trim((string)($item['key'] ?? $item['license_key'] ?? $item['code'] ?? $item['value'] ?? $item['serial'] ?? '')) : '');
        if ($key !== '') $keys[] = $key;
    }
    return array_values(array_unique($keys));
}
function supplierData(array $envelope): array {
    return is_array($envelope['data'] ?? null) ? $envelope['data'] : $envelope;
}
function isNotFound(array $response): bool {
    return $response['status'] === 404 || (($response['data']['code'] ?? '') === 'order_not_found');
}
function saveSupplier(array $cfg, string $storeOrderId, string $orderCode, array $fields): void {
    $payload = array_merge([
        'store_order_id' => $storeOrderId,
        'supplier_code' => 'PANZZ',
        'supplier_ref' => $orderCode,
        'supplier_response' => new stdClass(),
        'attempt_count' => 0,
        'updated_at' => date('c')
    ], $fields);
    $payload['updated_at'] = date('c');
    $result = supa($cfg, 'store_supplier_orders?on_conflict=store_order_id', 'POST', $payload, 'resolution=merge-duplicates,return=minimal');
    if ($result['status'] < 200 || $result['status'] >= 300) {
        $message = $result['data']['message'] ?? $result['data']['details'] ?? ('HTTP ' . $result['status']);
        throw new RuntimeException('Gagal menyimpan status supplier: ' . $message);
    }
}
function markError(array $cfg, array $order, string $message, string $status = 'processing'): void {
    try {
        $existing = supaRows(supa($cfg, 'store_supplier_orders?store_order_id=eq.' . rawurlencode($order['id']) . '&select=attempt_count&limit=1'), 'Baca catatan supplier');
        $attempt = (int)($existing[0]['attempt_count'] ?? 0);
        saveSupplier($cfg, $order['id'], $order['order_code'], [
            'supplier_status' => $status,
            'last_error' => substr($message, 0, 1000),
            'attempt_count' => $attempt
        ]);
    } catch (Throwable $ignored) {
        logLine($order['order_code'] . ' gagal menyimpan catatan error.');
    }
}
function processOrder(array $cfg, array $order): string {
    $code = strtoupper(trim((string)$order['order_code']));
    if (in_array($code, HELD_ORDER_CODES, true)) return 'ditahan: pengecualian manual';

    $products = supaRows(supa($cfg,
        'store_products?product=eq.' . rawurlencode((string)$order['product']) .
        '&variant=eq.' . rawurlencode((string)$order['variant']) .
        '&select=id,product,variant&limit=3'
    ), 'Baca produk toko');
    if (count($products) === 0) return 'bukan produk PANZZ';
    if (count($products) !== 1) return 'ditahan: produk toko tidak ditemukan atau ganda';

    $mappings = supaRows(supa($cfg,
        'store_product_supplier_data?store_product_id=eq.' . rawurlencode((string)$products[0]['id']) .
        '&supplier_code=eq.PANZZ&select=supplier_product_id,supplier_variant_id,supplier_stock,supplier_status&limit=3'
    ), 'Baca pemetaan PANZZ');
    if (count($mappings) === 0) return 'bukan produk PANZZ';
    if (count($mappings) !== 1) return 'ditahan: pemetaan PANZZ ganda';
    $map = $mappings[0];
    $variantId = trim((string)($map['supplier_variant_id'] ?? ''));
    $stock = trim((string)($map['supplier_stock'] ?? ''));
    $supplierStatus = strtolower(trim((string)($map['supplier_status'] ?? '')));
    if ($variantId === '' || !ctype_digit($variantId)) return 'ditahan: ID varian tidak valid';
    if ($stock === '' || !ctype_digit($stock) || (int)$stock <= 0) return 'ditahan: stok kosong atau belum diketahui';
    if (!in_array($supplierStatus, ['active', 'available', 'online'], true)) return 'ditahan: varian tidak aktif';

    $savedRows = supaRows(supa($cfg,
        'store_supplier_orders?store_order_id=eq.' . rawurlencode((string)$order['id']) .
        '&select=supplier_order_id,supplier_status,attempt_count&limit=1'
    ), 'Baca status pesanan supplier');
    $saved = $savedRows[0] ?? [];
    $savedStatus = strtolower(trim((string)($saved['supplier_status'] ?? '')));
    $supplierId = trim((string)($saved['supplier_order_id'] ?? ''));
    if (in_array($savedStatus, ['completed', 'failed', 'partial', 'needs_review', 'cancelled', 'out_of_stock', 'maintenance'], true)) return 'dilewati: status supplier ' . $savedStatus;

    $qty = max(1, (int)($order['quantity'] ?? 1));
    $attempt = (int)($saved['attempt_count'] ?? 0);
    $response = null;

    // If the supplier ID is not saved, look up by the same idempotency reference first.
    // A previous POST may have succeeded even if the network timed out before saving its response.
    if ($supplierId !== '') {
        $response = panzz($cfg, 'orders/' . rawurlencode($supplierId));
        if ($response['status'] < 200 || $response['status'] >= 300) {
            throw new RuntimeException('Gagal memeriksa pesanan PANZZ (HTTP ' . $response['status'] . ').');
        }
    } else {
        $lookup = panzz($cfg, 'orders/' . rawurlencode($code));
        if (!isNotFound($lookup)) {
            if ($lookup['status'] < 200 || $lookup['status'] >= 300 || (($lookup['data']['success'] ?? true) === false)) {
                throw new RuntimeException('Pencarian referensi PANZZ gagal; tidak mengirim ulang untuk menghindari duplikasi.');
            }
            $response = $lookup;
        } else {
            saveSupplier($cfg, $order['id'], $code, [
                'supplier_status' => 'submitting',
                'supplier_response' => new stdClass(),
                'attempt_count' => $attempt + 1,
                'last_error' => null
            ]);
            $response = panzz($cfg, 'orders', 'POST', [
                'variant_id' => (int)$variantId,
                'qty' => $qty,
                'ref' => $code
            ]);
            if ($response['status'] < 200 || $response['status'] >= 300 || (($response['data']['success'] ?? true) === false)) {
                $detail = (string)($response['data']['message'] ?? $response['data']['code'] ?? ('HTTP ' . $response['status']));
                throw new RuntimeException('PANZZ menolak pengiriman; perlu pemeriksaan Admin. ' . $detail);
            }
        }
    }

    $envelope = $response['data'];
    if (($envelope['success'] ?? true) === false) {
        $detail = (string)($envelope['message'] ?? $envelope['code'] ?? 'Respons PANZZ gagal');
        throw new RuntimeException('PANZZ: ' . $detail);
    }
    $data = supplierData($envelope);
    $status = strtolower(trim((string)($data['status'] ?? 'processing')));
    $ids = $data['order_ids'] ?? [];
    $newId = trim((string)($data['order_id'] ?? $data['id'] ?? ''));
    if ($newId === '' && is_array($ids) && isset($ids[0])) {
        $first = $ids[0];
        $newId = is_array($first) ? trim((string)($first['order_id'] ?? $first['id'] ?? '')) : trim((string)$first);
    }
    if ($newId === '') $newId = $supplierId;
    $keys = extractKeys($data);

    if ($status === 'completed' && count($keys) >= $qty) {
        $delivery = implode("\n", array_slice($keys, 0, $qty));
        saveSupplier($cfg, $order['id'], $code, [
            'supplier_order_id' => $newId !== '' ? $newId : null,
            'supplier_status' => 'completed',
            'supplier_response' => $data,
            'delivered_key' => $delivery,
            'last_error' => null,
            'attempt_count' => $attempt + 1
        ]);
        $patch = supa($cfg,
            'store_orders?id=eq.' . rawurlencode((string)$order['id']) .
            '&status=eq.processing&delivery_code=is.null',
            'PATCH',
            [
                'delivery_code' => $delivery,
                'status' => 'completed',
                'admin_note' => 'Key dikirim otomatis dari PANZZ melalui Cron Jobs.',
                'updated_at' => date('c'),
                'activity_at' => date('c')
            ],
            'return=representation'
        );
        if ($patch['status'] < 200 || $patch['status'] >= 300) {
            throw new RuntimeException('Key sudah diterima supplier, tetapi update pesanan toko gagal. Jangan kirim ulang; periksa Admin.');
        }
        return 'selesai: ' . count(array_slice($keys, 0, $qty)) . ' key';
    }

    $savedStatus = $status === 'completed' ? 'partial' :
        (in_array($status, ['processing', 'pending', 'queued', ''], true) ? 'processing' : $status);
    $lastError = $savedStatus === 'partial' ? 'PANZZ mengembalikan key kurang dari jumlah pesanan; perlu pemeriksaan Admin.' : null;
    saveSupplier($cfg, $order['id'], $code, [
        'supplier_order_id' => $newId !== '' ? $newId : null,
        'supplier_status' => $savedStatus,
        'supplier_response' => $data,
        'last_error' => $lastError,
        'attempt_count' => $attempt + 1
    ]);
    if ($savedStatus === 'partial') return 'ditahan: key hanya sebagian';
    if (in_array($savedStatus, ['failed', 'out_of_stock', 'maintenance', 'cancelled'], true)) return 'gagal di supplier: ' . $savedStatus;
    return 'masih diproses supplier';
}


/**
 * Refresh supplier availability by immutable PANZZ product/variant IDs.
 * Never changes supplier/reseller/public prices or store_products.is_active.
 * Missing variants and failed API responses are ignored safely.
 */
function syncPanzzAvailability(array $cfg): array {
    $response = panzz($cfg, 'products');
    if ($response['status'] < 200 || $response['status'] >= 300 || (($response['data']['success'] ?? true) === false)) {
        throw new RuntimeException('Gagal mengambil katalog status PANZZ (HTTP ' . $response['status'] . ').');
    }
    $envelope = $response['data'];
    $items = is_array($envelope['data'] ?? null) ? $envelope['data'] :
        (is_array($envelope['products'] ?? null) ? $envelope['products'] :
        (is_array($envelope['data']['products'] ?? null) ? $envelope['data']['products'] : []));
    if (!$items) throw new RuntimeException('Respons katalog PANZZ kosong/tidak dikenali; status toko tidak diubah.');

    $supplierRows = supaRows(supa($cfg,
        'store_product_supplier_data?supplier_code=eq.PANZZ&select=store_product_id,supplier_product_id,supplier_variant_id,supplier_stock,supplier_status&limit=1000'
    ), 'Ambil pemetaan status PANZZ');
    $storeRows = supaRows(supa($cfg,
        'store_products?select=id,in_stock&limit=1000'
    ), 'Ambil status produk toko');

    $storeById = [];
    foreach ($storeRows as $storeRow) $storeById[(string)$storeRow['id']] = $storeRow;
    $supplierById = [];
    foreach ($supplierRows as $supplierRow) {
        $key = (string)$supplierRow['supplier_product_id'] . '::' . (string)$supplierRow['supplier_variant_id'];
        $supplierById[$key] = $supplierRow;
    }

    $seen = [];
    foreach ($items as $product) {
        if (!is_array($product)) continue;
        $productId = trim((string)($product['id'] ?? $product['product_id'] ?? $product['productId'] ?? ''));
        if ($productId === '') continue;
        $variants = (isset($product['variants']) && is_array($product['variants']) && count($product['variants']))
            ? $product['variants']
            : [[
                'id' => $product['variant_id'] ?? $product['variantId'] ?? $productId,
                'stock' => $product['stock'] ?? null,
                'status' => $product['status'] ?? null,
                'maintenance' => $product['maintenance'] ?? false
            ]];

        foreach ($variants as $variant) {
            if (!is_array($variant)) continue;
            $variantId = trim((string)($variant['id'] ?? $variant['variant_id'] ?? $variant['variantId'] ?? ''));
            if ($variantId === '') continue;
            $key = $productId . '::' . $variantId;
            $mapping = $supplierById[$key] ?? null;
            if (!$mapping) continue;
            $seen[$key] = true;

            $maintenance = ($variant['maintenance'] ?? false) === true
                || ($product['maintenance'] ?? false) === true
                || strtolower(trim((string)($variant['maintenance'] ?? $product['maintenance'] ?? ''))) === 'true';
            $status = strtolower(trim((string)($variant['status'] ?? $product['status'] ?? 'available')));
            if ($maintenance) $status = 'maintenance';

            $rawStock = $variant['stock'] ?? $product['stock'] ?? null;
            $stock = ($rawStock === null || $rawStock === '') ? null : trim((string)$rawStock);
            if ($stock !== null && !preg_match('/^\d+$/', $stock)) $stock = null;

            $patchSupplier = [];
            if ((string)($mapping['supplier_status'] ?? '') !== $status) $patchSupplier['supplier_status'] = $status;
            if (($mapping['supplier_stock'] === null ? null : (string)$mapping['supplier_stock']) !== $stock) $patchSupplier['supplier_stock'] = $stock;
            if ($patchSupplier) {
                $patchSupplier['synced_at'] = date('c');
                $patchSupplier['updated_at'] = date('c');
                $update = supa($cfg,
                    'store_product_supplier_data?store_product_id=eq.' . rawurlencode((string)$mapping['store_product_id']) . '&supplier_code=eq.PANZZ',
                    'PATCH', $patchSupplier, 'return=minimal'
                );
                if ($update['status'] < 200 || $update['status'] >= 300) {
                    throw new RuntimeException('Gagal memperbarui status pemetaan PANZZ.');
                }
            }

            $desiredInStock = null;
            if ($status === 'maintenance') $desiredInStock = false;
            elseif ($stock !== null && in_array($status, ['active', 'available', 'online'], true)) $desiredInStock = ((int)$stock > 0);
            $storeId = (string)$mapping['store_product_id'];
            if ($desiredInStock !== null && isset($storeById[$storeId])
                && (bool)$storeById[$storeId]['in_stock'] !== $desiredInStock) {
                $update = supa($cfg,
                    'store_products?id=eq.' . rawurlencode($storeId),
                    'PATCH', ['in_stock' => $desiredInStock, 'updated_at' => date('c')], 'return=minimal'
                );
                if ($update['status'] < 200 || $update['status'] >= 300) {
                    throw new RuntimeException('Gagal memperbarui ketersediaan produk toko.');
                }
                $storeById[$storeId]['in_stock'] = $desiredInStock;
            }
        }
    }
    return ['mapped' => count($seen), 'catalog_variants' => count($seen)];
}

try {
    $configPath = '/home/rymmbvlc/panzz-config.php';
    if (!is_file($configPath) || !is_readable($configPath)) throw new RuntimeException('Config PANZZ tidak ditemukan.');
    $cfg = require $configPath;
    foreach (['api_base', 'api_key', 'supabase_url', 'supabase_secret_key'] as $key) {
        if (!is_array($cfg) || empty($cfg[$key])) throw new RuntimeException('Konfigurasi ' . $key . ' belum tersedia.');
    }

    $lockPath = '/home/rymmbvlc/panzz-worker.lock';
    $lock = fopen($lockPath, 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
        logLine('Worker lain masih berjalan; eksekusi ini dilewati.');
        exit(0);
    }

    try {
        $availability = syncPanzzAvailability($cfg);
        logLine('Status PANZZ disinkronkan: ' . $availability['mapped'] . ' varian terpetakan diperiksa. Harga dan status aktif admin tidak diubah.');
    } catch (Throwable $availabilityError) {
        logLine('Sinkronisasi status PANZZ gagal; data toko dipertahankan: ' . $availabilityError->getMessage());
    }

    $orders = supaRows(supa($cfg,
        'store_orders?status=eq.processing&select=id,order_code,product,variant,quantity,status,delivery_code&order=created_at.asc&limit=100'
    ), 'Ambil daftar pesanan');

    // Read-only safety check. This branch never contacts PANZZ and never writes to Supabase.
    $dryRun = in_array('--dry-run', $argv ?? [], true);
    if ($dryRun) {
        $checked = 0;
        foreach ($orders as $order) {
            $code = strtoupper(trim((string)($order['order_code'] ?? '')));
            if (!preg_match('/^RKW-[0-9]{7}$/', $code) || !empty($order['delivery_code'])) continue;
            if (in_array($code, HELD_ORDER_CODES, true)) {
                logLine('[DRY-RUN] ' . $code . ' dilewati: masih ditahan untuk persetujuan manual.');
                continue;
            }
            $products = supaRows(supa($cfg,
                'store_products?product=eq.' . rawurlencode((string)$order['product']) .
                '&variant=eq.' . rawurlencode((string)$order['variant']) .
                '&select=id&limit=3'
            ), 'Tes baca produk toko');
            if (count($products) !== 1) {
                logLine('[DRY-RUN] ' . $code . ' perlu pemeriksaan: produk toko tidak ditemukan atau ganda.');
                $checked++;
                continue;
            }
            $mappings = supaRows(supa($cfg,
                'store_product_supplier_data?store_product_id=eq.' . rawurlencode((string)$products[0]['id']) .
                '&supplier_code=eq.PANZZ&select=supplier_variant_id,supplier_stock,supplier_status&limit=3'
            ), 'Tes baca pemetaan PANZZ');
            if (count($mappings) !== 1) {
                logLine('[DRY-RUN] ' . $code . ' perlu pemeriksaan: pemetaan PANZZ tidak ditemukan atau ganda.');
            } else {
                $map = $mappings[0];
                $variantId = trim((string)($map['supplier_variant_id'] ?? ''));
                $stock = trim((string)($map['supplier_stock'] ?? ''));
                $supplierStatus = strtolower(trim((string)($map['supplier_status'] ?? '')));
                $valid = $variantId !== '' && ctype_digit($variantId)
                    && $stock !== '' && ctype_digit($stock) && (int)$stock > 0
                    && in_array($supplierStatus, ['active', 'available', 'online'], true);
                logLine('[DRY-RUN] ' . $code . ($valid ? ' lolos pemeriksaan produk dan pemetaan.' : ' perlu pemeriksaan: ID varian, stok, atau status supplier tidak valid.'));
            }
            $checked++;
        }
        logLine('[DRY-RUN] Selesai. ' . $checked . ' pesanan diperiksa dari ' . count($orders) . ' kandidat. Tidak ada pesanan dikirim dan tidak ada data diubah.');
        flock($lock, LOCK_UN);
        fclose($lock);
        exit(0);
    }

    $processed = 0;
    foreach ($orders as $order) {
        if ($processed >= MAX_ORDERS_PER_RUN) break;
        $code = strtoupper(trim((string)($order['order_code'] ?? '')));
        if (!preg_match('/^RKW-[0-9]{7}$/', $code)) continue;
        if (in_array($code, HELD_ORDER_CODES, true)) {
            logLine($code . ' dilewati karena masih ditahan untuk persetujuan manual.');
            continue;
        }
        if (!empty($order['delivery_code'])) continue;
        try {
            $result = processOrder($cfg, $order);
            logLine($code . ' ' . $result);
            if ($result !== 'bukan produk PANZZ') $processed++;
        } catch (Throwable $e) {
            $errorStatus = strpos($e->getMessage(), 'perlu pemeriksaan Admin') !== false ? 'needs_review' : 'processing';
            markError($cfg, $order, $e->getMessage(), $errorStatus);
            logLine($code . ' error: ' . $e->getMessage());
            $processed++;
        }
    }
    logLine('Selesai. ' . $processed . ' pesanan diperiksa dari ' . count($orders) . ' kandidat.');
    flock($lock, LOCK_UN);
    fclose($lock);
} catch (Throwable $e) {
    logLine('FATAL: ' . $e->getMessage());
    exit(1);
}
