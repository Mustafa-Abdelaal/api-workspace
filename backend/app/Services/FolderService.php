<?php

namespace App\Services;

use App\DataTransferObjects\FolderDTO;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class FolderService extends BaseService
{
    /** Past this many ancestor levels the sidebar tree becomes unreadable/unusable
     * regardless of any client-side affordance (audit: "unreadable from depth 6,
     * structurally broken from depth 11") — the API must not be able to outrun the UI. */
    private const MAX_DEPTH = 20;

    public function __construct(
        private readonly Folder $folder,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->folder;
    }

    public function list(Project $project): Collection
    {
        return $project->folders()->orderBy('order')->get();
    }

    public function create(Project $project, User $user, FolderDTO $dto): Folder
    {
        $this->projectMemberService->assertCanEdit($project, $user);
        $this->validateBeforeCreate($project, $dto);

        return $project->folders()->create($dto->toArray());
    }

    public function findForUser(User $user, string $id): Folder
    {
        /** @var Folder */
        return $this->getQuery()
            ->whereHas('project', fn ($q) => $q->whereHas('members', fn ($q2) => $q2->where('user_id', $user->id)))
            ->findOrFail($id);
    }

    public function update(Folder $folder, User $user, FolderDTO $dto): Folder
    {
        $this->projectMemberService->assertCanEdit($folder->project, $user);

        return DB::transaction(function () use ($folder, $dto) {
            // Lock the row being moved before re-validating so a concurrent PATCH on the
            // same folder (e.g. two requests re-parenting A->B and B->A at once) serializes
            // instead of both reading pre-write state and both passing assertNoCycle.
            /** @var Folder $locked */
            $locked = $this->getQuery()->whereKey($folder->id)->lockForUpdate()->firstOrFail();

            $this->validateBeforeUpdate($locked, $dto);
            $locked->update($dto->toArray());

            return $locked;
        });
    }

    public function delete(Folder $folder, User $user): void
    {
        $this->projectMemberService->assertCanEdit($folder->project, $user);
        $folder->delete();
    }

    /** Integration path (ADR 027 §3): the folder named `$name` under `$parentId` (null = the
     *  project root), created last among its siblings when there is none (ADR 028 §4). */
    public function findOrCreateForIntegration(ProjectIntegration $integration, ?string $parentId, string $name): Folder
    {
        /** @var Folder|null $folder */
        $folder = $this->getQuery()
            ->where('project_id', $integration->project_id)
            ->where('parent_id', $parentId)
            ->where('name', $name)
            ->orderBy('order')
            ->first();
        if ($folder !== null) {
            return $folder;
        }

        /** @var Project $project */
        $project = $integration->project;
        $dto = FolderDTO::fromArray(['name' => $name, 'parent_id' => $parentId]);
        $this->validateBeforeCreate($project, $dto);
        $maxOrder = $project->folders()->where('parent_id', $parentId)->max('order') ?? -1;

        return $project->folders()->create([...$dto->toArray(), 'order' => $maxOrder + 1]);
    }

    protected function validateBeforeCreate(Project $project, FolderDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $project->id)],
        ]);

        if ($dto->parentId !== null) {
            $this->assertWithinDepthLimit($dto->parentId);
        }
    }

    protected function validateBeforeUpdate(Folder $folder, FolderDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $folder->project_id)],
        ]);

        if (array_key_exists('parent_id', $dto->toArray()) && $dto->parentId !== null) {
            $this->assertNoCycle($folder, $dto->parentId);
            $this->assertWithinDepthLimit($dto->parentId);
        }
    }

    /** Rejects a parent whose own ancestor chain is already at {@see self::MAX_DEPTH} —
     * without this, `assertNoCycle`'s cycle-safe walk still lets the API accept unbounded
     * nesting the frontend tree cannot render (audit: 32+ levels accepted server-side). */
    private function assertWithinDepthLimit(string $newParentId): void
    {
        $depth = 0;
        $current = $this->getQuery()->find($newParentId);
        while ($current !== null) {
            $depth++;
            if ($depth >= self::MAX_DEPTH) {
                throw ValidationException::withMessages([
                    'parent_id' => ['Folders cannot be nested more than '.self::MAX_DEPTH.' levels deep.'],
                ]);
            }
            $current = $current->parent_id !== null ? $this->getQuery()->find($current->parent_id) : null;
        }
    }

    private function assertNoCycle(Folder $folder, string $newParentId): void
    {
        if ($newParentId === $folder->id) {
            throw ValidationException::withMessages([
                'parent_id' => ['A folder cannot be its own parent.'],
            ]);
        }

        // A pre-existing cycle in the data (two folders parenting each other) would make
        // this ancestor walk loop forever, holding a PHP worker until max_execution_time
        // and stalling every other request behind it. Track visited ids so a corrupt
        // chain fails closed with a 422 instead of spinning.
        //
        // Each visited row is locked (FOR UPDATE, within update()'s transaction) as it's
        // read, not just found — otherwise a second concurrent re-parent walking the same
        // chain in the opposite direction (A->B while this one does B->A) would read the
        // same pre-write snapshot and both would pass. Locking forces the second walk to
        // wait until the first commits, so it sees the real, just-written parent_id.
        $visited = [];
        $current = $this->getQuery()->whereKey($newParentId)->lockForUpdate()->first();
        while ($current !== null) {
            if ($current->id === $folder->id || isset($visited[$current->id])) {
                throw ValidationException::withMessages([
                    'parent_id' => ['A folder cannot be moved into one of its own sub-folders.'],
                ]);
            }
            $visited[$current->id] = true;
            $current = $current->parent_id !== null
                ? $this->getQuery()->whereKey($current->parent_id)->lockForUpdate()->first()
                : null;
        }
    }
}
