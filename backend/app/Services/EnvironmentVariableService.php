<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentVariableDTO;
use App\Enums\ProjectRole;
use App\Models\Environment;
use App\Models\EnvironmentVariable;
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
        $this->projectMemberService->assertRole($environment->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeCreate($environment, $dto);

        return $environment->variables()->create($dto->toArray());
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
        $this->projectMemberService->assertRole($environmentVariable->environment->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeUpdate($environmentVariable, $dto);
        $environmentVariable->update($dto->toArray());

        return $environmentVariable;
    }

    public function delete(EnvironmentVariable $environmentVariable, User $user): void
    {
        $this->projectMemberService->assertRole($environmentVariable->environment->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $environmentVariable->delete();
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
