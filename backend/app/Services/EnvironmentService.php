<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentDTO;
use App\Enums\ProjectRole;
use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class EnvironmentService extends BaseService
{
    public function __construct(
        private readonly Environment $environment,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->environment;
    }

    public function list(Project $project): Collection
    {
        return $project->environments()->orderBy('name')->get();
    }

    public function create(Project $project, User $user, EnvironmentDTO $dto): Environment
    {
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);

        $environment = $project->environments()->create($dto->toArray());
        $this->seedVariableKeysFromSiblings($project, $environment);

        return $environment;
    }

    /** New environments start with every variable key already used elsewhere in the
     * project (empty values — values are always per-environment) so that adding a
     * fresh environment doesn't force re-declaring every key by hand. */
    private function seedVariableKeysFromSiblings(Project $project, Environment $environment): void
    {
        $existingKeys = EnvironmentVariable::query()
            ->whereIn('environment_id', $project->environments()->where('id', '!=', $environment->id)->pluck('id'))
            ->distinct()
            ->pluck('key');

        if ($existingKeys->isEmpty()) {
            return;
        }

        $environment->variables()->createMany(
            $existingKeys->map(fn (string $key) => ['key' => $key, 'value' => null])->all()
        );
    }

    public function findForUser(User $user, string $id): Environment
    {
        /** @var Environment */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(Environment $environment, User $user, EnvironmentDTO $dto): Environment
    {
        $this->projectMemberService->assertRole($environment->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $environment->update($dto->toArray());

        return $environment;
    }

    public function delete(Environment $environment, User $user): void
    {
        $this->projectMemberService->assertRole($environment->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $environment->delete();
    }

    /** Mirrors ProjectDefaultHeaderService::seedDefaults — called once, right after
     * project creation, so every new project starts with a Development/Production
     * split instead of an empty environment list. */
    public function seedDefaults(Project $project): void
    {
        $project->environments()->createMany([
            ['name' => 'development', 'is_active' => false],
            ['name' => 'production', 'is_active' => false],
        ]);
    }

    public function activate(Environment $environment): Environment
    {
        DB::transaction(function () use ($environment) {
            DB::table('environments')
                ->where('project_id', $environment->project_id)
                ->update(['is_active' => false]);

            DB::table('environments')
                ->where('id', $environment->id)
                ->update(['is_active' => true]);
        });

        return $environment->fresh();
    }
}
