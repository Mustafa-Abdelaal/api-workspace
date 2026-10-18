<?php

namespace App\Services;

use App\DataTransferObjects\VariableOverrideDTO;
use App\Models\Environment;
use App\Models\Project;
use App\Models\User;
use App\Models\VariableOverride;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/**
 * A user's private, per-project replacement value for a shared variable key.
 * Always scoped to the requesting user — never readable by other project members,
 * whatever their role — so any member (including read-only roles) may keep their own.
 * An override applies in one environment of the project (`environment_id`) or, when that
 * is null, in every environment; the client resolves an environment's own override first.
 */
class VariableOverrideService extends BaseService
{
    public function __construct(private readonly VariableOverride $variableOverride) {}

    public function getModel(): Model
    {
        return $this->variableOverride;
    }

    public function list(Project $project, User $user): Collection
    {
        return $this->getQuery()
            ->where('project_id', $project->id)
            ->where('user_id', $user->id)
            ->orderBy('key')
            ->get();
    }

    public function create(Project $project, User $user, VariableOverrideDTO $dto): VariableOverride
    {
        $this->assertEnvironmentInProject($project, $user, $dto);
        $this->validateBeforeCreate($project, $user, $dto);

        /** @var VariableOverride */
        return $this->getQuery()->create([
            ...$dto->toArray(),
            'project_id' => $project->id,
            'user_id' => $user->id,
        ]);
    }

    public function findForUser(User $user, string $id): VariableOverride
    {
        /** @var VariableOverride */
        return $this->getQuery()
            ->where('user_id', $user->id)
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(VariableOverride $variableOverride, VariableOverrideDTO $dto): VariableOverride
    {
        $this->assertEnvironmentInProject($variableOverride->project, $variableOverride->user, $dto);
        $this->validateBeforeUpdate($variableOverride, $dto);
        $variableOverride->update($dto->toArray());

        return $variableOverride;
    }

    public function delete(VariableOverride $variableOverride): void
    {
        $variableOverride->delete();
    }

    /** An environment of another project, or another member's local one (ADR 037 §3), is hidden
     *  like any other foreign resource (404). */
    private function assertEnvironmentInProject(Project $project, User $user, VariableOverrideDTO $dto): void
    {
        if ($dto->environment_id !== null) {
            $project->environments()->where(Environment::visibleTo($user))->findOrFail($dto->environment_id);
        }
    }

    protected function validateBeforeCreate(Project $project, User $user, VariableOverrideDTO $dto): void
    {
        // A null environment_id is matched with IS NULL, so there's one all-environments row
        // per key as well as one row per key in each environment.
        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('variable_overrides', 'key')
                    ->where('project_id', $project->id)
                    ->where('user_id', $user->id)
                    ->where('environment_id', $dto->environment_id),
            ],
        ]);
    }

    protected function validateBeforeUpdate(VariableOverride $variableOverride, VariableOverrideDTO $dto): void
    {
        $data = $dto->toArray();
        if (! array_key_exists('key', $data) && ! array_key_exists('environment_id', $data)) {
            return;
        }

        $environmentId = array_key_exists('environment_id', $data) ? $dto->environment_id : $variableOverride->environment_id;

        Validator::validate(['key' => $data['key'] ?? $variableOverride->key], [
            'key' => [
                'required',
                Rule::unique('variable_overrides', 'key')
                    ->where('project_id', $variableOverride->project_id)
                    ->where('user_id', $variableOverride->user_id)
                    ->where('environment_id', $environmentId)
                    ->ignore($variableOverride->id),
            ],
        ]);
    }
}
