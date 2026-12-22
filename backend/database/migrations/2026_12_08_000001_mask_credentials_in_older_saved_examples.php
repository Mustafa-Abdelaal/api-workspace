<?php

use App\Services\SharedCopyRedactor;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * UX-legacy-example-credentials-cleanup, approved by the owner on 2026-12-07: a plain Postman import stored
 * Examples with their credentials in clear until 2026-11-16, after the HIST-MASK B backfill had run. Every
 * project member can read them. This masks them with the rules a new import uses
 * (`SharedCopyRedactor::maskedExamplePayload`): secret values become `[redacted]`, `{{variable}}` references
 * and the Examples themselves stay. One rule is narrower than the import's, because nothing here can be
 * undone: a query param is a credential only when its name is a credential field's (`api_key`,
 * `access_token`, `password`…) or the one the endpoint's auth injects. The import additionally masks
 * `key`, `auth` and `…access_key` names.
 *
 * Only Examples created before the import began masking are checked, and not the "From contract" ones sync
 * generates from the spec's samples. Masked rows come out unchanged, so running it again writes nothing; only a changed column
 * is written, without touching `updated_at`. Rows are read one at a time (bodies can be several MB), and a
 * masking failure stops the migration instead of skipping a row.
 *
 * Irreversible by design: the plain-text values are gone for good, which is the point.
 */
return new class extends Migration
{
    private const ID_CHUNK = 500;

    /** The day after the import began masking. */
    private const IMPORT_MASKS_SINCE = '2026-11-17';

    private const MAP_COLUMNS = ['request_headers', 'request_query_params', 'response_headers'];

    public function up(): void
    {
        DB::table('endpoint_examples')
            ->select('id')
            ->where('generated', false)
            ->where('created_at', '<', self::IMPORT_MASKS_SINCE)
            ->chunkById(self::ID_CHUNK, function ($chunk) {
                foreach ($chunk as $idRow) {
                    $this->maskExample($idRow->id);
                }
            });
    }

    public function down(): void
    {
        // Nothing to restore: the masked values were never kept.
    }

    private function maskExample(string $id): void
    {
        $row = DB::table('endpoint_examples')->where('id', $id)->first();
        if ($row === null) {
            return;
        }

        $stored = [
            'request_url' => $row->request_url,
            'request_headers' => $this->decodeMap($row->request_headers),
            'request_query_params' => $this->decodeMap($row->request_query_params),
            'request_body' => $row->request_body,
            'response_headers' => $this->decodeMap($row->response_headers),
            'response_body' => $row->response_body,
            'response_body_text' => $row->response_body_text,
        ];

        $authParams = $this->authQueryParams($row->endpoint_id);
        $isSecretParam = function (string $name) use ($authParams): bool {
            $name = rawurldecode($name);

            return in_array($name, $authParams, true) || SharedCopyRedactor::isRequestCredentialField($name);
        };

        $changes = [];
        foreach (SharedCopyRedactor::maskedExamplePayload($stored, $isSecretParam) as $column => $value) {
            if ($value === $stored[$column]) {
                continue;
            }
            $changes[$column] = in_array($column, self::MAP_COLUMNS, true)
                ? json_encode((object) $value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR)
                : $value;
        }

        if ($changes !== []) {
            DB::table('endpoint_examples')->where('id', $id)->update($changes);
        }
    }

    /**
     * The API-key query params the endpoint's auth injects. A stored Example doesn't say which login sent it,
     * so an endpoint that inherits its auth gets those of every login in its project.
     *
     * @return list<string>
     */
    private function authQueryParams(string $endpointId): array
    {
        $endpoint = DB::table('endpoints')->where('id', $endpointId)->first(['project_id', 'auth_type', 'auth_config']);
        $auths = $endpoint->auth_type === 'inherit'
            ? DB::table('auth_logins')
                ->join('auth_areas', 'auth_areas.id', '=', 'auth_logins.auth_area_id')
                ->where('auth_areas.project_id', $endpoint->project_id)
                ->get(['auth_logins.auth_type', 'auth_logins.auth_config'])
                ->all()
            : [$endpoint];

        $params = [];
        foreach ($auths as $auth) {
            $keys = SharedCopyRedactor::authInjectionKeys($auth->auth_type, $this->decodeMap($auth->auth_config), null, null);
            array_push($params, ...$keys['query']);
        }

        return $params;
    }

    /**
     * A name-to-value column decoded, or null for an empty one or a list, which has no names to judge.
     *
     * @return array<array-key, mixed>|null
     */
    private function decodeMap(?string $json): ?array
    {
        $value = $json === null ? null : json_decode($json, true);

        return is_array($value) && $value !== [] && ! array_is_list($value) ? $value : null;
    }
};
