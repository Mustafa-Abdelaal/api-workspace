<?php
// Stands in for /api/proxy/dispatch: a PHP worker that waits on the target for ?ms.
$t = microtime(true);
$f = fopen(__DIR__ . '/arrivals.log', 'a'); flock($f, LOCK_EX); fwrite($f, sprintf("%.4f start %d\n", $t, getmypid())); flock($f, LOCK_UN); fclose($f);
usleep(((int)($_GET['ms'] ?? 1000)) * 1000);
$f = fopen(__DIR__ . '/arrivals.log', 'a'); fwrite($f, sprintf("%.4f end %d\n", microtime(true), getmypid())); fclose($f);
header('Content-Type: application/json'); echo '{"ok":true}';
