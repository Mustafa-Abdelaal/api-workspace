<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentDTO;
use App\Models\Environment;
use App\Models\EnvironmentSelection;
use App\Models\EnvironmentVariable;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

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

    /** `is_active` on each row is the viewer's own selection (ADR 037 §1), not a project-wide flag.
     *  Another member's local environment is not listed (ADR 037 §3). */
    public function list(Project $project, User $viewer): Collection
    {
        return $project->environments()
            ->where(Environment::visibleTo($viewer))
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
        $this->validateName(null, $dto);

        $environment = $project->environments()->create($dto->toArray());
        $this->seedVariableKeysFromSiblings($project, $environment);

        return $this->withSelectionOf($environment, $user);
    }

    /** New environments start with every variable key already used elsewhere in the
     * project (empty values — values are always per-environment) so that adding a
     * fresh environment doesn't force re-declaring every key by hand. Only shared
     * environments are read: a member's local keys stay private (ADR 037 §3). */
    private function seedVariableKeysFromSiblings(Project $project, Environment $environment): void
    {
        $existing = EnvironmentVariable::query()
            ->whereIn('environment_id', $project->environments()->whereNull('owner_id')->where('id', '!=', $environment->id)->pluck('id'))
            ->get(['key', 'is_secret'])
            ->groupBy('key');

        if ($existing->isEmpty()) {
            return;
        }

        // The Secret switch is a property of the key (VAR-SECRET-FLAG): a copy keeps it. True wins, and
        // "not secret" is copied only when every shared copy says so, so no copy loses a name-based mask.
        // A member's private local environment only ever receives `true`: another member's "not secret"
        // must never unmask what that member keeps there.
        $private = $environment->owner_id !== null;
        $environment->variables()->createMany(
            $existing->map(function ($rows, $key) use ($private) {
                $flag = $rows->contains('is_secret', true) ? true : ($rows->every(fn ($row) => $row->getAttribute('is_secret') === false) ? false : null);

                return [
                    'key' => (string) $key,
                    'value' => null,
                    'is_secret' => $private && $flag !== true ? null : $flag,
                ];
            })->values()->all()
        );
    }

    public function findForUser(User $user, string $id): Environment
    {
        /** @var Environment */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->where(Environment::visibleTo($user))
            ->findOrFail($id);
    }

    public function update(Environment $environment, User $user, EnvironmentDTO $dto): Environment
    {
        $this->projectMemberService->assertCanEdit($environment->project, $user);
        $this->validateName($environment, $dto);
        $environment->update($dto->toArray());

        return $this->withSelectionOf($environment, $user);
    }

    /** Copies a shared environment's name and variables into a new shared one. Overrides, selections
     *  and sync contracts stay behind, and nobody's selection changes. A local environment answers 404,
     *  the caller's own included: its values are private (ADR 037 §3). */
    public function duplicate(Environment $source, User $user): Environment
    {
        if ($source->owner_id !== null) {
            throw (new ModelNotFoundException)->setModel(Environment::class, [$source->id]);
        }
        $this->projectMemberService->assertCanEdit($source->project, $user);

        $copy = DB::transaction(function () use ($source): Environment {
            $suffix = ' (copy)';
            /** @var Environment $copy */
            $copy = $this->getQuery()->create([
                'project_id' => $source->project_id,
                'name' => mb_substr($source->name, 0, 255 - mb_strlen($suffix)).$suffix,
            ]);
            $copy->variables()->createMany(
                $source->variables()->get()->map(fn (EnvironmentVariable $variable) => $variable->only(['key', 'value', 'is_secret']))->all()
            );

            return $copy;
        });

        return $this->withSelectionOf($copy, $user);
    }

    /** Deleting your own local environment also deletes your local-only endpoints and Resources in
     *  the project, through the sync delete path (bound Workflow steps detach), as its expiry does
     *  (ADR 037 §3–§4): nothing else would ever remove them. Only its owner can reach it. */
    public function delete(Environment $environment, User $user): void
    {
        $this->projectMemberService->assertCanEdit($environment->project, $user);
        DB::transaction(function () use ($environment): void {
            $environment->delete();
            if ($environment->owner_id !== null && $environment->owner !== null) {
                $this->projectMemberService->deleteLocalRows($environment->owner, $environment->project_id);
            }
        });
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

    /** Import path (ADR 031 §1): the shared environment the project code's push names, matched by
     *  exact, case-sensitive name in PHP (the collation would match `Production` to `production`),
     *  the oldest first. A missing one is created with its siblings' variable keys, like one a
     *  person creates. Never a member's local environment (ADR 037 §3). */
    public function findOrCreateForImport(Project $project, string $name): Environment
    {
        $environment = $project->environments()
            ->whereNull('owner_id')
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

    /** Import path (ADR 037 §3): `$user`'s private local environment in the project, named `local`,
     *  created on their first personal push with the shared environments' variable keys. One per
     *  member per project; the project row lock the import holds keeps two pushes from both creating it.
     *  Records the push (`last_pushed_at`), which restarts its 24 hours (ADR 037 §4); a dry run's or a
     *  refused push's write is rolled back with the rest of the import. */
    public function findOrCreateLocalForImport(Project $project, User $user): Environment
    {
        /** @var Environment|null $environment */
        $environment = $project->environments()->where('owner_id', $user->id)->orderBy('created_at')->first();
        if ($environment !== null) {
            $environment->update(['last_pushed_at' => now()]);

            return $environment;
        }

        $environment = $project->environments()->create(['name' => self::LOCAL_NAME, 'owner_id' => $user->id, 'last_pushed_at' => now()]);
        $this->seedVariableKeysFromSiblings($project, $environment);

        return $environment;
    }

    /**
     * Housekeeping (ADR 037 §4), run hourly by `environments:prune-local`: permanently deletes every
     * local environment idle for 24 hours or more since its last push. Its variables, auth config,
     * personal overrides scoped to it, contract and its owner's selection of it go through their FKs;
     * its owner's local-only endpoints and Resources go through the sync delete path, which detaches
     * Workflow steps bound to them. Each one is re-checked under the project row lock a push takes, so
     * a push that lands meanwhile keeps it. Returns how many were deleted.
     */
    public function pruneExpiredLocal(): int
    {
        $pruned = 0;
        foreach ($this->expiredLocalQuery()->pluck('id') as $id) {
            try {
                $pruned += $this->pruneOne($id);
            } catch (Throwable $e) {
                // One failure (a lock timeout behind a long push) is reported and retried next hour;
                // the rest are still pruned.
                report($e);
            }
        }

        return $pruned;
    }

    /** Deletes one expired local environment, re-checked under the project row lock; 1 if deleted. */
    private function pruneOne(string $id): int
    {
        return DB::transaction(function () use ($id): int {
            $projectId = $this->getQuery()->whereKey($id)->value('project_id');
            if ($projectId === null) {
                return 0;
            }
            Project::query()->whereKey($projectId)->lockForUpdate()->first();
            /** @var Environment|null $environment */
            $environment = $this->expiredLocalQuery()->with('owner')->whereKey($id)->first();
            if ($environment === null || $environment->owner === null) {
                return 0;
            }

            $environment->delete();
            $this->projectMemberService->deleteLocalRows($environment->owner, $environment->project_id);

            return 1;
        });
    }

    /** @return Builder<Environment> */
    private function expiredLocalQuery(): Builder
    {
        $cutoff = now()->subHours(Environment::LOCAL_LIFETIME_HOURS);

        return $this->getQuery()
            ->whereNotNull('owner_id')
            ->where(fn ($q) => $q->where('last_pushed_at', '<=', $cutoff)
                ->orWhere(fn ($never) => $never->whereNull('last_pushed_at')->where('created_at', '<=', $cutoff)));
    }

    /** `local` is reserved (ADR 037 §2–§3): a member's local environment is always named `local` and
     *  can't be renamed, and no shared environment may take the name, so the project code's push
     *  can never reach a local one by name. Matched exactly, like a push names its environment. */
    private function validateName(?Environment $environment, EnvironmentDTO $dto): void
    {
        if (! array_key_exists('name', $dto->toArray())) {
            return;
        }
        if ($environment !== null && $environment->owner_id !== null) {
            if ($dto->name !== $environment->name) {
                throw ValidationException::withMessages(['name' => ['Your local environment is always named "local" and can\'t be renamed.']]);
            }

            return;
        }
        if ($dto->name === self::LOCAL_NAME) {
            throw ValidationException::withMessages(['name' => ['"local" is reserved for each member\'s private local environment. Pick another name.']]);
        }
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

    /** Selects "No Environment" for `$user` only: the caller's one selection row for the project gets a
     *  null environment, which is a choice of its own (a project with no row is "never chose" and keeps
     *  the default). Never touches another member's row. Same upsert as `activate`. */
    public function deactivate(Project $project, User $user): void
    {
        EnvironmentSelection::query()->upsert(
            [[
                'project_id' => $project->id,
                'user_id' => $user->id,
                'environment_id' => null,
            ]],
            ['project_id', 'user_id'],
            ['environment_id'],
        );
    }

    /** True when `$user` explicitly chose "No Environment" in the project (a selection row with no environment). */
    public function hasChosenNone(Project $project, User $user): bool
    {
        return EnvironmentSelection::query()
            ->where('project_id', $project->id)
            ->where('user_id', $user->id)
            ->whereNull('environment_id')
            ->exists();
    }
}
