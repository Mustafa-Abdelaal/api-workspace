<?php
// One PHP-FPM worker sends a whole batch. Input (query): u, b, n, mode = fresh | warm | lastbyte | h2.
//   fresh    curl_multi, N handles added at once, each opens its own connection
//   warm     curl_multi: N warm-up GETs open N keep-alive connections, then N real requests reuse them
//   h2       curl_multi with HTTP/2 multiplexing: all N on one connection
//   lastbyte raw TLS sockets: connect and handshake all, write all but the last byte, then the last bytes
$u = $_GET['u'] ?? 'https://127.0.0.1:9444/race';
$b = $_GET['b'] ?? 'x';
$n = (int) ($_GET['n'] ?? 50);
$mode = $_GET['mode'] ?? 'fresh';
$body = '{"code":"SAVE10"}';
$url = $u . (str_contains($u, '?') ? '&' : '?') . 'b=' . rawurlencode($b);
$t0 = hrtime(true);
$release = [];

function easy(string $url, ?string $body, bool $h2) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30,
        CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, // lab only
        CURLOPT_HTTP_VERSION => $h2 ? CURL_HTTP_VERSION_2TLS : CURL_HTTP_VERSION_1_1,
        CURLOPT_PIPEWAIT => $h2,
    ]);
    if ($body !== null) {
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => ['Content-Type: application/json']]);
    }
    return $ch;
}
function runMulti($mh, array $handles): void {
    foreach ($handles as $h) curl_multi_add_handle($mh, $h);
    do {
        $st = curl_multi_exec($mh, $active);
        if ($active) curl_multi_select($mh, 1.0);
    } while ($active && $st == CURLM_OK);
    foreach ($handles as $h) curl_multi_remove_handle($mh, $h);
}

if ($mode === 'pause') {
    // Last-byte sync inside cURL: each request's body is fed by a read callback that hands over all
    // but the last byte and then pauses the transfer. Once every transfer is paused (connected, TLS
    // done, headers and body minus one byte sent), all are resumed in one loop.
    $mh = curl_multi_init();
    $hs = []; $state = [];
    for ($i = 0; $i < $n; $i++) {
        $ch = easy($url, null, false);
        $id = (int) $ch;
        $state[$id] = ['sent' => 0, 'paused' => false, 'release' => false];
        curl_setopt_array($ch, [
            // PHP has no CURLOPT_POSTFIELDSIZE; a PUT-style upload with a known size and the method set
            // to POST gives a plain Content-Length body fed by the read callback.
            CURLOPT_UPLOAD => true, CURLOPT_CUSTOMREQUEST => 'POST', CURLOPT_INFILESIZE => strlen($body),
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Expect:'],
            CURLOPT_READFUNCTION => function ($ch, $fd, int $len) use (&$state, $body): string|int {
                $st = &$state[(int) $ch];
                $left = strlen($body) - $st['sent'];
                if ($left <= 0) return '';
                if ($left === 1 && ! $st['release']) { $st['paused'] = true; return CURL_READFUNC_PAUSE; }
                $take = $st['release'] ? $left : min($len, $left - 1);
                $chunk = substr($body, $st['sent'], $take);
                $st['sent'] += $take;
                return $chunk;
            },
        ]);
        $hs[] = $ch;
        curl_multi_add_handle($mh, $ch);
    }
    $deadline = hrtime(true) + 10e9;
    do { // drive every transfer up to its pause
        curl_multi_exec($mh, $active);
        $paused = count(array_filter($state, fn ($s) => $s['paused']));
        if ($paused < $n) curl_multi_select($mh, 0.01);
    } while ($paused < $n && hrtime(true) < $deadline);
    usleep(100000); // let the partial requests reach the target
    foreach ($hs as $ch) { $state[(int) $ch]['release'] = true; }
    foreach ($hs as $ch) { $release[] = hrtime(true); curl_pause($ch, CURLPAUSE_CONT); }
    do {
        $st = curl_multi_exec($mh, $active);
        if ($active) curl_multi_select($mh, 1.0);
    } while ($active && $st == CURLM_OK);
    $codes = array_count_values(array_map(fn($h) => curl_getinfo($h, CURLINFO_RESPONSE_CODE), $hs));
} elseif ($mode === 'lastbyte') {
    $p = parse_url($u);
    $host = $p['host']; $port = $p['port'] ?? 443;
    $path = ($p['path'] ?? '/') . '?' . (isset($p['query']) ? $p['query'] . '&' : '') . 'b=' . rawurlencode($b);
    $raw = "POST $path HTTP/1.1\r\nHost: $host:$port\r\nContent-Type: application/json\r\nContent-Length: " . strlen($body) . "\r\nConnection: close\r\n\r\n$body";
    $ctx = stream_context_create(['ssl' => ['verify_peer' => false, 'verify_peer_name' => false, 'peer_name' => 'target.test']]); // lab only
    $socks = [];
    for ($i = 0; $i < $n; $i++) {
        $s = stream_socket_client("tcp://$host:$port", $en, $es, 10, STREAM_CLIENT_CONNECT | STREAM_CLIENT_ASYNC_CONNECT, $ctx);
        stream_set_blocking($s, false);
        $socks[$i] = $s;
    }
    $pending = $socks;
    while ($pending) { // drive all TLS handshakes in parallel
        foreach ($pending as $i => $s) {
            $r = @stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
            if ($r === true) unset($pending[$i]);
            elseif ($r === false) { unset($pending[$i], $socks[$i]); }
        }
        if ($pending) { $rd = $pending; $wr = $pending; $ex = null; @stream_select($rd, $wr, $ex, 0, 2000); }
    }
    foreach ($socks as $s) { stream_set_blocking($s, true); fwrite($s, substr($raw, 0, -1)); }
    usleep(100000);
    $last = substr($raw, -1);
    foreach ($socks as $i => $s) { $release[] = hrtime(true); fwrite($s, $last); }
    foreach ($socks as $s) { stream_get_contents($s); fclose($s); }
} else {
    $mh = curl_multi_init();
    curl_multi_setopt($mh, CURLMOPT_MAXCONNECTS, $n + 10);
    if ($mode === 'h2' || $mode === 'h2cold') {
        curl_multi_setopt($mh, CURLMOPT_PIPELINING, CURLPIPE_MULTIPLEX);
        curl_multi_setopt($mh, CURLMOPT_MAX_CONCURRENT_STREAMS, max(100, $n)); // libcurl's default is 100
    }
    if ($mode === 'warm' || $mode === 'h2') {
        $w = [];
        $count = $mode === 'h2' ? 1 : $n;
        for ($i = 0; $i < $count; $i++) $w[] = easy(preg_replace('#^(https?://[^/]+).*#', '$1/warm', $u), null, $mode === 'h2');
        runMulti($mh, $w);
    }
    $hs = [];
    for ($i = 0; $i < $n; $i++) $hs[] = easy($url, $body, $mode === 'h2' || $mode === 'h2cold');
    $release[] = hrtime(true);
    runMulti($mh, $hs);
    $codes = array_count_values(array_map(fn($h) => curl_getinfo($h, CURLINFO_RESPONSE_CODE), $hs));
}
header('Content-Type: application/json');
$st = file_get_contents('/proc/self/status');
preg_match('/VmRSS:\s+(\d+)/', $st, $m);
echo json_encode(['mode' => $mode, 'n' => $n, 'wall_ms' => (hrtime(true) - $t0) / 1e6,
    'release_loop_ms' => count($release) > 1 ? (max($release) - min($release)) / 1e6 : null,
    'codes' => $codes ?? null, 'rss_kb' => (int) $m[1], 'peak_mem' => memory_get_peak_usage(true)]);
