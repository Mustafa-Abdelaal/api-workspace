<?php

namespace App\Services;

use App\DataTransferObjects\AuthAreaDTO;
use App\Models\AuthArea;
use App\Models\AuthAreaTarget;
use App\Models\AuthLogin;
use App\Models\AuthLoginSelection;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Auth areas, their folder and endpoint targets, and each person's active login per area (ADR 039
 * §1, §3). Everyone on the project reads areas and switches their own login; creating, editing and
 * deleting areas needs the edit right (ADR 025).
 */
class AuthAreaService extends BaseService
{
    public function __construct(
        private readonly AuthArea $authArea,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->authArea;
    }

    /** Every area of the project, the default one first, with its targets, its logins and the
     *  viewer's own selection (`selections` holds at most the viewer's row). */
    public function list(Project $project, User $viewer): Collection
    {
        $this->ensureDefaultArea($project);

        return $this->getQuery()
            ->where('project_id', $project->id)
            ->with($this->viewerRelations($viewer))
            ->orderByDesc('is_default')
            ->orderBy('position')
            ->orderBy('id')
            ->get();
    }

    public function findForUser(User $user, string $id): AuthArea
    {
        /** @var AuthArea */
        return $this->getQuery()
            ->whereHas('project.members', fn ($q) => $q->where('user_id', $user->id))
            ->with('project')
            ->findOrFail($id);
    }

    public function create(Project $project, User $user, AuthAreaDTO $dto): AuthArea
    {
        $this->projectMemberService->assertCanEdit($project, $user);
        $this->validateTargets($project, $dto);

        $area = DB::transaction(function () use ($project, $dto): AuthArea {
            $this->ensureDefaultArea($project);
            $fields = $dto->toArray();
            /** @var AuthArea $area */
            $area = $this->getQuery()->create([
                'project_id' => $project->id,
                'name' => $fields['name'],
                'position' => $fields['position'] ?? $this->nextPosition($project),
                'is_default' => false,
            ]);
            $this->syncTargets($area, $dto);

            return $area;
        });

        return $this->withViewer($area, $user);
    }

    public function update(AuthArea $area, User $user, AuthAreaDTO $dto): AuthArea
    {
        $this->projectMemberService->assertCanEdit($area->project, $user);
        $this->validateBeforeUpdate($area, $dto);

        DB::transaction(function () use ($area, $dto): void {
            $area->update(array_intersect_key($dto->toArray(), array_flip(['name', 'position'])));
            $this->syncTargets($area, $dto);
        });

        return $this->withViewer($area, $user);
    }

    /** Its targets go back to *Everything else* (their rows cascade); its logins and everyone's
     *  selections of them go too. The default area can't be deleted (ADR 039 §1). */
    public function delete(AuthArea $area, User $user): void
    {
        $this->projectMemberService->assertCanEdit($area->project, $user);
        if ($area->is_default) {
            throw ValidationException::withMessages(['area' => ['"'.$area->name.'" covers every endpoint no other area does, so it can\'t be deleted.']]);
        }

        $area->delete();
    }

    /** Makes `$login` the active login of its area for `$user` only (ADR 039 §3): an upsert on the
     *  (user, area) unique index, like an environment selection (ADR 037 §1). Any member may switch. */
    public function activate(AuthLogin $login, User $user): AuthArea
    {
        AuthLoginSelection::query()->upsert(
            [[
                'user_id' => $user->id,
                'auth_area_id' => $login->auth_area_id,
                'auth_login_id' => $login->id,
            ]],
            ['user_id', 'auth_area_id'],
            ['auth_login_id'],
        );

        /** @var AuthArea $area */
        $area = $this->getQuery()->findOrFail($login->auth_area_id);

        return $this->withViewer($area, $user);
    }

    /** The project's *Everything else* area, created on first use for a project that has none yet
     *  (one made before this table existed is migrated; this covers the rest). The project row lock
     *  keeps two first uses from creating two. */
    public function ensureDefaultArea(Project $project): AuthArea
    {
        /** @var AuthArea|null $existing */
        $existing = $this->getQuery()->where('project_id', $project->id)->where('is_default', true)->first();
        if ($existing !== null) {
            return $existing;
        }

        return DB::transaction(function () use ($project): AuthArea {
            Project::query()->whereKey($project->id)->lockForUpdate()->first();
            /** @var AuthArea $area */
            $area = $this->getQuery()->firstOrCreate(
                ['project_id' => $project->id, 'is_default' => true],
                ['name' => AuthArea::DEFAULT_NAME, 'position' => 0],
            );
            $area->wasRecentlyCreated = false;

            return $area;
        });
    }

    public function withViewer(AuthArea $area, User $viewer): AuthArea
    {
        return $area->load($this->viewerRelations($viewer));
    }

    /** @return array<string|int, mixed> */
    private function viewerRelations(User $viewer): array
    {
        return [
            'targets',
            // The count feeds the login delete dialog; one grouped query for every login of the areas.
            'logins' => fn ($q) => $q->withCount('visibleSteps as steps_using_count'),
            'selections' => fn ($q) => $q->where('user_id', $viewer->id),
        ];
    }

    /** The folder paths (names from the root down) of every folder a login area of the project
     *  targets. The importer keeps an endpoint under one of them in it, so a sync never switches
     *  the login an endpoint sends or deletes the target. @return list<list<string>> */
    public function targetedFolderPaths(Project $project): array
    {
        $targeted = AuthAreaTarget::query()->where('project_id', $project->id)->whereNotNull('folder_id')->pluck('folder_id')->all();
        if ($targeted === []) {
            return [];
        }
        $folders = $project->folders()->get(['id', 'parent_id', 'name'])->keyBy('id');
        $paths = [];
        foreach ($targeted as $id) {
            $path = [];
            for ($folder = $folders->get($id); $folder !== null; $folder = $folders->get($folder->parent_id)) {
                array_unshift($path, $folder->name);
            }
            $paths[] = $path;
        }

        return $paths;
    }

    private function nextPosition(Project $project): int
    {
        return (int) $this->getQuery()->where('project_id', $project->id)->max('position') + 1;
    }

    /** Replaces the area's folder targets and endpoint targets with the lists provided. A folder or
     *  endpoint another area targeted moves to this one: each is a target of at most one area. */
    private function syncTargets(AuthArea $area, AuthAreaDTO $dto): void
    {
        $fields = $dto->toArray();
        foreach (['folder_ids' => 'folder_id', 'endpoint_ids' => 'endpoint_id'] as $key => $column) {
            if (! array_key_exists($key, $fields)) {
                continue;
            }
            $ids = $fields[$key] ?? [];
            $area->targets()->whereNotNull($column)->whereNotIn($column, $ids)->delete();
            $kept = $area->targets()->whereIn($column, $ids)->pluck($column)->all();
            $added = array_values(array_diff($ids, $kept));
            if ($added === []) {
                continue;
            }
            AuthAreaTarget::query()->where('project_id', $area->project_id)->whereIn($column, $added)->delete();
            foreach ($added as $id) {
                $area->targets()->create(['project_id' => $area->project_id, $column => $id]);
            }
        }
    }

    private function validateBeforeUpdate(AuthArea $area, AuthAreaDTO $dto): void
    {
        $fields = $dto->toArray();
        if ($area->is_default && (($fields['folder_ids'] ?? []) !== [] || ($fields['endpoint_ids'] ?? []) !== [])) {
            throw ValidationException::withMessages(['folder_ids' => ['"'.$area->name.'" covers every endpoint no other area does, so it has no folders or endpoints of its own.']]);
        }
        $this->validateTargets($area->project, $dto);
    }

    /** Targets are this project's folders and shared endpoints: an area is shared, so a member's
     *  local-only endpoint can't be one (ADR 037 §3). */
    private function validateTargets(Project $project, AuthAreaDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'folder_ids.*' => [Rule::exists('folders', 'id')->where('project_id', $project->id)],
            'endpoint_ids.*' => [Rule::exists('endpoints', 'id')->where('project_id', $project->id)->whereNull('local_owner_id')],
        ]);
    }
}
