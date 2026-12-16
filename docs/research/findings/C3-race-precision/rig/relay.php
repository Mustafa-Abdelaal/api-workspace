<?php
// Stand-in for Postboy's POST /api/proxy/dispatch: one request in, one fresh cURL request out
// (ProxyService builds a new handle per call, so every relayed request pays DNS/TCP/TLS again).
$in = json_decode(file_get_contents('php://input'), true);
$ch = curl_init($in['url']);
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $in['body'], CURLOPT_RETURNTRANSFER => true,
  CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
  CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1]);
$out = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$pre = curl_getinfo($ch, CURLINFO_PRETRANSFER_TIME_T);   // us spent on DNS + connect + TLS before sending
http_response_code($code ?: 502); header('X-Pretransfer-Us: ' . $pre); echo $out;
