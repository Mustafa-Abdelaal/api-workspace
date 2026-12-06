<?php

namespace App\Services;

use App\DataTransferObjects\AuthLoginDTO;
use App\Enums\AuthType;
use App\Models\AuthArea;
use App\Models\AuthLogin;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The logins of an area (ADR 039 §1–§2), and the *Default* login that stands in for the old project
 * Default Auth and per-environment Login Token Automation (ADR 039 §10): `ProjectResource`'s default
 * auth fields read and write it.
 */
class AuthLoginService extends BaseService
{
    public function __construct(
        private readonly AuthLogin $authLogin,
        private readonly AuthAreaService $authAreaService,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->authLogin;
    }

    public function findForUser(User $user, string $id): AuthLogin
    {
        /** @var AuthLogin */
        return $this->getQuery()
            ->whereHas('authArea.project.members', fn ($q) => $q->where('user_id', $user->id))
            ->with('authArea.project')
            ->findOrFail($id);
    }

    public function create(AuthArea $area, User $user, AuthLoginDTO $dto): AuthLogin
    {
        $this->projectMemberService->assertCanEdit($area->project, $user);

        return DB::transaction(function () use ($area, $dto): AuthLogin {
            // The project row lock keeps two writes from both taking the same token variable.
            $this->lockProject($area->project);
            $this->validateFields($area->project, null, $dto->toArray());

            $fields = $dto->toArray();
            $fields['position'] ??= (int) $this->getQuery()->where('auth_area_id', $area->id)->max('position') + 1;
            $fields['token_variable_key'] = $this->filled($fields['token_variable_key'] ?? null)
                ? $fields['token_variable_key']
                : $this->freeTokenVariableKey($area->project, 'token_'.Str::slug((string) $fields['name'], '_'), null);

            /** @var AuthLogin $login */
            $login = $area->logins()->create($this->normalized($fields));
            // Reload so the nullable columns not given read as null, not "missing" (wasRecentlyCreated stays: a 201).
            $login->refresh();

            return $login->loadCount('visibleSteps as steps_using_count');
        });
    }

    public function update(AuthLogin $login, User $user, AuthLoginDTO $dto): AuthLogin
    {
        $project = $login->authArea->project;
        $this->projectMemberService->assertCanEdit($project, $user);
        $this->write($project, $login, $dto->toArray());

        return $login->loadCount('visibleSteps as steps_using_count');
    }

    /** Selections of it cascade, so whoever had it active is back on the area's first login. The
     *  default area's last login can't go: it is the project's Default Auth and Login Token Automation. */
    public function delete(AuthLogin $login, User $user): void
    {
        $area = $login->authArea;
        $this->projectMemberService->assertCanEdit($area->project, $user);
        if ($area->is_default && $this->getQuery()->where('auth_area_id', $area->id)->count() === 1) {
            throw ValidationException::withMessages(['login' => ['"'.$login->name.'" is the last login of "'.$area->name.'", which every endpoint no other area covers uses, so it can\'t be deleted.']]);
        }
        $login->delete();
    }

    /** The *Default* login: the default area's first login by position, created on first use (a
     *  project made before ADR 039 is migrated; this covers one whose Default login was deleted). */
    public function defaultLoginFor(Project $project): AuthLogin
    {
        $area = $this->authAreaService->ensureDefaultArea($project);
        /** @var AuthLogin|null $login */
        $login = $area->logins()->first();
        if ($login !== null) {
            return $login;
        }

        return DB::transaction(function () use ($project, $area): AuthLogin {
            $this->lockProject($project);
            /** @var AuthLogin|null $login */
            $login = $area->logins()->first();
            if ($login === null) {
                /** @var AuthLogin $login */
                $login = $area->logins()->create([
                    'name' => AuthLogin::DEFAULT_NAME,
                    'position' => 0,
                    'token_variable_key' => $this->freeTokenVariableKey($project, AuthLogin::DEFAULT_TOKEN_VARIABLE_KEY, null),
                ]);
                // Reload so the nullable columns not given at insert read as null, not "missing".
                $login->refresh();
                // Creating this stand-in is not an HTTP "created" event: no forced 201 on GET or PUT.
                $login->wasRecentlyCreated = false;
            }

            return $login;
        });
    }

    /** A project create or update that sends `default_auth_type` / `default_auth_config` writes the
     *  Default login (ADR 039 §10). The caller has already checked the edit right. */
    public function writeDefaultAuth(Project $project, array $fields): AuthLogin
    {
        $login = $this->defaultLoginFor($project);
        $attributes = [];
        if (array_key_exists('default_auth_type', $fields)) {
            $attributes['auth_type'] = $fields['default_auth_type'] ?? 'none';
        }
        if (array_key_exists('default_auth_config', $fields)) {
            $attributes['auth_config'] = $fields['default_auth_config'];
        }
        $login->update($attributes);

        return $login;
    }

    /** Fills the *Default* login's empty fields from `$fields` and leaves every field someone has
     *  already set alone, so a setup that is run again never overwrites an edit. The caller
     *  is a trusted setup path (no user, no edit-right check). */
    public function fillDefaultLogin(Project $project, array $fields): AuthLogin
    {
        $login = $this->defaultLoginFor($project);
        // The body field names start at their column defaults, which count as not set yet.
        $unset = ['username_field' => 'username', 'password_field' => 'password'];
        // Auth type None is "not set yet" only while the login has never been filled (no username):
        // after that, None is someone's deliberate choice and a rerun leaves it, with its config.
        $neverFilled = in_array($login->auth_type, [null, AuthType::None], true)
            && in_array($login->username, [null, ''], true);
        $empty = array_filter(
            $fields,
            fn (mixed $value, string $key): bool => in_array($key, ['auth_type', 'auth_config'], true)
                ? $neverFilled
                : in_array($login->getAttribute($key), [null, '', [], $unset[$key] ?? null], true),
            ARRAY_FILTER_USE_BOTH,
        );
        if ($empty !== []) {
            $this->write($project, $login, $empty);
        }

        return $login;
    }

    private function write(Project $project, AuthLogin $login, array $fields): void
    {
        DB::transaction(function () use ($project, $login, $fields): void {
            // The project row lock keeps two writes from both taking the same token variable.
            $this->lockProject($project);
            $this->writeLocked($project, $login, $fields);
        });
    }

    private function lockProject(Project $project): void
    {
        Project::query()->whereKey($project->id)->lockForUpdate()->first();
    }

    private function writeLocked(Project $project, AuthLogin $login, array $fields): void
    {
        $this->validateFields($project, $login, $fields);
        if (array_key_exists('token_variable_key', $fields) && ! $this->filled($fields['token_variable_key'])) {
            $fields['token_variable_key'] = $this->freeTokenVariableKey($project, 'token_'.Str::slug($login->name, '_'), $login);
        }
        // Picking a login endpoint clears the note that sync deleted the last one (ADR 037 §5).
        if (($fields['login_endpoint_id'] ?? null) !== null) {
            $fields['login_endpoint_detached_from'] = null;
        }
        $login->update($this->normalized($fields));
    }

    /** Empty field names fall back to the login body's usual keys, as the automation always has. */
    private function normalized(array $fields): array
    {
        foreach (['username_field' => 'username', 'password_field' => 'password'] as $key => $default) {
            if (array_key_exists($key, $fields) && ! $this->filled($fields[$key])) {
                $fields[$key] = $default;
            }
        }
        if (array_key_exists('auth_type', $fields)) {
            $fields['auth_type'] ??= 'none';
        }
        if (array_key_exists('extra_fields', $fields)) {
            $fields['extra_fields'] = array_map(
                fn (array $row): array => ['key' => trim((string) $row['key']), 'value' => (string) ($row['value'] ?? '')],
                array_values($fields['extra_fields'] ?? []),
            );
        }

        return $fields;
    }

    /** Extra body fields can't repeat a key or reuse the username or password field name: the login
     *  request would send one of the two values and drop the other. Judged on what the login will
     *  hold after this write (a field name changed alone can clash with the saved extra fields). */
    private function validateExtraFieldKeys(?AuthLogin $login, array $fields): void
    {
        if (! array_key_exists('extra_fields', $fields) && ! array_key_exists('username_field', $fields) && ! array_key_exists('password_field', $fields)) {
            return;
        }
        $rows = array_key_exists('extra_fields', $fields) ? ($fields['extra_fields'] ?? []) : ($login === null ? [] : ($login->extra_fields ?? []));
        $keys = array_map(fn (array $row): string => trim((string) ($row['key'] ?? '')), $rows);
        $reserved = [];
        foreach (['username_field' => 'username', 'password_field' => 'password'] as $name => $default) {
            $value = array_key_exists($name, $fields) ? $fields[$name] : $login?->getAttribute($name);
            $reserved[] = $this->filled($value) ? trim((string) $value) : $default;
        }
        foreach ($keys as $index => $key) {
            if (in_array($key, $reserved, true)) {
                throw ValidationException::withMessages(['extra_fields' => ['"'.$key.'" is already the username or password field name. Use another name for the extra field.']]);
            }
            if (in_array($key, array_slice($keys, 0, $index), true)) {
                throw ValidationException::withMessages(['extra_fields' => ['"'.$key.'" is listed twice. Each extra field needs its own name.']]);
            }
        }
    }

    /** The login endpoint is one of the project's shared endpoints: a login is shared, so a member's
     *  local-only endpoint can't be it (ADR 037 §3). Each login keeps its own token variable within
     *  the project (ADR 039 §4). */
    private function validateFields(Project $project, ?AuthLogin $login, array $fields): void
    {
        $this->validateExtraFieldKeys($login, $fields);
        Validator::validate($fields, [
            'login_endpoint_id' => ['nullable', Rule::exists('endpoints', 'id')
                ->where('project_id', $project->id)
                ->whereNull('local_owner_id')],
            'token_variable_key' => ['nullable', Rule::unique('auth_logins', 'token_variable_key')
                ->ignore($login?->id)
                ->where(fn ($q) => $q->whereIn('auth_area_id', $project->authAreas()->select('id')))],
        ], [
            'login_endpoint_id.exists' => 'Pick one of this project\'s shared endpoints. The login setup is shared with everyone on the project, so it can\'t use local-only endpoints.',
            'token_variable_key.unique' => 'Another login in this project already writes its token to this variable.',
        ]);
    }

    /** `$base`, or `$base_2`, `$base_3`… when another login of the project already uses it. */
    private function freeTokenVariableKey(Project $project, string $base, ?AuthLogin $except): string
    {
        $base = $base === 'token_' ? 'token_login' : $base;
        $taken = $this->getQuery()
            ->whereIn('auth_area_id', $project->authAreas()->select('id'))
            ->when($except !== null, fn ($q) => $q->whereKeyNot($except?->id))
            ->pluck('token_variable_key')
            ->map(fn (string $key) => mb_strtolower($key))
            ->all();
        $key = $base;
        for ($suffix = 2; in_array(mb_strtolower($key), $taken, true); $suffix++) {
            $key = $base.'_'.$suffix;
        }

        return $key;
    }

    private function filled(mixed $value): bool
    {
        return is_string($value) && trim($value) !== '';
    }
}
