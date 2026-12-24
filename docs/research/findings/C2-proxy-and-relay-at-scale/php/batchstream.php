<?php
// Prototype of a batch relay endpoint: one PHP-FPM worker sends N requests with curl_multi and
// streams one NDJSON line per finished request, plus a heartbeat, so the browser sees results as
// they land and a closed tab stops the batch. Query: u, b, n, hold (ms, passed to the target),
// size (KB the target returns), cap (MB of response bodies kept for the whole batch).
ignore_user_abort(true);            // keep control after a disconnect, so the batch is torn down by us
header('Content-Type: application/x-ndjson');
header('X-Accel-Buffering: no');    // nginx: pass each line through at once
while (ob_get_level()) ob_end_flush();
$u = $_GET['u'] ?? 'https://127.0.0.1:9443/race';
$n = (int) ($_GET['n'] ?? 50);
$capBytes = (int) ($_GET['cap'] ?? 20) * 1024 * 1024; // total kept for the batch, not per request
$q = http_build_query(['b' => $_GET['b'] ?? 'x', 'hold' => $_GET['hold'] ?? 0, 'size' => $_GET['size'] ?? 0]);
$kept = 0;
$mh = curl_multi_init();
$meta = [];
for ($i = 0; $i < $n; $i++) {
    $ch = curl_init("$u?$q");
    $meta[(int) $ch] = ['i' => $i, 'bytes' => 0, 'truncated' => false, 'body' => ''];
    curl_setopt_array($ch, [
        CURLOPT_TIMEOUT => 30, CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, // lab only
        CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
        // Bodies count against one budget for the whole batch; past it, bytes are dropped (and counted).
        CURLOPT_WRITEFUNCTION => function ($ch, string $data) use (&$meta, &$kept, $capBytes): int {
            $m = &$meta[(int) $ch];
            $m['bytes'] += strlen($data);
            if ($kept + strlen($data) <= $capBytes) { $m['body'] .= $data; $kept += strlen($data); }
            else { $m['truncated'] = true; }
            return strlen($data);
        },
    ]);
    curl_multi_add_handle($mh, $ch);
}
$t0 = hrtime(true); $lastBeat = $t0; $done = 0; $aborted = false;
do {
    curl_multi_exec($mh, $active);
    while ($info = curl_multi_info_read($mh)) {
        $ch = $info['handle']; $m = $meta[(int) $ch];
        echo json_encode(['i' => $m['i'], 'status' => curl_getinfo($ch, CURLINFO_RESPONSE_CODE), 'bytes' => $m['bytes'],
            'truncated' => $m['truncated'], 'ms' => round((hrtime(true) - $t0) / 1e6, 1)]), "\n";
        flush();
        $meta[(int) $ch]['body'] = ''; // a real endpoint streams the body out here instead of keeping it
        curl_multi_remove_handle($mh, $ch); curl_close($ch); $done++;
    }
    if (hrtime(true) - $lastBeat > 200e6) { echo "\n"; flush(); $lastBeat = hrtime(true); } // heartbeat
    if (connection_aborted()) { $aborted = true; break; }
    if ($active) curl_multi_select($mh, 0.2);
} while ($active);
if ($aborted) { // tab closed: stop every transfer still running
    curl_multi_close($mh); // closes the connections the target is holding
    error_log("batchstream: client gone after $done of $n, batch stopped");
    exit;
}
preg_match('/VmRSS:\s+(\d+)/', file_get_contents('/proc/self/status'), $mm);
echo json_encode(['done' => $done, 'kept_bytes' => $kept, 'rss_kb' => (int) $mm[1], 'peak_mem' => memory_get_peak_usage(true)]), "\n";
