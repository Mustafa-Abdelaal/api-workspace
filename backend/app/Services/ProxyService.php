<?php

namespace App\Services;

use App\DataTransferObjects\ProxyRequestDTO;
use App\Exceptions\SsrfViolationException;
use GuzzleHttp\Handler\CurlHandler;
use GuzzleHttp\Psr7\MultipartStream;
use GuzzleHttp\Psr7\Uri;
use GuzzleHttp\Psr7\UriResolver;
use GuzzleHttp\Psr7\Utils;
use GuzzleHttp\TransferStats;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use InvalidArgumentException;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\UriInterface;
use Symfony\Component\HttpFoundation\IpUtils;

class ProxyService
{
    private const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

    /** The wait for a send that asks for none (`timeout_seconds`). */
    private const TIMEOUT_SECONDS = 30;

    private const CHUNK_SIZE = 8192;

    // Same limit Guzzle's own redirect middleware used before redirects were followed here.
    private const MAX_REDIRECTS = 5;

    private const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

    // On top of filter_var's private/reserved ranges and Symfony's IpUtils::PRIVATE_SUBNETS
    // (loopback, RFC 1918, link-local, CGNAT, IPv4-mapped/-compatible, 6to4, Teredo, NAT64,
    // documentation): multicast, deprecated site-local, the IPv6 discard prefix, IETF protocol
    // assignments (Oracle Cloud's classic metadata address is in it) and Azure's host-services address.
    private const EXTRA_BLOCKED_SUBNETS = ['224.0.0.0/4', 'ff00::/8', 'fec0::/10', '100::/64', '192.0.0.0/24', '168.63.129.16/32'];

    /**
     * Every hop is parsed with the same URI parser the HTTP client uses, resolved once,
     * guarded, and then connected to exactly the address that was guarded (CURLOPT_CONNECT_TO
     * on the cURL handler — the stream handler silently ignores cURL options, which left
     * the old pin inert). Redirects are followed here rather than by Guzzle so each hop
     * goes through the same guard; Guzzle's own follower never re-checked the target.
     */
    public function execute(ProxyRequestDTO $dto): array
    {
        $start = microtime(true);
        $method = $dto->method;
        $url = $dto->url;
        $headers = $dto->headers;
        // A string is a plain body; an array is the form-data parts of a multipart upload; a file is a Binary body.
        $body = $dto->parts ?? $dto->binary ?? $dto->body;

        $redirectMs = 0;
        // One limit for the whole send, redirects included.
        $waitSeconds = $dto->timeoutSeconds ?? self::TIMEOUT_SECONDS;

        for ($hop = 0; ; $hop++) {
            $hopStart = microtime(true);
            [$uri, $host, $port] = $this->parseTarget($url);

            $lookupStart = microtime(true);
            $connectIp = $this->resolveAndGuard($host);
            $dnsMs = $this->durationMs($lookupStart);
            if ($connectIp === null) {
                // Fail closed: an unresolvable name is never handed to a client that might
                // resolve it differently (hex/octal IPv4 shorthand, /etc/hosts, a rebinding
                // answer on the second lookup).
                return $this->networkFailureResult("Could not resolve host: {$host}", $start);
            }

            $result = $this->send($method, $url, $headers, $body, $host, $port, $connectIp, $start, $waitSeconds);
            if (isset($result['failure'])) {
                return $result['failure'];
            }

            /** @var ResponseInterface $response */
            $response = $result['response'];
            $location = $response->getHeaderLine('Location');
            if (! in_array($response->getStatusCode(), self::REDIRECT_STATUSES, true)
                || $location === ''
                || $hop >= self::MAX_REDIRECTS) {
                return $this->buildResult(
                    $response,
                    $result['body'],
                    $result['truncated'],
                    $result['incomplete'] ?? false,
                    $start,
                    $this->phaseTimings($result['stats'] ?? [], $dnsMs, $redirectMs),
                );
            }

            // The whole hop (lookup, connect, wait, download) is time spent before the final request.
            $redirectMs += $this->durationMs($hopStart);

            $next = UriResolver::resolve($uri, new Uri($location));
            [$method, $body, $headers] = $this->redirectedRequest($response->getStatusCode(), $method, $body, $headers, $uri, $next, $dto->credentialHeaders);
            $url = (string) $next;
        }
    }

    /**
     * @return array{0: Uri, 1: string, 2: int}
     */
    private function parseTarget(string $url): array
    {
        try {
            $uri = new Uri($url);
        } catch (InvalidArgumentException) {
            throw new SsrfViolationException($url);
        }

        // psr7 lowercases scheme and host; a redirect can also point at a non-HTTP scheme.
        $scheme = $uri->getScheme();
        $host = $uri->getHost();
        if (! in_array($scheme, ['http', 'https'], true) || $host === '') {
            throw new SsrfViolationException($url);
        }
        // Only plain DNS-style names or a bracketed IPv6 literal, so no later layer (e.g.
        // Laravel's URL templating) can rewrite the host between this check and curl.
        if (! preg_match('/^[a-z0-9._-]+$/', $host) && ! preg_match('/^\[[0-9a-f:.]+\]$/', $host)) {
            throw new SsrfViolationException($url);
        }

        return [$uri, $host, $uri->getPort() ?? ($scheme === 'https' ? 443 : 80)];
    }

    /**
     * @param  array<string, string>  $headers
     * @return array{response?: ResponseInterface, body?: string, truncated?: bool, incomplete?: bool, stats?: array<string, mixed>, failure?: array<string, mixed>}
     */
    private function send(string $method, string $url, array $headers, string|array|UploadedFile|null $body, string $host, int $port, string $connectIp, float $start, int $waitSeconds): array
    {
        $sink = new CappedStream(Utils::streamFor(Utils::tryFopen('php://temp', 'w+b')), self::MAX_RESPONSE_BYTES);
        $headersResponse = null;
        $connectedIp = null;
        $handlerStats = [];

        $pin = str_contains($connectIp, ':') ? "[{$connectIp}]" : $connectIp;
        $curl = [
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            // Wildcard host/port: whatever host string reaches curl, it connects to the
            // guarded address (by-name CURLOPT_RESOLVE misses if the name is rewritten).
            CURLOPT_CONNECT_TO => ["::{$pin}:{$port}"],
        ];

        $options = [
            'allow_redirects' => false,
            // Never route through an environment proxy: it would do its own resolution.
            'proxy' => '',
            // Capped where the *decoded* body is written — a compressed response can't expand
            // past the limit on disk; curl aborts the transfer once the sink refuses bytes.
            'sink' => $sink,
            'curl' => $curl,
            'on_headers' => function (ResponseInterface $response) use (&$headersResponse): void {
                $headersResponse = $response;
            },
            'on_stats' => function (TransferStats $stats) use (&$connectedIp, &$handlerStats): void {
                $connectedIp = $stats->getHandlerStat('primary_ip') ?: null;
                $handlerStats = $stats->getHandlerStats();
            },
        ];
        if (is_array($body)) {
            // The boundary is the sender's to set: a Content-Type the user or an import wrote
            // (typically without one) would break the request, so it is replaced here.
            $multipart = $this->multipartBody($body);
            $headers = $this->withoutHeaders($headers, ['content-type', 'content-length']);
            $headers['Content-Type'] = 'multipart/form-data; boundary='.$multipart->getBoundary();
            $options['body'] = $multipart;
        } elseif ($body instanceof UploadedFile) {
            // One file is the whole body: its Content-Type is the client's header, or the file's own type when none was sent.
            $headers = $this->withoutHeaders($headers, ['content-length']);
            if (! in_array('content-type', array_map(strtolower(...), array_keys($headers)), true)) {
                $headers['Content-Type'] = $body->getClientMimeType() ?: 'application/octet-stream';
            }
            // Opened per hop, so a 307/308 sends the whole file again.
            $options['body'] = Utils::streamFor(Utils::tryFopen($body->getRealPath(), 'rb'));
        } elseif ($body !== null) {
            $options['body'] = $body;
        }

        try {
            $response = Http::withHeaders($headers)
                ->setHandler(new CurlHandler)
                // Never 0, which cURL reads as no limit at all.
                ->timeout(max(0.001, $waitSeconds - (microtime(true) - $start)))
                ->withOptions($options)
                ->send($method, $url)
                ->toPsrResponse();
        } catch (ConnectionException|RequestException $e) {
            // A transfer that fails mid-body throws ConnectionException for a 2xx/3xx and
            // RequestException for a 4xx/5xx — both are handled the same way.
            $this->guardConnectedIp($connectedIp, $connectIp, $host);

            if ($headersResponse !== null) {
                // The target did answer; keep its real status/headers and what arrived.
                return [
                    'response' => $headersResponse,
                    'body' => $sink->contents(),
                    'truncated' => $sink->overflowed(),
                    'incomplete' => ! $sink->overflowed(),
                    'stats' => $handlerStats,
                ];
            }

            // Past the limit, the client's own words for it; any earlier failure keeps cURL's.
            $message = microtime(true) - $start >= $waitSeconds - 0.05
                ? "Timed out after {$waitSeconds}s — the server did not answer"
                : $e->getMessage();

            return ['failure' => $this->networkFailureResult($message, $start)];
        }

        // Defense in depth: the connection must have gone to the address that was guarded.
        $this->guardConnectedIp($connectedIp, $connectIp, $host);

        [$responseBody, $overCap] = $this->readCapped($response);

        return ['response' => $response, 'body' => $responseBody, 'truncated' => $sink->overflowed() || $overCap, 'stats' => $handlerStats];
    }

    /**
     * @param  list<array{name: string, value: ?string, file: ?UploadedFile}>  $parts
     */
    private function multipartBody(array $parts): MultipartStream
    {
        $elements = array_map(function (array $part): array {
            if ($part['file'] instanceof UploadedFile) {
                return [
                    'name' => $part['name'],
                    'contents' => Utils::streamFor(Utils::tryFopen($part['file']->getRealPath(), 'rb')),
                    'filename' => $part['file']->getClientOriginalName(),
                    'headers' => ['Content-Type' => $part['file']->getClientMimeType() ?: 'application/octet-stream'],
                ];
            }

            return ['name' => $part['name'], 'contents' => $part['value'] ?? ''];
        }, $parts);

        return new MultipartStream($elements);
    }

    /**
     * Mirrors the Guzzle redirect middleware this replaces (non-strict mode): 303, and
     * 301/302 on a non-safe method, become a body-less GET; credentials are not carried
     * to a different origin.
     *
     * @param  array<string, string>  $headers
     * @param  string|list<array{name: string, value: ?string, file: ?UploadedFile}>|UploadedFile|null  $body
     * @param  list<string>  $credentialHeaders
     * @return array{0: string, 1: string|list<array{name: string, value: ?string, file: ?UploadedFile}>|UploadedFile|null, 2: array<string, string>}
     */
    private function redirectedRequest(int $status, string $method, string|array|UploadedFile|null $body, array $headers, UriInterface $from, UriInterface $to, array $credentialHeaders): array
    {
        if ($status === 303 || ($status <= 302 && ! in_array($method, ['GET', 'HEAD', 'OPTIONS'], true))) {
            $method = in_array($method, ['GET', 'HEAD', 'OPTIONS'], true) ? $method : 'GET';
            $body = null;
            $headers = $this->withoutHeaders($headers, ['content-type', 'content-length']);
        }

        $sameOrigin = $from->getScheme() === $to->getScheme()
            && $from->getHost() === $to->getHost()
            && $from->getPort() === $to->getPort();
        if (! $sameOrigin) {
            $headers = array_filter($headers, fn (string $name) => ! $this->carriesCredential($name, $credentialHeaders), ARRAY_FILTER_USE_KEY);
        }

        return [$method, $body, $headers];
    }

    /**
     * The headers the client says its auth writes (an API key goes in any header the user picks), and,
     * for one typed by hand, any whose name reads like a credential: the rule that masks headers in saved
     * copies (`Authorization`, `X-API-Key`, `PRIVATE-TOKEN`…) plus the session names it leaves out.
     * Dropping one too many is safer than handing a key to another site; `Idempotency-Key` is the known
     * name that only sounds like one.
     *
     * @param  list<string>  $credentialHeaders
     */
    private function carriesCredential(string $header, array $credentialHeaders): bool
    {
        $name = strtolower(trim($header));
        if (in_array($name, array_map(fn (string $named) => strtolower(trim($named)), $credentialHeaders), true)) {
            return true;
        }

        return $name !== 'idempotency-key'
            && (SharedCopyRedactor::looksSecretLike($header) || preg_match('/cookie|session|jwt/', $name) === 1);
    }

    /**
     * @param  array<string, string>  $headers
     * @param  array<int, string>  $names  lowercase header names
     * @return array<string, string>
     */
    private function withoutHeaders(array $headers, array $names): array
    {
        return array_filter(
            $headers,
            fn (string $name) => ! in_array(strtolower($name), $names, true),
            ARRAY_FILTER_USE_KEY,
        );
    }

    /**
     * @return array{0: string, 1: bool}
     */
    private function readCapped(ResponseInterface $response): array
    {
        $stream = $response->getBody();
        // The body is the `sink` stream, which may be left at its end after being written to.
        if ($stream->isSeekable()) {
            $stream->rewind();
        }
        $body = '';
        $truncated = false;
        while (! $stream->eof()) {
            $body .= $stream->read(self::CHUNK_SIZE);

            if (strlen($body) > self::MAX_RESPONSE_BYTES) {
                $truncated = true;
                break;
            }
        }
        $stream->close();

        return [$body, $truncated];
    }

    private function buildResult(ResponseInterface $response, string $body, bool $truncated, bool $incomplete, float $start, ?array $timings = null): array
    {
        // Captured before any truncation note — the target already answered with a real
        // status/headers, regardless of what happened streaming the body. Discarding these
        // (the old behavior on hitting the size cap) reported a fabricated status-0 "network
        // error" for a request that actually succeeded, hiding the one fact — "the target
        // responded" — the user most needs to trust.
        $status = $response->getStatusCode();
        $statusText = $response->getReasonPhrase();

        $headers = $this->flattenHeaders($response->getHeaders());
        $bodyBase64 = null;
        if ($this->isBinaryBody($headers, $body)) {
            // Bytes that are not text cannot travel in a JSON string, and a truncation or
            // "incomplete" note appended to them would corrupt the file — so they go out as
            // base64 only when whole, and `body` is a short note old readers can show.
            $contentType = $this->headerValue($headers, 'content-type') ?? 'unknown type';
            if ($truncated || $incomplete) {
                $body = "[Binary response ({$contentType}) was not kept — it exceeded the proxy's 10MB limit or the transfer failed. The target actually returned {$status} {$statusText}.]";
            } else {
                $bodyBase64 = base64_encode($body);
                $body = '[Binary response, '.strlen($body).' bytes]';
            }
        } elseif ($truncated) {
            $body = substr($body, 0, self::MAX_RESPONSE_BYTES)
                ."\n\n[Response body truncated — exceeded the proxy's 10MB limit. The target actually returned {$status} {$statusText}.]";
        } elseif ($incomplete) {
            $body .= "\n\n[Response body incomplete — the transfer failed after the target returned {$status} {$statusText} (e.g. the timeout).]";
        }

        $result = [
            'status' => $status,
            'statusText' => $statusText,
            'headers' => $headers,
            'body' => $body,
            'durationMs' => $this->durationMs($start),
        ];
        if ($bodyBase64 !== null) {
            $result['bodyBase64'] = $bodyBase64;
        }
        if ($timings !== null) {
            $result['timings'] = $timings;
        }

        return $result;
    }

    /**
     * True when the body is bytes rather than text: its content type is not a text one and
     * it does not read as clean UTF-8 (no invalid sequence, no NUL). A non-text type that
     * does read as clean text keeps travelling as text, so nothing that works today changes.
     *
     * @param  array<string, string>  $headers
     */
    private function isBinaryBody(array $headers, string $body): bool
    {
        if ($body === '') {
            return false;
        }

        $type = strtolower(trim(explode(';', $this->headerValue($headers, 'content-type') ?? '')[0]));
        $isTextType = str_starts_with($type, 'text/')
            || str_ends_with($type, '+json')
            || str_ends_with($type, '+xml')
            || in_array($type, [
                'application/json', 'application/xml', 'application/javascript', 'application/ecmascript',
                'application/x-www-form-urlencoded', 'application/graphql', 'application/x-ndjson', 'application/yaml',
            ], true);
        if ($isTextType) {
            return false;
        }

        return ! mb_check_encoding($body, 'UTF-8') || str_contains($body, "\0");
    }

    /**
     * @param  array<string, string>  $headers
     */
    private function headerValue(array $headers, string $name): ?string
    {
        foreach ($headers as $key => $value) {
            if (strtolower($key) === $name) {
                return $value;
            }
        }

        return null;
    }

    /**
     * Splits cURL's cumulative timestamps (seconds since the transfer began) into each
     * phase's own share, in milliseconds, for the last hop of the request; `redirects` is
     * the time all earlier hops took (0 when no redirect was followed). `dns` is this
     * server's own lookup in resolveAndGuard(): the connection is pinned to the guarded
     * address, so cURL itself never resolves the name. `tls` is null for plain HTTP.
     * Null when the handler reported no timings (a faked client).
     *
     * @param  array<string, mixed>  $stats
     * @return array{redirects: int, dns: int, connect: int, tls: ?int, wait: int, download: int}|null
     */
    public function phaseTimings(array $stats, int $dnsMs, int $redirectMs = 0): ?array
    {
        if (($stats['total_time'] ?? 0) <= 0) {
            return null;
        }

        $namelookup = (float) ($stats['namelookup_time'] ?? 0);
        $connect = (float) ($stats['connect_time'] ?? 0);
        $appconnect = (float) ($stats['appconnect_time'] ?? 0);
        $firstByte = (float) ($stats['starttransfer_time'] ?? 0);
        $total = (float) $stats['total_time'];
        $secure = $appconnect > 0;
        $requestStart = $secure ? $appconnect : $connect;

        $ms = static fn (float $seconds): int => max(0, (int) round($seconds * 1000));

        return [
            'redirects' => $redirectMs,
            'dns' => $dnsMs,
            'connect' => $ms($connect - $namelookup),
            'tls' => $secure ? $ms($appconnect - $connect) : null,
            'wait' => $ms($firstByte - $requestStart),
            'download' => $ms($total - $firstByte),
        ];
    }

    /**
     * `implode(', ', $values)` corrupts a multi-value `Set-Cookie` header — each value
     * is a separate cookie, not fragments of one value, and a cookie's own `Expires`
     * attribute (`Expires=Wed, 21 Oct 2026...`) already contains a comma, so joining
     * with ", " produces a single string neither this app nor Postman can tell apart
     * from a genuine second cookie. Every other header name is safe to comma-join
     * per RFC 7230 §3.2.2.
     *
     * @param  array<string, array<int, string>>  $headers
     * @return array<string, string>
     */
    private function flattenHeaders(array $headers): array
    {
        $flattened = [];
        foreach ($headers as $name => $values) {
            $flattened[$name] = strtolower($name) === 'set-cookie'
                ? implode("\n", $values)
                : implode(', ', $values);
        }

        return $flattened;
    }

    /**
     * Resolves the host once — with the system resolver, the same one a client would use
     * (so inet_aton shorthand like `127.1` / `2130706433` and /etc/hosts entries are
     * normalized, not skipped) — and rejects it if *any* address is private/reserved.
     * Returns the address to connect to, or null when nothing resolves (callers fail closed).
     */
    private function resolveAndGuard(string $host): ?string
    {
        // psr7 keeps the brackets on an IPv6 literal (`[::1]`).
        if (str_starts_with($host, '[') && str_ends_with($host, ']')) {
            $literal = substr($host, 1, -1);
            if (! filter_var($literal, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
                throw new SsrfViolationException($host);
            }
            $this->guardIp($literal, $host);

            return $literal;
        }

        if (filter_var($host, FILTER_VALIDATE_IP)) {
            $this->guardIp($host, $host);

            return $host;
        }

        $addresses = gethostbynamel($host) ?: [];
        foreach (@dns_get_record($host, DNS_AAAA) ?: [] as $record) {
            if (isset($record['ipv6'])) {
                $addresses[] = $record['ipv6'];
            }
        }

        foreach ($addresses as $ip) {
            $this->guardIp($ip, $host);
        }

        return $addresses[0] ?? null;
    }

    private function guardIp(string $ip, string $host): void
    {
        if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)
            || IpUtils::checkIp($ip, IpUtils::PRIVATE_SUBNETS)
            || IpUtils::checkIp($ip, self::EXTRA_BLOCKED_SUBNETS)) {
            throw new SsrfViolationException($host);
        }
    }

    private function guardConnectedIp(?string $connectedIp, string $expectedIp, string $host): void
    {
        // Null only when no real transfer happened (a faked client in tests).
        if ($connectedIp !== null && inet_pton($connectedIp) !== inet_pton($expectedIp)) {
            throw new SsrfViolationException($host);
        }
    }

    private function networkFailureResult(string $message, float $start): array
    {
        return [
            'status' => 0,
            'statusText' => $message,
            'headers' => [],
            'body' => '',
            'durationMs' => $this->durationMs($start),
        ];
    }

    private function durationMs(float $start): int
    {
        return (int) round((microtime(true) - $start) * 1000);
    }
}
