<?php
// Race target: "redeem a one-use coupon" with a check-then-act gap of ?w= microseconds,
// like SELECT ... then UPDATE without a lock. Records when the script started executing.
$t0 = hrtime(true);                       // CLOCK_MONOTONIC ns, same clock in every FPM worker
$run = preg_replace('/\W/', '', $_GET['run'] ?? 'x');
$id  = (int)($_GET['id'] ?? 0);
$w   = (int)($_GET['w'] ?? 0);
$body = file_get_contents('php://input');
$f = "/tmp/c3/state-$run";
$used = (int)@file_get_contents($f);      // check
if ($w > 0) usleep($w);                   // the race window (work between check and act)
$won = false;
if ($used === 0) { file_put_contents($f, '1'); $won = true; }   // act
file_put_contents("/tmp/c3/arrivals-$run.log", "$id $t0 " . ($won ? 1 : 0) . "\n", FILE_APPEND | LOCK_EX);
header('X-Arrive-Ns: ' . $t0);
http_response_code($won ? 200 : 409);
echo $won ? "won\n" : "already used\n";
