<?php

namespace App\Services;

use Closure;
use RuntimeException;

/**
 * The server-side copy of the masking rules the frontend applies before it saves a shared copy of a
 * request or response — endpoint History, a saved Example, a Workflow run's History record — which
 * every project member can read (HIST-MASK, HIST-MASK-REQ, UX-workflow-secrets-in-run-history). Used by
 * the one-off backfill that masks rows saved before those rules shipped (HIST-MASK B).
 *
 * Each public method ports the function of the same name in `frontend/src/lib/scenarioRunRedaction.ts`,
 * `frontend/src/lib/headerDedupe.ts` or `frontend/src/lib/maskImportedExample.ts`.
 * `tests/Fixtures/shared-copy-redaction.json` holds the cases both test suites run against their own
 * copy, so the two can't drift: change a rule on one side and the fixture, and the other side's suite
 * fails until it matches.
 *
 * JavaScript measures and compares strings in UTF-16 code units and its regexes are Unicode-aware; the
 * helpers below (`jsLength`, `jsTrim`, `jsLowerCase`, `encodeUriComponent`) reproduce what the rules rely on.
 *
 * One deliberate difference: where the frontend falls back to a plainer pass when a regex fails, this
 * throws (`RuntimeException`), so the backfill stops instead of leaving a row unmasked without a word.
 * The repeats are possessive (`*+`), which matches the same text (each piece excludes what follows it)
 * without PCRE backtracking state, so a long body with many escapes doesn't exhaust the JIT stack.
 */
final class SharedCopyRedactor
{
    public const REDACTED = '[redacted]';

    /** A secret shorter than this is still redacted where it is stored as a variable, but not searched
     *  for inside bodies, URLs and assertion messages: masking every "42" would wreck them. */
    private const MIN_MASKED_VALUE_LENGTH = 6;

    private const SECRET_LIKE_KEY = '/token|secret|password|passwd|auth|key|credential/i';

    /** JSON body fields that hold a credential, matched by name ignoring case, `_` and `-`. */
    private const CREDENTIAL_BODY_FIELDS = [
        'accesstoken',
        'refreshtoken',
        'idtoken',
        'apikey',
        'clientsecret',
        'token',
        'password',
        'secret',
        'authtoken',
        'sessiontoken',
    ];

    /** Headers whose names contain `auth` or `credential` but hold no secret, kept as received. */
    private const NON_SECRET_RESPONSE_HEADERS = [
        'www-authenticate',
        'proxy-authenticate',
        'access-control-allow-credentials',
        'x-oauth-scopes',
        'x-accepted-oauth-scopes',
    ];

    /** A JSON string literal, unrolled so a literal of several MB doesn't backtrack per character. */
    private const JSON_STRING_LITERAL_RE = '/"[^"\\\\]*+(?:\\\\.[^"\\\\]*+)*+"/';

    /** A `"key": "value"` pair whose value is a string. */
    private const CREDENTIAL_FIELD_RE = '/"([^"\\\\]*+(?:\\\\.[^"\\\\]*+)*+)"\s*+:\s*+("[^"\\\\]*+(?:\\\\.[^"\\\\]*+)*+")/';

    /** PCRE's default step limit (1,000,000) is reached by one JSON string holding about a million
     *  escapes; with possessive repeats the work grows linearly, so a body of several MB fits here. */
    private const BACKTRACK_LIMIT = 100_000_000;

    private const JSON_FLAGS = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS;

    /** Whether a variable name (or a JSON path) looks like it holds a credential. */
    public static function looksSecretLike(string $key): bool
    {
        return self::checked(preg_match(self::SECRET_LIKE_KEY, $key)) === 1;
    }

    /** A response body's credential field: `access_token`, `password`, `client_secret`… */
    public static function isCredentialField(string $key): bool
    {
        return in_array(self::fieldName($key), self::CREDENTIAL_BODY_FIELDS, true);
    }

    /** A sent request body's credential field: the response rule plus any name that contains
     *  `password`, `passwd` or `secret`, is `pwd`, or ends in `token`, `apikey` or `privatekey`. */
    public static function isRequestCredentialField(string $key): bool
    {
        $name = self::fieldName($key);

        return in_array($name, self::CREDENTIAL_BODY_FIELDS, true)
            || self::checked(preg_match('/password|passwd|secret/', $name)) === 1
            || $name === 'pwd'
            || self::checked(preg_match('/(?:token|apikey|privatekey)\z/', $name)) === 1;
    }

    /** Whether a query param's name says it holds a credential: a credential field's name or one of the
     *  query-only names (`key`, `auth`, `…access_key`). Narrower than `looksSecretLike`, so `keyword` and
     *  `author` stay. Every bracket part is judged too (`filter[token]`, `token[]`, `key[0]`). */
    private static function isCredentialQueryParam(string $name): bool
    {
        $name = rawurldecode($name);
        $segments = preg_split('/[\[\]]/', $name, -1, PREG_SPLIT_NO_EMPTY) ?: [];

        foreach ([$name, ...$segments] as $part) {
            if (self::isRequestCredentialField($part)
                || self::checked(preg_match('/^(?:key|auth|authorization)\z|(?:accesskey|subscriptionkey|sessionkey|authkey|appkey|applicationkey|consumerkey|signingkey|clientkey|credentials?)\z/', self::fieldName($part))) === 1) {
                return true;
            }
        }

        return false;
    }

    /**
     * A response body as it may be stored where every project member can read it: the value of every
     * credential field in it and every value in `$sentValues`, wherever the body holds them.
     *
     * @param  list<string>  $sentValues
     */
    public static function redactSharedResponseBody(string $body, array $sentValues): string
    {
        self::raiseBacktrackLimit();
        $values = self::maskableValues([...$sentValues, ...self::credentialFieldValues($body)]);

        return $values === [] ? $body : self::maskBody($body, $values);
    }

    /**
     * A sent request body as it may be stored where every project member can read it: each credential
     * field's string value (JSON or form-encoded) becomes `[redacted]` where it stands, whatever its
     * length, and `$secretValues` plus the body's response-rule credential values are masked wherever
     * the body holds them.
     *
     * @param  list<string>  $secretValues
     */
    public static function redactSharedRequestBody(?string $body, array $secretValues): ?string
    {
        self::raiseBacktrackLimit();
        if ($body === null || $body === '') {
            return $body;
        }
        $fieldsMasked = self::maskCredentialFields($body);
        $values = self::maskableValues([...$secretValues, ...self::credentialFieldValues($body)]);
        if ($values === []) {
            return $fieldsMasked;
        }
        if (! self::isJson($body) && self::looksUrlencoded($body)) {
            return self::maskUrl($fieldsMasked, $values);
        }

        return self::maskBody($fieldsMasked, $values);
    }

    /**
     * A response's headers as they may be stored where every project member can read them:
     * `Authorization`, `Set-Cookie`, the `$credentialHeaders` and any header whose name looks like a
     * credential, except the non-secret auth headers (`WWW-Authenticate`…).
     *
     * @param  array<array-key, mixed>  $headers
     * @param  list<string>  $credentialHeaders
     * @return array<string, mixed>
     */
    public static function redactSharedResponseHeaders(array $headers, array $credentialHeaders): array
    {
        $masked = ['authorization', 'set-cookie'];
        foreach ($credentialHeaders as $name) {
            $masked[] = self::normalizeHeaderKey($name);
        }
        $result = [];
        foreach ($headers as $key => $value) {
            $key = (string) $key;
            $normalized = self::normalizeHeaderKey($key);
            $isCredential = in_array($normalized, $masked, true)
                || (self::looksSecretLike($key) && ! in_array($normalized, self::NON_SECRET_RESPONSE_HEADERS, true));
            $result[$key] = $isCredential ? self::REDACTED : $value;
        }

        return $result;
    }

    /**
     * A Workflow run as it is saved to History: a secret run variable (its name looks like a credential,
     * or it is in `$secretKeys`) is stored as `[redacted]`, and its value — with every `$sentValues`
     * entry and every credential field found in a response body — is masked inside each response body,
     * request URL, assertion message and other variable.
     *
     * @param  array<array-key, mixed>  $steps
     * @param  array<array-key, mixed>  $threadVariables
     * @param  list<string>  $secretKeys
     * @param  list<string>  $sentValues
     * @return array{steps: array<array-key, mixed>, threadVariables: array<string, mixed>}
     */
    public static function redactRunForHistory(array $steps, array $threadVariables, array $secretKeys, array $sentValues): array
    {
        self::raiseBacktrackLimit();
        $secrets = $sentValues;
        foreach ($threadVariables as $key => $value) {
            if (is_string($value) && self::isSecretThreadVariable((string) $key, $secretKeys)) {
                $secrets[] = $value;
            }
        }
        foreach ($steps as $step) {
            foreach (self::listAt($step, 'threads') as $thread) {
                $body = is_array($thread) ? ($thread['responseBody'] ?? null) : null;
                if (is_string($body) && $body !== '') {
                    array_push($secrets, ...self::credentialFieldValues($body));
                }
            }
        }
        $values = self::maskableValues($secrets);

        $variables = [];
        foreach ($threadVariables as $key => $value) {
            $key = (string) $key;
            $variables[$key] = match (true) {
                self::isSecretThreadVariable($key, $secretKeys) => self::REDACTED,
                is_string($value) => self::maskPlain($value, $values),
                default => $value,
            };
        }

        return [
            'steps' => array_map(fn (mixed $step) => is_array($step) ? self::maskStep($step, $values) : $step, $steps),
            'threadVariables' => $variables,
        ];
    }

    /**
     * The credential header names and query params an endpoint's effective auth injects: `Authorization`
     * for Bearer, Basic and OAuth 2.0; an API key's header or query param. `inherit` takes the project's
     * default auth.
     *
     * @param  array<string, mixed>|null  $authConfig
     * @param  array<string, mixed>|null  $projectDefaultAuthConfig
     * @return array{headers: list<string>, query: list<string>}
     */
    public static function authInjectionKeys(?string $authType, ?array $authConfig, ?string $projectDefaultAuthType, ?array $projectDefaultAuthConfig): array
    {
        $type = $authType === 'inherit' ? ($projectDefaultAuthType ?? 'none') : ($authType ?? 'none');
        if ($type === '' || $type === 'none' || $type === 'inherit') {
            return ['headers' => [], 'query' => []];
        }
        $config = ($authType === 'inherit' ? $projectDefaultAuthConfig : $authConfig) ?? [];

        return match ($type) {
            'bearer', 'basic', 'oauth2' => ['headers' => ['Authorization'], 'query' => []],
            'api_key' => ($config['keyLocation'] ?? null) === 'query'
                ? ['headers' => [], 'query' => [(string) ($config['keyParamName'] ?? 'api_key')]]
                : ['headers' => [(string) ($config['keyHeader'] ?? 'X-API-Key')], 'query' => []],
            default => ['headers' => [], 'query' => []],
        };
    }

    /**
     * A sent request's URL and headers as they may be stored where every project member can read them:
     * the headers get the response header rule plus `Cookie` (`Authorization`, `Cookie`, the
     * `$credentialKeys` headers and any credential-named header), and each `$credentialKeys` query
     * param's value is masked anywhere after the path (`?`, `&` or `#` starts a pair).
     *
     * @param  array<array-key, mixed>  $headers
     * @param  array{headers: list<string>, query: list<string>}  $credentialKeys
     * @return array{url: string, headers: array<string, mixed>}
     */
    public static function redactSharedRequest(string $url, array $headers, array $credentialKeys): array
    {
        self::raiseBacktrackLimit();

        return [
            'url' => self::redactQueryParams($url, $credentialKeys['query']),
            'headers' => self::redactSharedResponseHeaders($headers, [...$credentialKeys['headers'], 'cookie']),
        ];
    }

    /**
     * A saved Example masked as a Postman import stores one today (and as the export writes one): credential
     * headers, credential body fields, credential-named query params and credential response headers, and
     * wherever the bodies echo a credential the request sent. A value that is only a `{{variable}}` reference
     * stays. Takes and returns the stored column names; the two JSON bodies are JSON text, edited in place so
     * their numbers and empty objects survive. A column with nothing to mask comes back as it was given.
     *
     * One difference from the frontend: a URL holding a second `?` keeps what follows it.
     *
     * `$isSecretParam` judges a query param by its name. The default is the import's rule
     * (`isCredentialQueryParam`); the one-off clean-up passes its own.
     *
     * @param  array{request_url: ?string, request_headers: ?array<array-key, mixed>, request_query_params: ?array<array-key, mixed>, request_body: ?string, response_headers: ?array<array-key, mixed>, response_body: ?string, response_body_text: ?string}  $example
     * @param  (Closure(string): bool)|null  $isSecretParam
     * @return array{request_url: ?string, request_headers: ?array<array-key, mixed>, request_query_params: ?array<array-key, mixed>, request_body: ?string, response_headers: ?array<array-key, mixed>, response_body: ?string, response_body_text: ?string}
     */
    public static function maskedExamplePayload(array $example, ?Closure $isSecretParam = null): array
    {
        self::raiseBacktrackLimit();
        $isSecretParam ??= self::isCredentialQueryParam(...);
        $url = $example['request_url'];
        $headers = $example['request_headers'];
        $params = $example['request_query_params'];
        $secretPairs = array_values(array_filter(self::queryPairs($url), fn (array $pair) => $isSecretParam($pair[0])));
        $credentialKeys = ['headers' => [], 'query' => array_column($secretPairs, 0)];
        $shared = self::redactSharedRequest($url ?? '', $headers ?? [], $credentialKeys);

        $secrets = [
            ...self::sentCredentialValues($url ?? '', $headers ?? [], $credentialKeys),
            ...array_column($secretPairs, 1),
        ];
        $maskedParams = [];
        foreach ($params ?? [] as $key => $value) {
            $secret = $isSecretParam((string) $key);
            if ($secret && is_string($value)) {
                $secrets[] = $value;
            }
            $maskedParams[$key] = $secret ? self::REDACTED : $value;
        }

        $requestBody = $example['request_body'];
        $responseHeaders = $example['response_headers'];
        $responseBody = $example['response_body'];
        $text = $example['response_body_text'];

        return [
            'request_url' => $url === null ? null : self::keepUrlReferences($url, $shared['url']),
            'request_headers' => $headers === null ? null : self::keepReferences($headers, $shared['headers']),
            'request_query_params' => $params === null ? null : self::keepReferences($params, $maskedParams),
            'request_body' => $requestBody === null ? null : self::keepBodyReferences($requestBody, (string) self::redactSharedRequestBody($requestBody, $secrets)),
            'response_headers' => $responseHeaders === null ? null : self::keepReferences($responseHeaders, self::redactSharedResponseHeaders($responseHeaders, [])),
            'response_body' => $responseBody === null ? null : self::keepBodyReferences($responseBody, self::redactSharedResponseBody($responseBody, $secrets)),
            'response_body_text' => $text === null ? null : self::redactSharedResponseBody($text, $secrets),
        ];
    }

    /**
     * The credential values a request carried, so a body that echoes one is masked too: its `Authorization`
     * and other credential headers (with what follows a scheme word) and its credential query params.
     *
     * @param  array<array-key, mixed>  $headers
     * @param  array{headers: list<string>, query: list<string>}  $credentialKeys
     * @return list<string>
     */
    private static function sentCredentialValues(string $url, array $headers, array $credentialKeys): array
    {
        $named = ['authorization', ...array_map(self::normalizeHeaderKey(...), $credentialKeys['headers'])];
        $masked = self::redactSharedResponseHeaders($headers, [...$credentialKeys['headers'], 'cookie']);
        $values = [];
        foreach ($headers as $name => $value) {
            $name = (string) $name;
            if (! is_string($value) || $value === '') {
                continue;
            }
            if (! in_array(self::normalizeHeaderKey($name), $named, true) && ($value === self::REDACTED || $masked[$name] !== self::REDACTED)) {
                continue;
            }
            $values[] = $value;
            if (self::checked(preg_match('/^\S+\s+(\S.*)\z/u', $value, $afterScheme)) === 1) {
                $values[] = $afterScheme[1];
            }
        }

        // As `new URL(url).searchParams`: only an absolute URL has them, decoded.
        if (self::checked(preg_match('/^[a-z][a-z0-9+.-]*+:[^?#]*+\?([^#]*+)/i', $url, $query)) === 1) {
            foreach ($credentialKeys['query'] as $wanted) {
                foreach (explode('&', $query[1]) as $pair) {
                    [$key, $value] = [...explode('=', $pair, 2), ''];
                    if (urldecode($key) === $wanted) {
                        $values[] = urldecode($value);
                        break;
                    }
                }
            }
        }

        return $values;
    }

    /**
     * The query-string pairs of a URL, which may be relative or start with a `{{variable}}`.
     *
     * @return list<array{string, string}>
     */
    private static function queryPairs(?string $url): array
    {
        $query = explode('#', explode('?', $url ?? '')[1] ?? '', 2)[0];
        $pairs = [];
        foreach (explode('&', $query) as $pair) {
            if ($pair !== '') {
                [$key, $value] = [...explode('=', $pair, 2), ''];
                $pairs[] = [$key, $value];
            }
        }

        return $pairs;
    }

    /** A `{{variable}}` reference with at most a scheme word before it: it holds no secret. */
    private static function isReferenceOnly(string $value): bool
    {
        if (! str_contains($value, '{{')) {
            return false;
        }
        $rest = (string) self::checked(preg_replace('/\{\{[^{}]*+\}\}/', '', $value));

        return self::checked(preg_match('/^(?:[A-Za-z][A-Za-z0-9_-]*\s+)?\z/u', $rest)) === 1;
    }

    /** `$masked` with every `[redacted]` leaf that was a variable reference in `$original` put back. */
    private static function keepReferences(mixed $original, mixed $masked): mixed
    {
        if (is_string($original) && is_string($masked)) {
            return str_contains($masked, self::REDACTED) && self::isReferenceOnly($original) ? $original : $masked;
        }
        if (is_array($original) && is_array($masked)) {
            foreach ($masked as $key => $value) {
                $masked[$key] = self::keepReferences($original[$key] ?? null, $value);
            }
        }

        return $masked;
    }

    /** `keepReferences` for a JSON body held as text. Masking swaps one string literal for another, so the
     *  two texts' literals pair up in order, and putting a reference back leaves every other byte alone:
     *  decoding and re-encoding would round an integer above 2^63. */
    private static function keepBodyReferences(string $original, string $masked): string
    {
        if ($masked === $original || ! self::isJson($masked)) {
            return $masked;
        }
        self::checked(preg_match_all(self::JSON_STRING_LITERAL_RE, $original, $before));
        $index = 0;

        return self::checked(preg_replace_callback(self::JSON_STRING_LITERAL_RE, function (array $match) use ($before, &$index): string {
            $source = $before[0][$index++];
            $wasReference = str_contains((string) self::decodeLiteral($match[0]), self::REDACTED)
                && self::isReferenceOnly((string) self::decodeLiteral($source));

            return $wasReference ? $source : $match[0];
        }, $masked));
    }

    /** `$masked` URL with each query value that was only a `{{variable}}` reference put back. */
    private static function keepUrlReferences(string $original, string $masked): string
    {
        [$originalHead, $originalQuery] = [...explode('?', $original, 2), null];
        [$maskedHead, $maskedQuery] = [...explode('?', $masked, 2), null];
        if ($originalQuery === null || $maskedQuery === null || $originalHead !== $maskedHead) {
            return $masked;
        }
        $originalPairs = explode('&', $originalQuery);
        $maskedPairs = explode('&', $maskedQuery);
        if (count($originalPairs) !== count($maskedPairs)) {
            return $masked;
        }
        foreach ($maskedPairs as $index => $pair) {
            $eq = strpos($originalPairs[$index], '=');
            if ($eq !== false && str_contains($pair, self::REDACTED) && self::isReferenceOnly(substr($originalPairs[$index], $eq + 1))) {
                $maskedPairs[$index] = $originalPairs[$index];
            }
        }

        return $maskedHead.'?'.implode('&', $maskedPairs);
    }

    /** @param  list<string>  $keys */
    private static function redactQueryParams(string $url, array $keys): string
    {
        if ($keys === []) {
            return $url;
        }
        $start = strcspn($url, '?#');
        if ($start === strlen($url)) {
            return $url;
        }
        $tail = preg_replace_callback('/([?&#])([^=&?#]++)=([^&#]*+)/', function (array $match) use ($keys): string {
            $key = $match[2];
            $decoded = self::decodeUriComponent($key) ?? $key;

            return in_array($key, $keys, true) || in_array($decoded, $keys, true)
                ? $match[1].$key.'='.self::REDACTED
                : $match[0];
        }, substr($url, $start));

        return substr($url, 0, $start).self::checked($tail);
    }

    private static function raiseBacktrackLimit(): void
    {
        if ((int) ini_get('pcre.backtrack_limit') < self::BACKTRACK_LIMIT) {
            ini_set('pcre.backtrack_limit', (string) self::BACKTRACK_LIMIT);
        }
    }

    /**
     * A preg result, or a `RuntimeException` when the regex failed (`null` or `false`).
     *
     * @template T
     *
     * @param  T  $result
     * @return T
     */
    private static function checked(mixed $result): mixed
    {
        if ($result === null || $result === false) {
            throw new RuntimeException('Shared-copy masking failed: '.preg_last_error_msg());
        }

        return $result;
    }

    /** @param  list<string>  $secretKeys */
    private static function isSecretThreadVariable(string $key, array $secretKeys): bool
    {
        return self::looksSecretLike($key) || in_array($key, $secretKeys, true);
    }

    /**
     * @param  array<array-key, mixed>  $step
     * @param  list<string>  $values
     * @return array<array-key, mixed>
     */
    private static function maskStep(array $step, array $values): array
    {
        if ($values === []) {
            return $step;
        }
        if (is_array($step['request'] ?? null) && is_string($step['request']['url'] ?? null)) {
            $step['request']['url'] = self::maskUrl($step['request']['url'], $values);
        }
        if (is_array($step['threads'] ?? null)) {
            foreach ($step['threads'] as $index => $thread) {
                if (is_array($thread) && is_string($thread['responseBody'] ?? null)) {
                    $step['threads'][$index]['responseBody'] = self::maskBody($thread['responseBody'], $values);
                }
            }
        }
        if (is_array($step['assertionResults'] ?? null)) {
            $results = $step['assertionResults'];
            if (is_array($results['perThread'] ?? null)) {
                foreach ($results['perThread'] as $index => $threadResults) {
                    if (is_array($threadResults)) {
                        $results['perThread'][$index] = self::maskLabels($threadResults, $values);
                    }
                }
            }
            if (is_array($results['batch'] ?? null)) {
                $results['batch'] = self::maskLabels($results['batch'], $values);
            }
            $step['assertionResults'] = $results;
        }

        return $step;
    }

    /**
     * @param  array<array-key, mixed>  $results
     * @param  list<string>  $values
     * @return array<array-key, mixed>
     */
    private static function maskLabels(array $results, array $values): array
    {
        foreach ($results as $index => $result) {
            if (is_array($result) && is_string($result['label'] ?? null)) {
                $results[$index]['label'] = self::maskPlain($result['label'], $values);
            }
        }

        return $results;
    }

    /** @return array<array-key, mixed> */
    private static function listAt(mixed $value, string $key): array
    {
        return is_array($value) && is_array($value[$key] ?? null) ? $value[$key] : [];
    }

    private static function fieldName(string $key): string
    {
        return str_replace(['_', '-'], '', self::jsLowerCase($key));
    }

    private static function normalizeHeaderKey(string $key): string
    {
        return self::jsLowerCase(self::jsTrim($key));
    }

    /**
     * Distinct values long enough to search for, longest first, so a value that contains a shorter
     * secret is masked whole.
     *
     * @param  list<string>  $values
     * @return list<string>
     */
    private static function maskableValues(array $values): array
    {
        $unique = array_values(array_unique($values, SORT_STRING));
        $long = array_values(array_filter($unique, fn (string $value) => self::jsLength($value) >= self::MIN_MASKED_VALUE_LENGTH));
        usort($long, fn (string $a, string $b) => self::jsLength($b) <=> self::jsLength($a));

        return $long;
    }

    /** @param  list<string>  $values */
    private static function maskPlain(string $text, array $values): string
    {
        foreach ($values as $value) {
            $text = str_replace($value, self::REDACTED, $text);
        }

        return $text;
    }

    /** A JSON string literal's string value, or null when it isn't one. */
    private static function decodeLiteral(string $literal): ?string
    {
        $decoded = json_decode($literal);

        return json_last_error() === JSON_ERROR_NONE && is_string($decoded) ? $decoded : null;
    }

    /**
     * The string values of credential fields anywhere in a body, found by scanning its `"key": "value"`
     * pairs — so a body cut off at the size cap or NDJSON, which a JSON parser rejects, is covered too.
     *
     * @return list<string>
     */
    private static function credentialFieldValues(string $body): array
    {
        self::checked(preg_match_all(self::CREDENTIAL_FIELD_RE, $body, $matches, PREG_SET_ORDER));
        $values = [];
        foreach ($matches as $match) {
            $key = self::decodeLiteral('"'.$match[1].'"');
            $value = self::decodeLiteral($match[2]);
            if ($key !== null && $value !== null && self::isCredentialField($key)) {
                $values[] = $value;
            }
        }

        return $values;
    }

    private static function isJson(string $body): bool
    {
        return json_validate($body, 1_000_000);
    }

    /**
     * Masks secrets one JSON string literal at a time: each literal is decoded, so any escaping the
     * server chose (`\/`, `+`) is matched, and only a literal holding a secret is re-encoded. A
     * key is never masked. Any body that isn't valid JSON also gets a plain-text pass.
     *
     * @param  list<string>  $values
     */
    private static function maskBody(string $body, array $values): string
    {
        $scanned = preg_replace_callback(
            self::JSON_STRING_LITERAL_RE,
            function (array $match) use ($body, $values): string {
                [$literal, $offset] = $match[0];
                if (self::checked(preg_match('/^\s*+:/', substr($body, $offset + strlen($literal), 64))) === 1) {
                    return $literal;
                }
                $decoded = self::decodeLiteral($literal);
                if ($decoded === null) {
                    return $literal;
                }
                $masked = self::maskPlain($decoded, $values);
                if ($masked === $decoded) {
                    return $literal;
                }
                $encoded = json_encode($masked, self::JSON_FLAGS);

                return $encoded === false ? $literal : $encoded;
            },
            $body,
            -1,
            $count,
            PREG_OFFSET_CAPTURE,
        );

        return self::isJson($body) ? self::checked($scanned) : self::maskPlain(self::checked($scanned), $values);
    }

    /**
     * A URL (or form body) holds a secret as typed or percent-encoded (`+` as `%2B`).
     *
     * @param  list<string>  $values
     */
    private static function maskUrl(string $url, array $values): string
    {
        $spellings = [];
        foreach ($values as $value) {
            $spellings[] = $value;
            $spellings[] = self::encodeUriComponent($value);
        }

        return self::maskPlain($url, array_values(array_unique($spellings, SORT_STRING)));
    }

    /** Whether a body that isn't JSON reads as `a=b&c=d` pairs. */
    private static function looksUrlencoded(string $body): bool
    {
        return self::checked(preg_match('/^\s*+[\[{]/', $body)) !== 1
            && self::checked(preg_match('/^[^=&\s]++=[^&]*+(?:&[^=&\s]++=[^&]*+)*+&?\z/', self::jsTrim($body))) === 1;
    }

    /** Every credential field's string value replaced by `[redacted]` where it stands, whatever its length. */
    private static function maskCredentialFields(string $body): string
    {
        if (! self::isJson($body) && self::looksUrlencoded($body)) {
            return implode('&', array_map(function (string $pair): string {
                $eq = strpos($pair, '=');
                if ($eq === false || $eq === strlen($pair) - 1) {
                    return $pair;
                }
                $rawKey = substr($pair, 0, $eq);
                $key = self::decodeUriComponent(str_replace('+', ' ', $rawKey)) ?? $rawKey;

                return self::isRequestCredentialField($key) ? $rawKey.'='.self::REDACTED : $pair;
            }, explode('&', $body)));
        }

        $masked = preg_replace_callback(self::CREDENTIAL_FIELD_RE, function (array $match): string {
            $key = self::decodeLiteral('"'.$match[1].'"');
            $value = self::decodeLiteral($match[2]);
            if ($key === null || $value === null || $value === '' || ! self::isRequestCredentialField($key)) {
                return $match[0];
            }

            return substr($match[0], 0, strlen($match[0]) - strlen($match[2])).'"'.self::REDACTED.'"';
        }, $body);

        return self::checked($masked);
    }

    /** JavaScript's `String.length`: UTF-16 code units. */
    private static function jsLength(string $value): int
    {
        return intdiv(strlen((string) mb_convert_encoding($value, 'UTF-16LE', 'UTF-8')), 2);
    }

    private static function jsLowerCase(string $value): string
    {
        return mb_strtolower($value, 'UTF-8');
    }

    /** JavaScript's `String.trim` for the whitespace a header name or form body can hold. */
    private static function jsTrim(string $value): string
    {
        return trim($value, " \t\n\r\v\f");
    }

    /** JavaScript's `encodeURIComponent`, which leaves `!'()*` alone where `rawurlencode` encodes them. */
    private static function encodeUriComponent(string $value): string
    {
        return strtr(rawurlencode($value), ['%21' => '!', '%27' => "'", '%28' => '(', '%29' => ')', '%2A' => '*']);
    }

    /** JavaScript's `decodeURIComponent`, with null where it would throw (a malformed `%` sequence). */
    private static function decodeUriComponent(string $value): ?string
    {
        if (self::checked(preg_match('/%(?![0-9a-fA-F]{2})/', $value)) === 1) {
            return null;
        }
        $decoded = rawurldecode($value);

        return mb_check_encoding($decoded, 'UTF-8') ? $decoded : null;
    }
}
