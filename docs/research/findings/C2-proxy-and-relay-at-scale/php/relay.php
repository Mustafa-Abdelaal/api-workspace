<?php
// One relayed request per PHP-FPM worker, like POST /api/proxy/dispatch today (minus Laravel):
// one cURL call with a fresh connection to the target.
$u = $_GET['u'] ?? 'https://127.0.0.1:9444/race';
$u .= (str_contains($u, '?') ? '&' : '?') . 'b=' . rawurlencode($_GET['b'] ?? 'x');
$ch = curl_init($u);
curl_setopt_array($ch, [
    CURLOPT_POST => true, CURLOPT_POSTFIELDS => '{"code":"SAVE10"}',
    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
    CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30,
    CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, // lab only: self-signed target
    CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
]);
$body = curl_exec($ch);
header('Content-Type: application/json');
preg_match('/VmRSS:\s+(\d+)/', file_get_contents('/proc/self/status'), $m);
echo json_encode(['status' => curl_getinfo($ch, CURLINFO_RESPONSE_CODE), 'rss_kb' => (int) $m[1], 'peak_mem' => memory_get_peak_usage(true)]);
