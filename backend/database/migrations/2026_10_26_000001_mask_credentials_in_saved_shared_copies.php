<?php

use App\Services\SharedCopyRedactor;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * HIST-MASK B, approved by the owner on 2026-10-26: masks the tokens and passwords that endpoint History,
 * saved Examples and Workflow run records kept in clear before the frontend began masking them: History's
 * `Authorization` header until 2026-08-18; an Example's `Authorization` and API key, and either one's API
 * key in the URL, until 2026-09-25; response bodies and headers until 2026-10-22; request bodies until
 * 2026-10-24; Workflow runs until 2026-10-21 (until now masked on screen only). Every member of a project
 * can read these rows, and a Postman export writes the Examples out. The rules are the ones new rows get
 * (`SharedCopyRedactor`, ported from the frontend), with the inputs a stored row still has:
 *
 * - History and Examples a person saved or imported (not the "From contract" ones sync generates from the
 *   spec's samples): request headers (`Authorization`, `Cookie`, the header the endpoint's auth injects
 *   and any credential-named header), the API-key query param the endpoint's auth injects in the URL (and
 *   an Example's query params), the request body's credential fields, and the response's credential
 *   headers and body fields.
 * - Workflow runs: credential-named run variables and their values wherever the run holds them, as the run
 *   history view already shows them.
 *
 * A stored row no longer has the variable values its Send resolved, so a secret sent in an ordinary field
 * or header name stays. Rows already masked come out unchanged, so every row is checked, and only a
 * changed one is written, without touching `updated_at`. Rows are read one at a time (bodies can be
 * several MB), and a masking failure stops the migration instead of skipping a row.
 *
 * Irreversible by design: the plain-text values are gone for good, which is the point.
 */
return new class extends Migration
{
    private const ID_CHUNK = 500;

    /** @var array<string, array{headers: list<string>, query: list<string>}> */
    private array $endpointKeys = [];

    public function up(): void
    {
        $this->loadEndpointKeys();
        $this->maskHistory();
        $this->maskExamples();
        $this->maskRuns();
    }

    public function down(): void
    {
        // Nothing to restore: the masked values were never kept.
    }

    /** The credential headers and query params each endpoint's effective auth injects today. */
    private function loadEndpointKeys(): void
    {
        $defaults = $this->projectDefaultAuth();
        DB::table('endpoints')
            ->select(['id', 'project_id', 'auth_type', 'auth_config'])
            ->orderBy('id')
            ->chunk(self::ID_CHUNK, function ($endpoints) use ($defaults) {
                foreach ($endpoints as $endpoint) {
                    $default = $defaults[$endpoint->project_id] ?? null;
                    $this->endpointKeys[$endpoint->id] = SharedCopyRedactor::authInjectionKeys(
                        $endpoint->auth_type,
                        $this->decodeMap($endpoint->auth_config),
                        $default?->default_auth_type,
                        $this->decodeMap($default?->default_auth_config),
                    );
                }
            });
    }

    /**
     * Each project's Default Auth: the project's own columns when this runs in order, or its *Default*
     * login when it runs after `2026_10_26_000002` moved them there (ADR 039 §10), as its test does.
     *
     * @return array<string, object>
     */
    private function projectDefaultAuth(): array
    {
        if (Schema::hasColumn('projects', 'default_auth_type')) {
            return DB::table('projects')->select(['id', 'default_auth_type', 'default_auth_config'])->get()->keyBy('id')->all();
        }

        return DB::table('auth_logins')
            ->join('auth_areas', 'auth_areas.id', '=', 'auth_logins.auth_area_id')
            ->where('auth_areas.is_default', true)
            ->select(['auth_areas.project_id', 'auth_logins.auth_type as default_auth_type', 'auth_logins.auth_config as default_auth_config'])
            ->orderBy('auth_logins.position')->orderBy('auth_logins.id')
            ->get()
            ->unique('project_id')
            ->keyBy('project_id')
            ->all();
    }

    private function maskHistory(): void
    {
        $this->eachRow('request_history_entries', null, function (object $row) {
            $keys = $this->keysFor($row->endpoint_id);

            return [
                'url' => $this->maskedUrl($row->url, $keys),
                'request_headers' => $this->maskedHeaders($row->request_headers, [...$keys['headers'], 'cookie']),
                'request_body' => $this->maskedRequestBody($row->request_body),
                'response_headers' => $this->maskedHeaders($row->response_headers, []),
                'response_body' => $this->maskedResponseBody($row->response_body),
            ];
        });
    }

    private function maskExamples(): void
    {
        $this->eachRow('endpoint_examples', fn ($query) => $query->where('generated', false), function (object $row) {
            $keys = $this->keysFor($row->endpoint_id);

            return [
                'request_url' => $this->maskedUrl($row->request_url, $keys),
                'request_headers' => $this->maskedHeaders($row->request_headers, [...$keys['headers'], 'cookie']),
                'request_query_params' => $this->maskedQueryParams($row->request_query_params, $keys['query']),
                'request_body' => $this->maskedRequestBody($row->request_body),
                'response_body' => $this->maskedResponseBody($row->response_body),
                'response_body_text' => $this->maskedResponseBody($row->response_body_text),
                'response_headers' => $this->maskedHeaders($row->response_headers, []),
            ];
        });
    }

    private function maskRuns(): void
    {
        $this->eachRow('scenario_runs', null, function (object $row) {
            $steps = is_string($row->steps) ? json_decode($row->steps, true) : null;
            $variables = is_string($row->thread_variables) ? json_decode($row->thread_variables, true) : [];
            if (! is_array($steps) || ! is_array($variables)) {
                return [];
            }
            $masked = SharedCopyRedactor::redactRunForHistory($steps, $variables, [], []);

            return [
                'steps' => $masked['steps'] === $steps ? null : $this->encode($masked['steps']),
                'thread_variables' => $masked['threadVariables'] === $variables ? null : $this->encode((object) $masked['threadVariables']),
            ];
        });
    }

    /**
     * Reads each row of `$table` on its own and writes the columns `$mask` returns a new value for.
     *
     * @param  (callable(Builder): mixed)|null  $scope
     * @param  callable(object): array<string, string|null>  $mask
     */
    private function eachRow(string $table, ?callable $scope, callable $mask): void
    {
        $ids = DB::table($table)->select('id');
        if ($scope !== null) {
            $scope($ids);
        }
        $ids->chunkById(self::ID_CHUNK, function ($chunk) use ($table, $mask) {
            foreach ($chunk as $idRow) {
                $row = DB::table($table)->where('id', $idRow->id)->first();
                if ($row === null) {
                    continue;
                }
                $changes = array_filter($mask($row), fn (?string $value) => $value !== null);
                if ($changes !== []) {
                    DB::table($table)->where('id', $row->id)->update($changes);
                }
            }
        });
    }

    /** @return array{headers: list<string>, query: list<string>} */
    private function keysFor(string $endpointId): array
    {
        return $this->endpointKeys[$endpointId] ?? ['headers' => [], 'query' => []];
    }

    /** @return array<string, mixed>|null */
    private function decodeMap(?string $json): ?array
    {
        $value = $json === null ? null : json_decode($json, true);

        return is_array($value) ? $value : null;
    }

    /**
     * The URL with the auth's API-key query param masked, or null when there is nothing to change.
     *
     * @param  array{headers: list<string>, query: list<string>}  $keys
     */
    private function maskedUrl(?string $url, array $keys): ?string
    {
        if ($url === null) {
            return null;
        }
        $masked = SharedCopyRedactor::redactSharedRequest($url, [], $keys)['url'];

        return $masked === $url ? null : $masked;
    }

    /**
     * An Example's query params with the auth's API-key param masked, or null when there is nothing to change.
     *
     * @param  list<string>  $keys
     */
    private function maskedQueryParams(?string $json, array $keys): ?string
    {
        $params = $this->decodeMap($json);
        if ($params === null || $params === [] || array_is_list($params) || $keys === []) {
            return null;
        }
        $masked = $params;
        foreach ($masked as $key => $value) {
            if (in_array((string) $key, $keys, true) && $value !== SharedCopyRedactor::REDACTED) {
                $masked[$key] = SharedCopyRedactor::REDACTED;
            }
        }

        return $masked === $params ? null : $this->encode((object) $masked);
    }

    /** The masked body, or null when there is nothing to change. */
    private function maskedRequestBody(?string $body): ?string
    {
        $masked = SharedCopyRedactor::redactSharedRequestBody($body, []);

        return $masked === $body ? null : $masked;
    }

    /** The masked body, or null when there is nothing to change. */
    private function maskedResponseBody(?string $body): ?string
    {
        if ($body === null) {
            return null;
        }
        $masked = SharedCopyRedactor::redactSharedResponseBody($body, []);

        return $masked === $body ? null : $masked;
    }

    /**
     * The headers with credential names masked (`Authorization`, `Set-Cookie`, credential-named ones and
     * `$credentialHeaders`) as JSON, or null when there is nothing to change.
     *
     * @param  list<string>  $credentialHeaders
     */
    private function maskedHeaders(?string $json, array $credentialHeaders): ?string
    {
        $headers = $this->decodeMap($json);
        if ($headers === null || $headers === [] || array_is_list($headers)) {
            return null;
        }
        $masked = SharedCopyRedactor::redactSharedResponseHeaders($headers, $credentialHeaders);

        return $masked === $headers ? null : $this->encode((object) $masked);
    }

    private function encode(mixed $value): string
    {
        return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);
    }
};
