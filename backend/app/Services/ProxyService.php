<?php

namespace App\Services;

use App\DataTransferObjects\ProxyRequestDTO;
use App\Exceptions\SsrfViolationException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class ProxyService
{
    private const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;

    private const TIMEOUT_SECONDS = 30;

    private const CHUNK_SIZE = 8192;

    public function execute(ProxyRequestDTO $dto): array
    {
        $start = microtime(true);

        $parsed = parse_url($dto->url);
        $host = $parsed['host'] ?? null;

        if (! $host) {
            throw new SsrfViolationException($dto->url);
        }

        $port = $parsed['port'] ?? (($parsed['scheme'] ?? 'https') === 'https' ? 443 : 80);
        $resolvedIp = $this->resolveAndGuard($host);

        $options = ['stream' => true];
        if ($resolvedIp !== null) {
            $options['curl'] = [CURLOPT_RESOLVE => ["{$host}:{$port}:{$resolvedIp}"]];
        }
        if ($dto->body !== null) {
            $options['body'] = $dto->body;
        }

        try {
            $response = Http::withHeaders($dto->headers)
                ->timeout(self::TIMEOUT_SECONDS)
                ->withOptions($options)
                ->send($dto->method, $dto->url);
        } catch (ConnectionException $e) {
            return $this->networkFailureResult($e->getMessage(), $start);
        }

        $psrResponse = $response->toPsrResponse();
        $stream = $psrResponse->getBody();

        $body = '';
        while (! $stream->eof()) {
            $body .= $stream->read(self::CHUNK_SIZE);

            if (strlen($body) > self::MAX_RESPONSE_BYTES) {
                $stream->close();

                return [
                    'status' => 0,
                    'statusText' => 'Response exceeded the 10MB size limit and was rejected.',
                    'headers' => [],
                    'body' => '',
                    'durationMs' => $this->durationMs($start),
                ];
            }
        }
        $stream->close();

        $headers = [];
        foreach ($psrResponse->getHeaders() as $name => $values) {
            $headers[$name] = implode(', ', $values);
        }

        return [
            'status' => $psrResponse->getStatusCode(),
            'statusText' => $psrResponse->getReasonPhrase(),
            'headers' => $headers,
            'body' => $body,
            'durationMs' => $this->durationMs($start),
        ];
    }

    /**
     * Resolves the host's DNS once, rejecting private/reserved IPs. Returns the
     * resolved IP so the caller can pin the outbound connection to it via
     * CURLOPT_RESOLVE — this closes the DNS-rebinding gap (a second, separate
     * lookup at connect time could resolve to a different, private address).
     * Returns null only when the host is genuinely unresolvable, in which case
     * the HTTP client's own connection attempt will surface the failure.
     */
    private function resolveAndGuard(string $host): ?string
    {
        if (filter_var($host, FILTER_VALIDATE_IP)) {
            $this->guardIp($host, $host);

            return $host;
        }

        $records = @dns_get_record($host, DNS_A + DNS_AAAA);

        if (empty($records)) {
            return null;
        }

        $resolvedIp = null;
        foreach ($records as $record) {
            $ip = $record['ip'] ?? $record['ipv6'] ?? null;
            if ($ip === null) {
                continue;
            }
            $this->guardIp($ip, $host);
            $resolvedIp ??= $ip;
        }

        return $resolvedIp;
    }

    private function guardIp(string $ip, string $host): void
    {
        if (! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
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
