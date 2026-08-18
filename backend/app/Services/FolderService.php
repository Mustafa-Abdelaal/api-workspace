<?php

namespace App\Services;

use App\DataTransferObjects\FolderDTO;
use App\Enums\ProjectRole;
use App\Models\Folder;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class FolderService extends BaseService
{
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
        $this->projectMemberService->assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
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
        $this->projectMemberService->assertRole($folder->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeUpdate($folder, $dto);
        $folder->update($dto->toArray());

        return $folder;
    }

    public function delete(Folder $folder, User $user): void
    {
        $this->projectMemberService->assertRole($folder->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $folder->delete();
    }

    protected function validateBeforeCreate(Project $project, FolderDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $project->id)],
        ]);
    }

    protected function validateBeforeUpdate(Folder $folder, FolderDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $folder->project_id)],
        ]);

        if (array_key_exists('parent_id', $dto->toArray()) && $dto->parentId !== null) {
            $this->assertNoCycle($folder, $dto->parentId);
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
        $visited = [];
        $current = $this->getQuery()->find($newParentId);
        while ($current !== null) {
            if ($current->id === $folder->id || isset($visited[$current->id])) {
                throw ValidationException::withMessages([
                    'parent_id' => ['A folder cannot be moved into one of its own sub-folders.'],
                ]);
            }
            $visited[$current->id] = true;
            $current = $current->parent_id !== null ? $this->getQuery()->find($current->parent_id) : null;
        }
    }
}
