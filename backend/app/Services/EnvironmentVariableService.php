<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentVariableDTO;
use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class EnvironmentVariableService extends BaseService
{
    public function __construct(
        private readonly EnvironmentVariable $environmentVariable,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->environmentVariable;
    }

    public function list(Environment $environment): Collection
    {
        return $environment->variables()->orderBy('key')->get();
    }

    public function create(Environment $environment, User $user, EnvironmentVariableDTO $dto): EnvironmentVariable
    {
        $this->projectMemberService->assertCanEdit($environment->project, $user);
        $this->validateBeforeCreate($environment, $dto);

        $variable = $environment->variables()->create($dto->toArray());
        $this->propagateKeyToSiblings($environment, $dto->key, $variable->getAttribute('is_secret'));

        return $variable;
    }

    public function findForUser(User $user, string $id): EnvironmentVariable
    {
        /** @var EnvironmentVariable */
        return $this->getQuery()
            ->whereHas('environment.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->whereHas('environment', Environment::visibleTo($user))
            ->findOrFail($id);
    }

    public function update(EnvironmentVariable $environmentVariable, User $user, EnvironmentVariableDTO $dto): EnvironmentVariable
    {
        $this->projectMemberService->assertCanEdit($environmentVariable->environment->project, $user);
        $this->validateBeforeUpdate($environmentVariable, $dto);

        $data = $dto->toArray();
        $oldKey = $environmentVariable->key;
        $environmentVariable->update($data);

        if (array_key_exists('key', $data) && $data['key'] !== $oldKey) {
            $this->renameKeyOnSiblings($environmentVariable->environment, $oldKey, $data['key']);
        }
        if (array_key_exists('is_secret', $data)) {
            $this->setSecretOnSiblings($environmentVariable->environment, $environmentVariable->key, $environmentVariable->getAttribute('is_secret'));
        }

        return $environmentVariable;
    }

    public function delete(EnvironmentVariable $environmentVariable, User $user): void
    {
        $this->projectMemberService->assertCanEdit($environmentVariable->environment->project, $user);

        $environment = $environmentVariable->environment;
        $key = $environmentVariable->key;
        $environmentVariable->delete();

        $this->deleteKeyOnSiblings($environment, $key);
    }

    /** Import path (ADR 032): adds `$key` with `$value` to every environment of the project that
     *  doesn't have it yet, so the key set stays mirrored; an existing value is never overwritten.
     *  The lookup follows the case-insensitive collation, and a key some environment already has
     *  in another casing is added in that casing, since `{{…}}` resolves case-sensitively. False
     *  when the project has no environment to add it to. */
    public function createInEveryEnvironmentForImport(Project $project, string $key, ?string $value): bool
    {
        $environmentIds = $project->environments()->pluck('id');
        if ($environmentIds->isEmpty()) {
            return false;
        }

        $existing = $this->getQuery()->whereIn('environment_id', $environmentIds)->where('key', $key)->get(['environment_id', 'key', 'is_secret']);
        $spelling = $existing->contains('key', $key) ? $key : ($existing->first()->key ?? $key);
        $shared = $project->environments()->whereNull('owner_id')->pluck('id');
        $sharedFlag = $this->mergedSecretFlag($existing->whereIn('environment_id', $shared)->pluck('is_secret'));
        $localIds = $project->environments()->whereNotNull('owner_id')->pluck('id');
        foreach ($environmentIds->diff($existing->pluck('environment_id')) as $environmentId) {
            // The key's Secret switch is copied (VAR-SECRET-FLAG); a private local environment only ever receives `true`.
            $flag = $localIds->contains($environmentId) && $sharedFlag !== true ? null : $sharedFlag;
            $this->getQuery()->create(['environment_id' => $environmentId, 'key' => $spelling, 'value' => $value, 'is_secret' => $flag]);
        }

        return true;
    }

    /** Import path, personal push (ADR 037 §3): adds `$key` to the member's local environment only,
     *  never overwriting a value; a local push writes nothing other members can see. */
    public function createInLocalEnvironmentForImport(Environment $environment, string $key, ?string $value): void
    {
        if (! $this->getQuery()->where('environment_id', $environment->id)->where('key', $key)->exists()) {
            $this->getQuery()->create(['environment_id' => $environment->id, 'key' => $key, 'value' => $value, 'is_secret' => $this->importedSecretFlag($environment, $key)]);
        }
    }

    /** Import path (UX-sync-no-base-url): sets `$key` in `$environment` to `$value` while the
     *  variable is missing or empty; a value someone set is never overwritten. */
    public function fillIfEmptyForImport(Environment $environment, string $key, string $value): void
    {
        /** @var EnvironmentVariable|null $variable */
        $variable = $this->getQuery()->where('environment_id', $environment->id)->where('key', $key)->first();
        if ($variable === null) {
            $this->getQuery()->create(['environment_id' => $environment->id, 'key' => $key, 'value' => $value, 'is_secret' => $this->importedSecretFlag($environment, $key)]);
        } elseif ($variable->value === null || $variable->value === '') {
            $variable->update(['value' => $value]);
        }
    }

    /** The Secret switch a row created by an import path starts with (VAR-SECRET-FLAG): the key's
     *  switch across the project's shared environments; a private local environment only ever gets `true`. */
    private function importedSecretFlag(Environment $environment, string $key): ?bool
    {
        $flag = $this->mergedSecretFlag(
            $this->getQuery()
                ->whereIn('environment_id', $environment->project->environments()->whereNull('owner_id')->pluck('id'))
                ->where('key', $key)
                ->pluck('is_secret')
        );

        return $environment->owner_id !== null && $flag !== true ? null : $flag;
    }

    /** One switch for the copies of a key: Secret if any copy is, "not secret" only when every copy says so
     *  (no copy loses a name-based mask), else not set. */
    private function mergedSecretFlag(\Illuminate\Support\Collection $flags): ?bool
    {
        if ($flags->contains(fn ($flag) => $flag === true)) {
            return true;
        }

        return $flags->isNotEmpty() && $flags->every(fn ($flag) => $flag === false) ? false : null;
    }

    /** The environments whose key set mirrors `$environment`'s: every other environment of the
     *  project for a shared one (local environments mirror the shared keys too), none for a member's
     *  local one, whose own keys stay private (ADR 037 §3). @return \Illuminate\Support\Collection<int, string> */
    private function mirroredSiblingIds(Environment $environment): \Illuminate\Support\Collection
    {
        if ($environment->owner_id !== null) {
            return collect();
        }

        return $environment->project->environments()->where('id', '!=', $environment->id)->pluck('id');
    }

    /** Keeps every environment in the project holding the same set of variable keys
     * (mirrors EnvironmentService::seedVariableKeysFromSiblings for the reverse
     * direction): a key added to one environment is added to its siblings too,
     * with an empty value — values always stay per-environment. The Secret switch is copied
     * to shared siblings; a member's private local environment only ever receives `true`
     * (VAR-SECRET-FLAG): another member's "not secret" must never unmask what that member keeps there. */
    private function propagateKeyToSiblings(Environment $environment, string $key, ?bool $isSecret = null): void
    {
        $siblings = $environment->project->environments()
            ->whereIn('id', $this->mirroredSiblingIds($environment))
            ->whereDoesntHave('variables', fn ($q) => $q->where('key', $key))
            ->get(['id', 'owner_id']);

        foreach ($siblings as $sibling) {
            $flag = $sibling->owner_id === null || $isSecret === true ? $isSecret : null;
            EnvironmentVariable::create(['environment_id' => $sibling->id, 'key' => $key, 'value' => null, 'is_secret' => $flag]);
        }
    }

    /** The Secret switch belongs to the key, like the key set itself (VAR-SECRET-FLAG): switching it
     * on one environment's variable switches it on the same key in every other shared environment.
     * A member's private local environment is only ever switched ON: an editor's "not secret" (or a
     * cleared switch) must not unmask a value that member keeps there, nor overwrite a Secret they set. */
    private function setSecretOnSiblings(Environment $environment, string $key, ?bool $isSecret): void
    {
        $mirrored = $this->mirroredSiblingIds($environment);
        $shared = Environment::query()->whereIn('id', $mirrored)->whereNull('owner_id')->pluck('id');

        EnvironmentVariable::query()->whereIn('environment_id', $shared)->where('key', $key)->update(['is_secret' => $isSecret]);

        if ($isSecret === true) {
            $local = Environment::query()->whereIn('id', $mirrored)->whereNotNull('owner_id')->pluck('id');
            EnvironmentVariable::query()->whereIn('environment_id', $local)->where('key', $key)->update(['is_secret' => true]);
        }
    }

    /** Renaming a key must keep every environment's key set identical: rename the
     * matching row on every sibling too, unless the sibling already has a row under
     * the new key — in that case the old-key row is simply dropped there instead of
     * renamed, since two rows can't share one key in the same environment. */
    private function renameKeyOnSiblings(Environment $environment, string $oldKey, string $newKey): void
    {
        $siblings = $environment->project->environments()->whereIn('id', $this->mirroredSiblingIds($environment))->get();

        foreach ($siblings as $sibling) {
            $existing = $sibling->variables()->where('key', $oldKey)->first();
            if (! $existing) {
                continue;
            }

            if ($sibling->variables()->where('key', $newKey)->exists()) {
                // The surviving row keeps its place, and a Secret from either copy is kept (VAR-SECRET-FLAG).
                if ($existing->getAttribute('is_secret') === true) {
                    $sibling->variables()->where('key', $newKey)->update(['is_secret' => true]);
                }
                $existing->delete();
            } else {
                $existing->update(['key' => $newKey]);
            }
        }
    }

    /** Deleting a key must remove it everywhere, not just the environment it was
     * deleted from — otherwise environments would drift out of the shared key set. */
    private function deleteKeyOnSiblings(Environment $environment, string $key): void
    {
        EnvironmentVariable::query()
            ->whereIn('environment_id', $this->mirroredSiblingIds($environment))
            ->where('key', $key)
            ->delete();
    }

    protected function validateBeforeCreate(Environment $environment, EnvironmentVariableDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('environment_variables', 'key')->where('environment_id', $environment->id),
            ],
        ]);
    }

    protected function validateBeforeUpdate(EnvironmentVariable $environmentVariable, EnvironmentVariableDTO $dto): void
    {
        if (! array_key_exists('key', $dto->toArray())) {
            return;
        }

        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('environment_variables', 'key')
                    ->where('environment_id', $environmentVariable->environment_id)
                    ->ignore($environmentVariable->id),
            ],
        ]);
    }
}
