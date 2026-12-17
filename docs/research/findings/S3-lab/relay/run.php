<?php
// Runs Postboy's ProxyService (copied from backend/app, guard patched only to treat
// 127.0.0.2-9 as public) against real loopback sockets. Prints one JSON line per case.
require __DIR__.'/vendor/autoload.php';
foreach (['SsrfViolationException', 'BaseDTO', 'ProxyRequestDTO', 'CappedStream', 'ProxyService', 'ProxyServiceNoPin'] as $f) require __DIR__."/src/$f.php";
use Illuminate\Container\Container; use Illuminate\Support\Facades\Facade; use Illuminate\Http\Client\Factory;
$app = new Container; Container::setInstance($app); Facade::setFacadeApplication($app);
$app->instance(Factory::class, new Factory); $app->alias(Factory::class, 'http');
use App\Services\{ProxyService, ProxyServiceNoPin}; use App\DataTransferObjects\ProxyRequestDTO;
function hits(): array { return file_exists('hits.jsonl') ? array_map(fn ($l) => json_decode($l, true), array_filter(explode("\n", file_get_contents('hits.jsonl')))) : []; }
function run(string $case, object $svc, string $method, string $url, array $headers = [], ?string $body = null): void {
    $before = count(hits());
    try { $r = $svc->execute(new ProxyRequestDTO($method, $url, $headers, $body)); $out = ['status' => $r['status'], 'body' => substr($r['body'] ?? '', 0, 60), 'statusText' => $r['statusText'] ?? null]; }
    catch (Throwable $e) { $out = ['exception' => (new ReflectionClass($e))->getShortName(), 'message' => $e->getMessage()]; }
    usleep(200000);
    $new = array_slice(hits(), $before);
    echo json_encode(['case' => $case, 'url' => $url, 'result' => $out, 'reached' => array_map(fn ($h) => ['server' => $h['server'], 'method' => $h['method'], 'path' => $h['path'], 'headers' => array_intersect_key(array_change_key_case($h['headers']), array_flip(['authorization', 'cookie', 'x-api-key', 'api-key', 'proxy-authorization', 'x-auth-token', 'private-token']))], $new)], JSON_UNESCAPED_SLASHES)."\n";
}
$p = new ProxyService; $np = new ProxyServiceNoPin;
$cred = ['Authorization' => 'Bearer AUTH-SECRET', 'Cookie' => 'sid=COOKIE-SECRET', 'X-API-Key' => 'XAPIKEY-SECRET', 'Api-Key' => 'APIKEY-SECRET', 'Proxy-Authorization' => 'Basic PROXY-SECRET', 'X-Auth-Token' => 'XAUTH-SECRET', 'PRIVATE-TOKEN' => 'GITLAB-SECRET'];
$which = $argv[1] ?? 'all';
if (in_array($which, ['all', 'rebind'])) {
    run('dns-rebinding, real ProxyService (pinned)', $p, 'POST', 'http://pinned-'.getmypid().'.rebind.test:18500/write', [], 'x=1');
    run('dns-rebinding, pin removed (control)', $np, 'POST', 'http://nopin-'.getmypid().'.rebind.test:18500/write', [], 'x=1');
}
if (in_array($which, ['all', 'redirect'])) {
    run('cross-origin redirect, credential headers', $p, 'GET', 'http://127.0.0.2:18501/start', $cred);
    run('same-origin redirect, credential headers (control)', $p, 'GET', 'http://127.0.0.2:18503/start', $cred);
    run('direct private target (control)', $p, 'GET', 'http://127.0.0.1:18500/');
    run('any port is accepted (closed port 1)', $p, 'GET', 'http://127.0.0.2:1/');
}
