<?php

namespace App\Services;

use App\DataTransferObjects\ProjectDTO;
use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;

class ProjectService extends BaseService
{
    public function __construct(
        private readonly Project $project,
        private readonly ProjectMemberService $projectMemberService,
        private readonly ProjectDefaultHeaderService $projectDefaultHeaderService,
        private readonly EnvironmentService $environmentService,
        private readonly AuthLoginService $authLoginService,
    ) {}

    /** The fields that live on the project's *Default* login now, not on the project (ADR 039 §10). */
    private const DEFAULT_AUTH_FIELDS = ['default_auth_type', 'default_auth_config'];

    public function getModel(): Model
    {
        return $this->project;
    }

    public function list(User $user): Collection
    {
        return $this->getQuery()
            ->with(['members', 'defaultAuthLogin', 'integration.createdBy', 'createdBy:id,name'])
            ->whereHas('members', fn ($q) => $q->where('user_id', $user->id))
            ->latest()
            ->get();
    }

    public function listAllForAdmin(): Collection
    {
        return $this->getQuery()
            ->with('createdBy:id,name,email')
            ->withCount(['endpoints', 'members', 'folders', 'environments', 'dtos'])
            ->orderBy('name')
            ->get();
    }

    public function findAny(string $id): Project
    {
        /** @var Project */
        return $this->getQuery()->findOrFail($id);
    }

    public function findAnyForAdmin(string $id): Project
    {
        /** @var Project */
        return $this->getQuery()
            ->with('createdBy:id,name,email')
            ->withCount(['endpoints', 'members', 'folders', 'environments', 'dtos'])
            ->findOrFail($id);
    }

    public function setVerified(Project $project, bool $verified): Project
    {
        // Deliberately not in $fillable — verification is only ever set via this
        // dedicated admin action, never through the regular project update endpoint.
        $project->forceFill(['is_verified' => $verified])->save();

        return $project;
    }

    public function create(User $user, ProjectDTO $dto): Project
    {
        $this->validateBeforeCreate($dto);

        $fields = $dto->toArray();
        $project = $user->projects()->create(array_diff_key($fields, array_flip(self::DEFAULT_AUTH_FIELDS)));

        $this->projectMemberService->createOwner($project, $user);
        $this->projectDefaultHeaderService->seedDefaults($project);
        $this->environmentService->seedDefaults($project);
        // Every project starts with *Everything else* and its Default login (ADR 039 §1).
        $login = $this->authLoginService->writeDefaultAuth($project, array_intersect_key($fields, array_flip(self::DEFAULT_AUTH_FIELDS)));

        return $project->load(['members', 'integration.createdBy', 'createdBy:id,name'])->setRelation('defaultAuthLogin', $login);
    }

    public function findForUser(User $user, string $id): Project
    {
        /** @var Project */
        return $this->getQuery()
            ->with(['members', 'defaultAuthLogin', 'integration.createdBy', 'createdBy:id,name'])
            ->whereHas('members', fn ($q) => $q->where('user_id', $user->id))
            ->findOrFail($id);
    }

    public function update(Project $project, User $user, ProjectDTO $dto): Project
    {
        $this->authorizeUpdate($project, $user, $dto);
        $this->validateBeforeUpdate($project, $dto);
        $fields = $dto->toArray();
        $project->update(array_diff_key($fields, array_flip(self::DEFAULT_AUTH_FIELDS)));
        $authFields = array_intersect_key($fields, array_flip(self::DEFAULT_AUTH_FIELDS));
        if ($authFields !== []) {
            // The written login as sent, like the project's own fields (MySQL re-orders a JSON column's keys).
            $project->setRelation('defaultAuthLogin', $this->authLoginService->writeDefaultAuth($project, $authFields));
        }

        return $project;
    }

    public function delete(User $user, Project $project): void
    {
        if ($project->created_by !== $user->id) {
            throw new ModelNotFoundException;
        }

        $project->delete();
    }

    /** Import path (ADR 028 §1): the push's project, row-locked so imports into one project run one
     *  at a time (ADR 028 §2). The integration token is the authorization (ADR 027 §3), so there is
     *  no edit check. Call inside a transaction. */
    public function lockForIntegration(ProjectIntegration $integration): Project
    {
        /** @var Project */
        return $this->getQuery()->whereKey($integration->project_id)->lockForUpdate()->firstOrFail();
    }

    /** Import path: the file import's project, row-locked like the push's, for a member who may edit
     *  it (ADR 025); 404 otherwise (hide-existence). Call inside a transaction. */
    public function lockForUser(Project $project, User $user): Project
    {
        /** @var Project $locked */
        $locked = $this->getQuery()->with('members')->whereKey($project->id)->lockForUpdate()->firstOrFail();
        $this->projectMemberService->assertCanEdit($locked, $user);

        return $locked;
    }

    /** Import path: a personal push's project (ADR 037 §2), row-locked like the push's. Its member
     *  must still be allowed to edit the project, re-checked at push time so a code generated before
     *  the edit right was withdrawn stops working; 403, since the code already proved who is
     *  pushing where. Call inside a transaction. */
    public function lockForPersonalCode(IntegrationUserToken $userToken): Project
    {
        /** @var Project $locked */
        $locked = $this->getQuery()->with('members')->whereKey($userToken->integration->project_id)->lockForUpdate()->firstOrFail();
        try {
            $this->projectMemberService->assertCanEdit($locked, $userToken->user);
        } catch (ModelNotFoundException) {
            throw new AccessDeniedHttpException('This personal code belongs to an account that can no longer edit the project.');
        }

        return $locked;
    }

    /** Import path: an absolute server URL seeds an empty base URL and never overwrites one. */
    public function seedBaseUrlForImport(Project $project, string $baseUrl): void
    {
        if ($project->base_url === null || $project->base_url === '') {
            $project->update(['base_url' => mb_substr($baseUrl, 0, 500)]);
        }
    }

    /** Name and Description are the owner's; Base URL and Default Auth (the Default login) are project
     *  content, so they follow the edit right (ADR 025). 404 either way (hide-existence). */
    private function authorizeUpdate(Project $project, User $user, ProjectDTO $dto): void
    {
        $fields = $dto->toArray();

        if (array_intersect_key($fields, array_flip(['name', 'description'])) !== [] && $project->created_by !== $user->id) {
            throw new ModelNotFoundException;
        }

        if (array_intersect_key($fields, array_flip(['base_url', ...self::DEFAULT_AUTH_FIELDS])) !== []) {
            $this->projectMemberService->assertCanEdit($project, $user);
        }
    }

    protected function validateBeforeCreate(ProjectDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'base_url' => ['nullable', 'string', 'max:500'],
            'default_auth_type' => ['nullable', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            'default_auth_config' => ['nullable', 'array'],
        ]);
    }

    protected function validateBeforeUpdate(Project $project, ProjectDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'base_url' => ['nullable', 'string', 'max:500'],
            'default_auth_type' => ['nullable', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            'default_auth_config' => ['nullable', 'array'],
        ]);
    }
}
