<?php
// S2 lab: cost of what the backend decodes and stores, using PHP's own json functions.
// Synthetic shapes copied from ImportPlan::contract() and StoreScenarioRunRequest. Not the real app.
function field($i) { return ['name' => "field_$i", 'type' => 'string', 'required' => $i % 2 === 0, 'nullable' => false, 'description' => "Field number $i of the payload"]; }
function contract($n) {
  $endpoints = [];
  for ($e = 0; $e < $n; $e++) {
    $stored = ['method' => 'GET', 'path' => "/api/v1/resource$e/{id}", 'path_params' => ['id'],
      'query_params' => [['key' => 'page', 'required' => false], ['key' => 'per_page', 'required' => false]],
      'request_fields' => array_map('field', range(1, 10)),
      'response' => ['resource' => "Resource$e", 'shape' => 'object', 'wrapped' => true, 'fields' => array_map('field', range(1, 15))]];
    $endpoints["GET /api/v1/resource$e/{id}"] = ['hash' => hash('sha256', "h$e"), 'compare_hash' => hash('sha256', "c$e"), 'folder' => ['Group ' . ($e % 20)]] + $stored;
  }
  return ['endpoints' => $endpoints, 'resources' => []];
}
function median($a) { sort($a); return $a[intdiv(count($a), 2)]; }
$out = [];
foreach ([120, 1000, 5000] as $n) {
  $json = json_encode(contract($n));
  $envs = 3; $t = []; $mem = 0;
  for ($r = 0; $r < 5; $r++) {
    gc_collect_cycles(); $base = memory_get_usage(); $start = hrtime(true);
    $decoded = []; for ($i = 0; $i < $envs; $i++) { $decoded[] = json_decode($json, true); }
    $keys = []; foreach ($decoded as $c) foreach ($c['endpoints'] as $k => $s) $keys[$k][] = $s['compare_hash'];
    $t[] = (hrtime(true) - $start) / 1e6; $mem = max($mem, memory_get_usage() - $base); unset($decoded, $keys);
  }
  $out[] = ['test' => 'contracts-decode', 'endpoints' => $n, 'environments' => $envs, 'json_bytes_each' => strlen($json), 'ms_median' => round(median($t), 1), 'extra_memory_mb' => round($mem / 1048576, 1)];
}
foreach ([10_000, 100_000] as $bodyBytes) {
  $body = str_repeat('{"id":1,"name":"x"},', intdiv($bodyBytes, 20));
  $threads = []; for ($i = 0; $i < 200; $i++) $threads[] = ['index' => $i, 'status' => 'passed', 'statusCode' => 200, 'durationMs' => 120, 'responseBody' => $body, 'assertions' => []];
  $run = ['steps' => [['endpointId' => 'x', 'threads' => $threads]], 'thread_variables' => []];
  $s = hrtime(true); $enc = json_encode($run); $encMs = (hrtime(true) - $s) / 1e6;
  $s = hrtime(true); json_decode($enc, true); $decMs = (hrtime(true) - $s) / 1e6;
  $out[] = ['test' => 'run-200-threads', 'body_bytes' => $bodyBytes, 'run_json_mb' => round(strlen($enc) / 1048576, 1), 'encode_ms' => round($encMs, 1), 'decode_ms' => round($decMs, 1), 'mysql_default_max_allowed_packet_mb' => 64];
}
foreach ($out as $row) echo json_encode($row), "\n";
