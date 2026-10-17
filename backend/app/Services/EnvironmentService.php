<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentDTO;
use App\Models\Environment;
use App\Models\EnvironmentSelection;
use App\Models\EnvironmentVariable;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class EnvironmentService extends BaseService
{
    /** The name of a member's local environment, the only one a personal sync code pushes to and
     *  one the project code may not name (ADR 037 §2–§3). */
    public const LOCAL_NAME = 'local';

    public function __construct(
        private readonly Environment $environment,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->environment;
    }

    /** `is_active` on each row is the viewer's own selection (ADR 037 §1), not a project-wide flag. */
    public function list(Project $project, User $viewer): Collection
    {
        return $project->environments()
            ->withExists(['selections as is_active' => fn ($q) => $q->where('user_id', $viewer->id)])
            ->orderBy('name')
            ->get();
    }

    /** Loads `is_active` for `$viewer` onto an environment the caller already resolved. */
    public function withSelectionOf(Environment $environment, User $viewer): Environment
    {
        return $environment->loadExists(['selections as is_active' => fn ($q) => $q->where('user_id', $viewer->id)]);
    }

    public function create(Project $project, User $user, EnvironmentDTO $dto): Environment
    {
        $this->projectMemberService->assertCanEdit($project, $user);

        $environment = $project->environments()->create($dto->toArray());
        $this->seedVariableKeysFromSiblings($project, $environment);

        return $this->withSelectionOf($environment, $user);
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
        $this->projectMemberService->assertCanEdit($environment->project, $user);
        $environment->update($dto->toArray());

        return $this->withSelectionOf($environment, $user);
    }

    public function delete(Environment $environment, User $user): void
    {
        $this->projectMemberService->assertCanEdit($environment->project, $user);
        $environment->delete();
    }

    /** Mirrors ProjectDefaultHeaderService::seedDefaults — called once, right after
     * project creation, so every new project starts with a Development/Production
     * split instead of an empty environment list. */
    public function seedDefaults(Project $project): void
    {
        $project->environments()->createMany([
            ['name' => 'development'],
            ['name' => 'production'],
        ]);
    }

    /** Import path (ADR 031 §1): the environment the push names, matched by exact, case-sensitive
     *  name in PHP (the collation would match `Production` to `production`), the oldest first. A
     *  missing one is created with its siblings' variable keys, like one a person creates. */
    public function findOrCreateForImport(Project $project, string $name): Environment
    {
        $environment = $project->environments()
            ->where('name', $name)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get()
            ->first(fn (Environment $candidate) => $candidate->name === $name);
        if ($environment !== null) {
            return $environment;
        }

        $environment = $project->environments()->create(['name' => $name]);
        $this->seedVariableKeysFromSiblings($project, $environment);

        return $environment;
    }

    /** Selects `$environment` for `$user` only (ADR 037 §1): writes the caller's one selection
     *  row for the project and never touches another member's. An upsert on the (project, user)
     *  unique index (Eloquent adds the ULID and timestamps), so two concurrent switches by the same
     *  account can't race into a duplicate. */
    public function activate(Environment $environment, User $user): Environment
    {
        EnvironmentSelection::query()->upsert(
            [[
                'project_id' => $environment->project_id,
                'user_id' => $user->id,
                'environment_id' => $environment->id,
            ]],
            ['project_id', 'user_id'],
            ['environment_id'],
        );

        return $this->withSelectionOf($environment, $user);
    }
}
