<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function httpJson(string $url, array $headers, ?array $body = null, string $method = 'GET'): array {
    if (!function_exists('curl_init')) throw new RuntimeException('Ekstensi cURL PHP belum aktif.');
    $ch = curl_init($url);
    $opts = [CURLOPT_RETURNTRANSFER=>true,CURLOPT_HTTPHEADER=>$headers,CURLOPT_CONNECTTIMEOUT=>10,CURLOPT_TIMEOUT=>35,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_CUSTOMREQUEST=>$method];
    if ($body !== null) $opts[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    curl_setopt_array($ch,$opts);
    $raw=curl_exec($ch);$error=curl_error($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);curl_close($ch);
    if($raw===false)throw new RuntimeException('Koneksi server gagal: '.$error);
    // HTTP 204 memang tidak memiliki body. Perlakukan sebagai respons kosong yang sah;
    // khusus alur pesanan, status kosong akan tetap disimpan sebagai processing,
    // bukan dianggap selesai atau menerbitkan key tanpa bukti dari PANZZ.
    if($status===204 && trim((string)$raw)===''){
        return ['status'=>$status,'data'=>[]];
    }
    $decoded=json_decode($raw,true);
    if(!is_array($decoded))throw new RuntimeException('Respons layanan tidak valid (HTTP '.$status.').');
    return ['status'=>$status,'data'=>$decoded];
}
function rpc(string $name,array $args,string $token,string $anonKey): array {
    return httpJson('https://elnogtjicbnnvmtdkvyl.supabase.co/rest/v1/rpc/'.rawurlencode($name),[
        'apikey: '.$anonKey,'Authorization: Bearer '.$token,'Content-Type: application/json','Accept: application/json'
    ],$args,'POST');
}
function rpcData(array $r,string $fallback) {
    if($r['status']<200||$r['status']>=300)throw new RuntimeException((string)($r['data']['message']??$r['data']['details']??$fallback));
    return $r['data'];
}
function extractKeys(array $data): array {
    $raw=$data['keys']??[];if(!is_array($raw))return [];$out=[];
    foreach($raw as $item){
        $key=is_string($item)?trim($item):(is_array($item)?trim((string)($item['key']??$item['license_key']??$item['code']??$item['value']??$item['serial']??'')):'');
        if($key!=='')$out[]=$key;
    }
    return array_values(array_unique($out));
}
function panzzErrorLabel(string $code): string {
    $labels=[
        'unauthorized'=>'API key PANZZ tidak ada, salah, atau sudah dicabut',
        'not_reseller'=>'Akun PANZZ bukan reseller aktif',
        'key_disabled'=>'API key PANZZ dinonaktifkan admin',
        'api_disabled'=>'API PANZZ sedang dinonaktifkan admin',
        'invalid_variant'=>'ID varian PANZZ tidak valid',
        'invalid_qty'=>'Jumlah pesanan tidak valid',
        'invalid_ref'=>'Referensi pesanan tidak valid',
        'product_not_found'=>'Produk PANZZ tidak ditemukan',
        'variant_not_found'=>'Varian PANZZ tidak ditemukan',
        'order_not_found'=>'Pesanan PANZZ tidak ditemukan',
        'insufficient_balance'=>'Saldo PANZZ tidak mencukupi',
        'out_of_stock'=>'Stok produk PANZZ habis',
        'maintenance'=>'Produk PANZZ sedang maintenance',
        'rate_limited'=>'Permintaan ke PANZZ terlalu cepat (rate limit)',
        'busy'=>'Pesanan PANZZ sebelumnya masih diproses'
    ];
    return $labels[$code]??'PANZZ menolak permintaan';
}
try {
    $method=strtoupper((string)($_SERVER['REQUEST_METHOD']??'GET'));
    if(!in_array($method,['GET','POST'],true)){header('Allow: GET, POST');respond(405,['ok'=>false,'message'=>'Metode tidak didukung.']);}
    $configPath='/home/rymmbvlc/panzz-config.php';
    if(!is_file($configPath)||!is_readable($configPath))throw new RuntimeException('File konfigurasi PANZZ tidak ditemukan di luar public_html.');
    $config=require $configPath;
    if(!is_array($config)||empty($config['api_base'])||empty($config['api_key']))throw new RuntimeException('Konfigurasi PANZZ belum lengkap.');
    $anonKey=trim((string)($_SERVER['HTTP_X_SUPABASE_KEY']??$config['supabase_anon_key']??''));
    if($anonKey==='')throw new RuntimeException('Kunci publishable Supabase tidak diterima dari panel admin. Muat ulang halaman admin.');
    $auth=$_SERVER['HTTP_AUTHORIZATION']??$_SERVER['REDIRECT_HTTP_AUTHORIZATION']??'';
    if($auth===''&&function_exists('getallheaders')){$h=getallheaders();$auth=$h['Authorization']??$h['authorization']??'';}
    if(!preg_match('/^Bearer\s+(.+)$/i',$auth,$m))respond(401,['ok'=>false,'message'=>'Sesi admin diperlukan.']);
    $token=trim($m[1]);if($token==='')respond(401,['ok'=>false,'message'=>'Sesi admin tidak valid.']);
    $guard=httpJson('https://elnogtjicbnnvmtdkvyl.supabase.co/rest/v1/rpc/admin_list_store_orders',[
        'apikey: '.$anonKey,'Authorization: Bearer '.$token,'Content-Type: application/json'
    ],[],'POST');
    if($guard['status']<200||$guard['status']>=300)respond(403,['ok'=>false,'message'=>'Akses ditolak. Login sebagai admin DUKUN CHEAT.']);
    $input=$method==='POST'?(json_decode((string)file_get_contents('php://input'),true)?:[]):$_GET;
    $action=(string)($input['action']??'');$base=rtrim((string)$config['api_base'],'/');
    $headers=['Authorization: Bearer '.(string)$config['api_key'],'Accept: application/json','Content-Type: application/json'];

    if($action==='health'||$action==='balance'){
        if($method!=='GET')respond(405,['ok'=>false,'message'=>'Gunakan GET.']);
        $result=httpJson($base.'/balance',$headers);
    }elseif($action==='products'){
        if($method!=='GET')respond(405,['ok'=>false,'message'=>'Gunakan GET.']);
        $q=trim((string)($input['q']??''));$url=$base.'/products'.($q!==''?'?q='.rawurlencode($q):'');
        $result=httpJson($url,$headers);
    }elseif($action==='fulfill'||$action==='check'){
        respond(409,['ok'=>false,'message'=>'Pemrosesan pesanan PANZZ kini dijalankan oleh Cron Worker server. Gunakan panel Admin hanya untuk memantau status.']);
        $code=strtoupper(trim((string)($input['order_code']??'')));
        if(!preg_match('/^RKW-[0-9]{7}$/',$code))respond(400,['ok'=>false,'message'=>'Kode pesanan tidak valid.']);
        $ctx=rpcData(rpc('admin_get_panzz_fulfillment_context',['p_order_code'=>$code],$token,$anonKey),'Gagal membaca pesanan.');
        if(!is_array($ctx)||empty($ctx['order'])||empty($ctx['mapping']))respond(404,['ok'=>false,'message'=>'Pesanan atau pemetaan PANZZ tidak ditemukan.']);
        $order=$ctx['order'];$mapping=$ctx['mapping'];$saved=is_array($ctx['supplier_order']??null)?$ctx['supplier_order']:[];
        $sid=trim((string)($saved['supplier_order_id']??''));$qty=max(1,(int)($order['quantity']??1));
        $variant=trim((string)($mapping['supplier_variant_id']??''));
        if($variant===''||!ctype_digit($variant))respond(409,['ok'=>false,'message'=>'ID varian PANZZ tidak valid. Sinkronkan dan periksa pemetaan.']);
        if($action==='check'){
            $lookup=$sid!==''?$sid:$code;
            $result=httpJson($base.'/orders/'.rawurlencode($lookup),$headers);
        }elseif($sid!==''){
            $result=httpJson($base.'/orders/'.rawurlencode($sid),$headers);
        }else{
            // Retries reuse the exact same ref, as required by PANZZ idempotency rules.
            $result=httpJson($base.'/orders',$headers,['variant_id'=>(int)$variant,'qty'=>$qty,'ref'=>$code],'POST');
        }
        $envelope=$result['data'];
        $apiRejected=($result['status']<200||$result['status']>=300)||(($envelope['success']??true)===false);
        if($apiRejected){
            $up=$envelope;$codeErr=(string)($up['code']??'');
            $detail=trim((string)($up['message']??$up['error']??''));
            $message=panzzErrorLabel($codeErr).($detail!==''?' — '.$detail:'');
            $failedCodes=['unauthorized','not_reseller','key_disabled','api_disabled','invalid_variant','invalid_qty','invalid_ref','product_not_found','variant_not_found','insufficient_balance','out_of_stock','maintenance'];
            $state=in_array($codeErr,$failedCodes,true)?'failed':'needs_review';
            rpc('admin_save_panzz_order_state',['p_order_code'=>$code,'p_supplier_order_id'=>$sid!==''?$sid:null,'p_supplier_status'=>$state,'p_supplier_response'=>$up,'p_last_error'=>$message],$token,$anonKey);
            respond(502,['ok'=>false,'message'=>'PANZZ: '.$message,'supplier_code'=>$codeErr,'supplier_status'=>$result['status']]);
        }
        $data=is_array($envelope['data']??null)?$envelope['data']:$envelope;
        $status=strtolower(trim((string)($data['status']??'processing')));
        $ids=$data['order_ids']??[];$newId=trim((string)($data['order_id']??$data['id']??''));
        if($newId===''&&is_array($ids)&&isset($ids[0])){$first=$ids[0];$newId=is_array($first)?trim((string)($first['order_id']??$first['id']??'')):trim((string)$first);}
        if($newId==='')$newId=$sid;
        $keys=extractKeys($data);
        if($status==='completed'&&count($keys)>=$qty){
            rpcData(rpc('admin_complete_panzz_order',['p_order_code'=>$code,'p_delivered_key'=>implode("\n",array_slice($keys,0,$qty)),'p_supplier_order_id'=>$newId!==''?$newId:null,'p_supplier_response'=>$data],$token,$anonKey),'Key diterima PANZZ tetapi gagal disimpan.');
            respond(200,['ok'=>true,'status'=>'completed','message'=>'Key PANZZ berhasil disimpan dan pesanan ditandai selesai.','key_count'=>count($keys)]);
        }
        $savedStatus=($status==='completed'&&count($keys)<$qty)?'partial':(in_array($status,['processing','pending','queued'],true)?'processing':($status!==''?$status:'processing'));
        rpcData(rpc('admin_save_panzz_order_state',['p_order_code'=>$code,'p_supplier_order_id'=>$newId!==''?$newId:null,'p_supplier_status'=>$savedStatus,'p_supplier_response'=>$data,'p_last_error'=>$savedStatus==='partial'?'PANZZ mengembalikan key kurang dari jumlah pesanan. Perlu pemeriksaan admin.':null],$token,$anonKey),'Gagal menyimpan status supplier.');
        if($savedStatus==='partial')respond(409,['ok'=>false,'status'=>'partial','message'=>'PANZZ mengembalikan key sebagian. Pesanan belum diselesaikan; perlu pemeriksaan admin.','key_count'=>count($keys),'quantity'=>$qty]);
        if(in_array($savedStatus,['failed','out_of_stock','maintenance'],true))respond(409,['ok'=>false,'status'=>$savedStatus,'message'=>'PANZZ tidak dapat memenuhi pesanan. Pesanan DUKUN CHEAT tetap menunggu tindak lanjut admin.']);
        respond(200,['ok'=>true,'status'=>$savedStatus,'message'=>'Pesanan supplier masih diproses. Periksa kembali status setelah key tersedia.','supplier_order_id'=>$newId?:null]);
    }else{
        respond(400,['ok'=>false,'message'=>'Aksi tidak dikenal.']);
    }
    if($result['status']<200||$result['status']>=300)respond(502,['ok'=>false,'message'=>(string)($result['data']['message']??'PANZZ menolak permintaan.'),'supplier_status'=>$result['status']]);
    respond(200,['ok'=>true,'action'=>$action,'data'=>$result['data']]);
}catch(Throwable $e){
    error_log('[DUKUN-PANZZ] '.$e->getMessage());
    respond(500,['ok'=>false,'message'=>$e->getMessage()]);
}
