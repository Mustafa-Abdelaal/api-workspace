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

        if ($dto->parentId !== null) {
            $this->enforceMaxDepth($dto->parentId);
        }
    }

    protected function validateBeforeUpdate(Folder $folder, FolderDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'parent_id' => ['nullable', Rule::exists('folders', 'id')->where('project_id', $folder->project_id)],
        ]);

        if (array_key_exists('parent_id', $dto->toArray()) && $dto->parentId !== null) {
            $this->enforceMaxDepth($dto->parentId);
        }
    }

    private function enforceMaxDepth(string $parentId): void
    {
        $parent = $this->getQuery()->find($parentId);

        if ($parent && $parent->parent_id !== null) {
            throw ValidationException::withMessages([
                'parent_id' => ['Maximum folder depth of 2 levels exceeded. A sub-folder cannot contain another sub-folder.'],
            ]);
        }
    }
}
