<?php

namespace App\Services;

use App\DataTransferObjects\VariableOverrideDTO;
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
        $this->validateBeforeUpdate($variableOverride, $dto);
        $variableOverride->update($dto->toArray());

        return $variableOverride;
    }

    public function delete(VariableOverride $variableOverride): void
    {
        $variableOverride->delete();
    }

    protected function validateBeforeCreate(Project $project, User $user, VariableOverrideDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('variable_overrides', 'key')
                    ->where('project_id', $project->id)
                    ->where('user_id', $user->id),
            ],
        ]);
    }

    protected function validateBeforeUpdate(VariableOverride $variableOverride, VariableOverrideDTO $dto): void
    {
        if (! array_key_exists('key', $dto->toArray())) {
            return;
        }

        Validator::validate($dto->toArray(), [
            'key' => [
                'required',
                Rule::unique('variable_overrides', 'key')
                    ->where('project_id', $variableOverride->project_id)
                    ->where('user_id', $variableOverride->user_id)
                    ->ignore($variableOverride->id),
            ],
        ]);
    }
}
