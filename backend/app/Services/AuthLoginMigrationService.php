<?php

namespace App\Services;

use App\Models\AuthArea;
use App\Models\AuthLogin;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * The one-off copy of each project's Default Auth and Login Token Automation into a *Default* login
 * (ADR 039 §10), shared by the migration that runs it and `postboy:migrate-auth-logins --dry-run`,
 * which prints it. It reads the old storage with plain table queries: that storage has no model any
 * more, and a migration mustn't depend on models whose columns change later.
 *
 * One login setup now serves every environment (ADR 039 §2). Where environments set different
 * usernames or passwords, each differing one becomes an environment variable (`login_username`,
 * `login_password`, with a suffix if the key is taken) that the login references, so every
 * environment keeps logging in with its own account. Where they use different login endpoints or
 * token paths, the one most environments use wins and the plan names the project.
 */
class AuthLoginMigrationService extends BaseService
{
    /** The automation fields that, set, make an environment's config count as set up. */
    private const SETUP_FIELDS = ['login_endpoint_id', 'login_endpoint_detached_from', 'token_path', 'username', 'password'];

    public function __construct(private readonly AuthLogin $authLogin) {}

    public function getModel(): Model
    {
        return $this->authLogin;
    }

    /** Whether the old Default Auth columns and the Login Token Automation table still exist. */
    public function hasOldStorage(): bool
    {
        return Schema::hasTable('environment_auth_configs') && Schema::hasColumn('projects', 'default_auth_type');
    }

    /**
     * What the copy would write, per project; reads only the old storage and writes nothing.
     *
     * @return list<array<string, mixed>>
     */
    public function plan(): array
    {
        $projects = DB::table('projects')
            ->select(['id', 'name', 'default_auth_type', 'default_auth_config'])
            ->orderBy('created_at')->orderBy('id')
            ->get();
        $environments = DB::table('environments')
            ->leftJoin('users', 'users.id', '=', 'environments.owner_id')
            ->select(['environments.id', 'environments.project_id', 'environments.owner_id', 'environments.name', 'environments.created_at', 'users.name as owner_name'])
            ->orderByRaw('environments.owner_id is not null')->orderBy('environments.created_at')->orderBy('environments.id')
            ->get()
            ->groupBy('project_id');
        $configs = DB::table('environment_auth_configs')->get()->keyBy('environment_id');
        $endpoints = DB::table('endpoints')
            ->whereIn('id', $configs->pluck('login_endpoint_id')->filter()->unique()->values())
            ->select(['id', 'method', 'path', 'local_owner_id'])
            ->get()
            ->keyBy('id');
        $takenKeys = DB::table('environment_variables')
            ->join('environments', 'environments.id', '=', 'environment_variables.environment_id')
            ->select(['environments.project_id', 'environment_variables.key'])
            ->union(DB::table('project_variables')->select(['project_id', 'key']))
            ->get()
            ->groupBy('project_id');
        $environmentKeys = DB::table('environment_variables')
            ->select(['environment_id', 'key'])
            ->get()
            ->groupBy('environment_id')
            ->map(fn ($rows) => $rows->pluck('key')->map(fn ($key) => mb_strtolower((string) $key))->all());

        $plans = [];
        foreach ($projects as $project) {
            /** @var Collection<int, object> $projectEnvironments */
            $projectEnvironments = $environments->get($project->id, collect());
            $plans[] = $this->planProject(
                $project,
                $projectEnvironments,
                $configs,
                $endpoints,
                $takenKeys->get($project->id, collect())->pluck('key')->map(fn ($key) => mb_strtolower((string) $key))->all(),
                $environmentKeys->all(),
            );
        }

        return $plans;
    }

    /**
     * Writes each plan: the default area *Everything else*, its *Default* login, and the environment
     * variables the login's username or password now reference. Call inside a transaction.
     *
     * @param  list<array<string, mixed>>  $plans
     */
    public function apply(array $plans): void
    {
        $now = now();
        foreach ($plans as $plan) {
            $areaId = strtolower((string) Str::ulid());
            DB::table('auth_areas')->insert([
                'id' => $areaId,
                'project_id' => $plan['project_id'],
                'name' => AuthArea::DEFAULT_NAME,
                'position' => 0,
                'is_default' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            $login = $plan['login'];
            DB::table('auth_logins')->insert([
                ...$login,
                'id' => strtolower((string) Str::ulid()),
                'auth_area_id' => $areaId,
                'name' => AuthLogin::DEFAULT_NAME,
                'position' => 0,
                'auth_config' => $login['auth_config'] === null ? null : json_encode($login['auth_config']),
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            foreach ($plan['variables'] as $variable) {
                foreach ($variable['values'] as $value) {
                    DB::table('environment_variables')->insert([
                        'id' => strtolower((string) Str::ulid()),
                        'environment_id' => $value['environment_id'],
                        'key' => $variable['key'],
                        'value' => $value['value'],
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }
            }
        }
    }

    /**
     * The migration's `down()`: fills the recreated old storage back from each project's Default
     * login. Best effort: areas and other logins are lost, and a username or password the copy turned
     * into a variable comes back as that `{{variable}}` reference. Call inside a transaction.
     */
    public function restore(): void
    {
        $logins = DB::table('auth_logins')
            ->join('auth_areas', 'auth_areas.id', '=', 'auth_logins.auth_area_id')
            ->where('auth_areas.is_default', true)
            ->select(['auth_logins.*', 'auth_areas.project_id'])
            ->orderBy('auth_logins.position')->orderBy('auth_logins.id')
            ->get()
            ->unique('project_id');
        $now = now();
        foreach ($logins as $login) {
            DB::table('projects')->where('id', $login->project_id)->update([
                'default_auth_type' => $login->auth_type,
                'default_auth_config' => $login->auth_config,
            ]);
            if (! $this->isSetUp($login)) {
                continue;
            }
            foreach (DB::table('environments')->where('project_id', $login->project_id)->pluck('id') as $environmentId) {
                DB::table('environment_auth_configs')->insert([
                    'id' => strtolower((string) Str::ulid()),
                    'environment_id' => $environmentId,
                    'login_endpoint_id' => $login->login_endpoint_id,
                    'login_endpoint_detached_from' => $login->login_endpoint_detached_from,
                    'token_path' => $login->token_path,
                    'username' => $login->username,
                    'username_field' => $login->username_field,
                    'password' => $login->password,
                    'password_field' => $login->password_field,
                    'token_variable_key' => $login->token_variable_key,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }

    /**
     * One project's copy. A member's local environment is private, so it never decides what the shared
     * login holds: its login endpoint, token path and field names count only where a shared
     * environment uses the same ones, and its username and password reach the login only as variables
     * kept in its own environment. A username or password is a literal on the login only when every
     * shared environment had automation and every environment with automation used that value;
     * otherwise it becomes a variable set only where automation was, so an environment that never
     * logged in doesn't start logging in with another environment's account.
     *
     * @param  Collection<int, object>  $environments  The project's environments, shared ones first, oldest first.
     * @param  Collection<array-key, \stdClass>  $configs  Every Login Token Automation row, by environment.
     * @param  Collection<array-key, \stdClass>  $endpoints  The login endpoints those rows name, by id.
     * @param  list<string>  $takenKeys  Lower-cased variable keys the project already uses.
     * @param  array<array-key, list<string>>  $environmentKeys  Lower-cased variable keys each environment sets, by environment.
     * @return array<string, mixed>
     */
    private function planProject(object $project, Collection $environments, Collection $configs, Collection $endpoints, array $takenKeys, array $environmentKeys): array
    {
        $setUp = [];
        $notSetUp = [];
        foreach ($environments as $environment) {
            $config = $configs->get($environment->id);
            if ($config !== null && $this->isSetUp($config)) {
                $setUp[] = ['environment' => $environment, 'config' => $config];
            } else {
                $notSetUp[] = $environment;
            }
        }
        $shared = array_values(array_filter($setUp, fn ($row) => $row['environment']->owner_id === null));
        $local = array_values(array_filter($setUp, fn ($row) => $row['environment']->owner_id !== null));

        $notes = [];
        $disagreements = [];
        $kept = [];
        $label = fn ($id) => (string) $this->endpointLabel($endpoints->get($id));
        $defaults = ['username_field' => 'username', 'password_field' => 'password', 'token_variable_key' => AuthLogin::DEFAULT_TOKEN_VARIABLE_KEY];
        foreach ([
            'login_endpoint_id' => ['login endpoint', $label],
            'token_path' => ['token path', fn ($value) => (string) $value],
            'username_field' => ['username field name', fn ($value) => (string) $value],
            'password_field' => ['password field name', fn ($value) => (string) $value],
            'token_variable_key' => ['token variable', fn ($value) => (string) $value],
        ] as $field => [$name, $describe]) {
            $sharedValues = array_map(fn ($row) => $row['config']->{$field}, $shared);
            $localValues = [];
            foreach ($local as $row) {
                $value = $row['config']->{$field};
                if ($this->filled($value) && in_array($value, $sharedValues, true)) {
                    $localValues[] = $value;
                } elseif ($this->filled($value) && $value !== ($defaults[$field] ?? null)) {
                    $notes[] = $this->environmentLabel($row['environment']).' used a '.$name.' no shared environment used ('.$describe($value).'), so the shared login doesn\'t take it';
                }
            }
            // A login is shared, so a member's private endpoint can't be its login endpoint.
            $votes = array_values(array_filter([...$sharedValues, ...$localValues], fn ($value) => $field !== 'login_endpoint_id'
                || $endpoints->get($value)?->local_owner_id === null));
            [$winner, $counts] = $this->mostCommon($votes);
            $kept[$field] = $winner;
            if (count($counts) > 1) {
                $disagreements[] = $name.': '.$this->describeVotes($counts, $describe).'; keeps '.$describe($winner);
            }
        }
        $detachedFrom = null;
        if ($kept['login_endpoint_id'] === null) {
            $detachedFrom = collect($shared)->pluck('config.login_endpoint_detached_from')->filter()->first();
        }

        $login = [
            'auth_type' => $this->filled($project->default_auth_type) ? $project->default_auth_type : 'none',
            'auth_config' => $this->decodeMap($project->default_auth_config),
            'login_endpoint_id' => $kept['login_endpoint_id'],
            'login_endpoint_detached_from' => $detachedFrom,
            'token_path' => $kept['token_path'],
            'username' => null,
            'password' => null,
            'username_field' => $kept['username_field'] ?? 'username',
            'password_field' => $kept['password_field'] ?? 'password',
            // Field names and the token variable come from rows with automation only: a row nobody filled
            // in still carries the pre-2026-08-17 `access_token` default, and the Default login keeps `token`.
            'token_variable_key' => $kept['token_variable_key'] ?? AuthLogin::DEFAULT_TOKEN_VARIABLE_KEY,
        ];

        $everySharedSetUp = $shared !== [] && count($shared) === count(array_filter($environments->all(), fn ($environment) => $environment->owner_id === null));
        $variables = [];
        foreach (['username', 'password'] as $field) {
            $values = array_map(fn ($row) => $this->filled($row['config']->{$field}) ? (string) $row['config']->{$field} : null, $setUp);
            if (array_filter($values, fn ($value) => $value !== null) === []) {
                continue;
            }
            $same = count(array_unique(array_map('strval', $values))) === 1;
            if ($same && $everySharedSetUp) {
                $login[$field] = $values[0];

                continue;
            }
            // The same `{{reference}}` in every shared environment (or, with none set up, everywhere) still
            // resolves per environment, so it stays on the login: a variable holding it would be sent as its
            // own text, and a personal override of it would stop counting as your own login. A local
            // environment that used something else gets its value under that reference's key, kept in its
            // own environment, unless it already sets that key.
            $sharedValues = array_map(fn ($row) => $this->filled($row['config']->{$field}) ? (string) $row['config']->{$field} : null, $shared);
            $reference = $shared === []
                ? ($same && $this->isReference($values[0]) ? $values[0] : null)
                : (count(array_unique(array_map('strval', $sharedValues))) === 1 && $this->isReference($sharedValues[0]) ? $sharedValues[0] : null);
            if ($reference !== null) {
                $login[$field] = $reference;
                $referenceKey = trim(substr($reference, 2, -2));
                $localValues = [];
                foreach ($local as $row) {
                    $value = $this->filled($row['config']->{$field}) ? (string) $row['config']->{$field} : null;
                    if ($value === $reference) {
                        continue;
                    }
                    $label = $this->environmentLabel($row['environment']);
                    if ($value === null) {
                        $notes[] = $label.' had no '.$field.'; it now sends '.$reference.' like the shared environments';
                    } elseif (in_array(mb_strtolower($referenceKey), $environmentKeys[$row['environment']->id] ?? [], true)) {
                        $notes[] = $label.'\'s '.$field.' ('.$value.') isn\'t kept: it already sets '.$reference.', which the login now sends';
                    } else {
                        $localValues[] = ['environment_id' => $row['environment']->id, 'environment_name' => $label, 'value' => $value];
                    }
                }
                if ($localValues !== []) {
                    $variables[] = ['key' => $referenceKey, 'field' => $field, 'values' => $localValues];
                }

                continue;
            }
            $key = $this->freeKey('login_'.$field, $takenKeys);
            $takenKeys[] = mb_strtolower($key);
            $login[$field] = '{{'.$key.'}}';
            foreach ($setUp as $i => $row) {
                if ($values[$i] !== null && str_contains($values[$i], '{{')) {
                    // Variables resolve once, so a reference stored in a variable is sent as its own text.
                    $notes[] = $this->environmentLabel($row['environment']).'\'s '.$field.' is a {{reference}} ('.$values[$i].'), which {{'.$key.'}} can\'t pass on: set {{'.$key.'}} in that environment by hand';
                }
            }
            $variables[] = [
                'key' => $key,
                'field' => $field,
                'values' => array_map(fn ($row) => [
                    'environment_id' => $row['environment']->id,
                    'environment_name' => $this->environmentLabel($row['environment']),
                    'value' => $row['config']->{$field},
                ], $setUp),
            ];
        }

        return [
            'project_id' => $project->id,
            'project_name' => $project->name,
            'login' => $login,
            'login_endpoint_label' => $this->endpointLabel($kept['login_endpoint_id'] === null ? null : $endpoints->get($kept['login_endpoint_id'])),
            'set_up_environments' => array_map(fn ($row) => $this->environmentLabel($row['environment']), $setUp),
            // Environments that had no automation of their own and now share the login's.
            'newly_logging_in' => $kept['login_endpoint_id'] === null ? [] : array_map(fn ($environment) => $this->environmentLabel($environment), $notSetUp),
            'variables' => $variables,
            'disagreements' => $disagreements,
            'notes' => $notes,
        ];
    }

    /** An environment's name, a local one with its owner's: `local (Carol's)`. */
    private function environmentLabel(object $environment): string
    {
        return $environment->owner_id === null ? $environment->name : $environment->name.' ('.($environment->owner_name ?? 'a member')."'s)";
    }

    private function isReference(?string $value): bool
    {
        return $value !== null && preg_match('/^\{\{[^{}]+\}\}$/', $value) === 1;
    }

    private function isSetUp(object $row): bool
    {
        foreach (self::SETUP_FIELDS as $field) {
            if ($this->filled($row->{$field} ?? null)) {
                return true;
            }
        }

        return false;
    }

    /**
     * The most common non-empty value (the first one seen wins a tie: shared environments come first,
     * then the oldest), with every distinct value's count.
     *
     * @param  list<mixed>  $values
     * @return array{0: mixed, 1: array<string, int>}
     */
    private function mostCommon(array $values): array
    {
        $votes = [];
        foreach ($values as $value) {
            if ($this->filled($value)) {
                $votes[(string) $value] = ($votes[(string) $value] ?? 0) + 1;
            }
        }
        if ($votes === []) {
            return [null, []];
        }
        $best = max($votes);

        return [(string) array_search($best, $votes, true), $votes];
    }

    /** @param  array<string, int>  $votes */
    private function describeVotes(array $votes, callable $label): string
    {
        $parts = [];
        foreach ($votes as $value => $count) {
            $parts[] = $label((string) $value).' ('.$count.' '.($count === 1 ? 'environment' : 'environments').')';
        }

        return implode(', ', $parts);
    }

    private function endpointLabel(?object $endpoint): ?string
    {
        return $endpoint === null ? null : strtoupper((string) $endpoint->method).' '.$endpoint->path;
    }

    /** @param  list<string>  $takenKeys */
    private function freeKey(string $base, array $takenKeys): string
    {
        $key = $base;
        for ($suffix = 2; in_array(mb_strtolower($key), $takenKeys, true); $suffix++) {
            $key = $base.'_'.$suffix;
        }

        return $key;
    }

    private function decodeMap(mixed $json): ?array
    {
        if (! is_string($json) || $json === '') {
            return null;
        }
        $decoded = json_decode($json, true);

        return is_array($decoded) ? $decoded : null;
    }

    private function filled(mixed $value): bool
    {
        return $value !== null && trim((string) $value) !== '';
    }
}
