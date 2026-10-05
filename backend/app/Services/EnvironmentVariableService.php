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
        $this->propagateKeyToSiblings($environment, $dto->key);

        return $variable;
    }

    public function findForUser(User $user, string $id): EnvironmentVariable
    {
        /** @var EnvironmentVariable */
        return $this->getQuery()
            ->whereHas('environment.project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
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

        $existing = $this->getQuery()->whereIn('environment_id', $environmentIds)->where('key', $key)->get(['environment_id', 'key']);
        $spelling = $existing->contains('key', $key) ? $key : ($existing->first()->key ?? $key);
        foreach ($environmentIds->diff($existing->pluck('environment_id')) as $environmentId) {
            $this->getQuery()->create(['environment_id' => $environmentId, 'key' => $spelling, 'value' => $value]);
        }

        return true;
    }

    /** Keeps every environment in the project holding the same set of variable keys
     * (mirrors EnvironmentService::seedVariableKeysFromSiblings for the reverse
     * direction): a key added to one environment is added to its siblings too,
     * with an empty value — values always stay per-environment. */
    private function propagateKeyToSiblings(Environment $environment, string $key): void
    {
        $siblingIds = $environment->project->environments()
            ->where('id', '!=', $environment->id)
            ->whereDoesntHave('variables', fn ($q) => $q->where('key', $key))
            ->pluck('id');

        foreach ($siblingIds as $siblingId) {
            EnvironmentVariable::create(['environment_id' => $siblingId, 'key' => $key, 'value' => null]);
        }
    }

    /** Renaming a key must keep every environment's key set identical: rename the
     * matching row on every sibling too, unless the sibling already has a row under
     * the new key — in that case the old-key row is simply dropped there instead of
     * renamed, since two rows can't share one key in the same environment. */
    private function renameKeyOnSiblings(Environment $environment, string $oldKey, string $newKey): void
    {
        $siblings = $environment->project->environments()->where('id', '!=', $environment->id)->get();

        foreach ($siblings as $sibling) {
            $existing = $sibling->variables()->where('key', $oldKey)->first();
            if (! $existing) {
                continue;
            }

            if ($sibling->variables()->where('key', $newKey)->exists()) {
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
            ->whereIn('environment_id', $environment->project->environments()->where('id', '!=', $environment->id)->pluck('id'))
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
