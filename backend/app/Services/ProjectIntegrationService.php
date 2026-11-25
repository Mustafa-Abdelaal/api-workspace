<?php

namespace App\Services;

use App\DataTransferObjects\ProjectIntegrationDTO;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Source Sync integrations (ADR 027): every member may list them, only the project
 *  owner may create, rotate or delete one — a token writes contracts without any
 *  member check, so issuing one is the owner's call, like adding an editor. A project
 *  holds at most one (ADR 028 §1). */
class ProjectIntegrationService extends BaseService
{
    private const ONE_PER_PROJECT_MESSAGE = 'This project already has an integration.';

    public const RESERVED_KEY_MESSAGE = 'This key is reserved.';

    public function __construct(
        private readonly ProjectIntegration $projectIntegration,
        private readonly IntegrationContractService $integrationContractService,
    ) {}

    public function getModel(): Model
    {
        return $this->projectIntegration;
    }

    public function list(Project $project): Collection
    {
        return $this->getQuery()
            ->where('project_id', $project->id)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();
    }

    public function create(Project $project, User $actor, ProjectIntegrationDTO $dto): ProjectIntegration
    {
        $this->enforceOwner($project, $actor);
        $this->validateBeforeCreate($project, $actor, $dto);

        $token = $this->generateToken();

        // A concurrent create with the same key, or into the same project, passes
        // validateBeforeCreate too; the unique indexes stop the second insert, which then
        // gets the same 422 instead of a 500.
        try {
            /** @var ProjectIntegration $integration */
            $integration = $this->getQuery()->create([
                'project_id' => $project->id,
                'key' => $dto->key,
                'token_hash' => hash('sha256', $token),
                'token_last_four' => substr($token, -4),
                'created_by' => $actor->id,
            ]);
        } catch (UniqueConstraintViolationException) {
            throw $this->getQuery()->where('project_id', $project->id)->exists()
                ? ValidationException::withMessages(['project' => [self::ONE_PER_PROJECT_MESSAGE]])
                : ValidationException::withMessages(['key' => ['This key is already in use.']]);
        }
        $integration->plainToken = $token;

        return $integration;
    }

    /** The project owner only; anyone else — member or not — gets a 404, as the owner-only
     *  member endpoints do. */
    public function findWithOwnerCheck(User $actor, string $id): ProjectIntegration
    {
        /** @var ProjectIntegration $integration */
        $integration = $this->getQuery()->with('project')->findOrFail($id);
        $this->enforceOwner($integration->project, $actor);

        return $integration;
    }

    /** Any member of the integration's project; anyone else gets a 404 (hide-existence). */
    public function findForMember(User $actor, string $id): ProjectIntegration
    {
        /** @var ProjectIntegration */
        return $this->getQuery()
            ->with('project')
            ->whereHas('project.members', fn ($q) => $q->where('user_id', $actor->id))
            ->findOrFail($id);
    }

    /** Replaces the hash at once, so the previous token stops authenticating immediately. */
    public function rotateToken(ProjectIntegration $integration, User $actor): ProjectIntegration
    {
        $this->enforceOwner($integration->project, $actor);

        $token = $this->generateToken();
        $integration->update([
            'token_hash' => hash('sha256', $token),
            'token_last_four' => substr($token, -4),
        ]);
        $integration->plainToken = $token;

        return $integration;
    }

    public function delete(ProjectIntegration $integration, User $actor): void
    {
        $this->enforceOwner($integration->project, $actor);
        $integration->delete();
    }

    /** Removes one source's stored contract (ADR 031 §6), owner only like the rest of integration
     *  management. */
    public function deleteContract(ProjectIntegration $integration, string $contractId, User $actor, bool $allowMassDelete): void
    {
        $this->enforceOwner($integration->project, $actor);
        $this->integrationContractService->deleteForIntegration($integration, $contractId, $actor, $allowMassDelete);
    }

    /** What removing the contract would delete and detach (ADR 037 §5), for the confirm dialog.
     *  @return array{deleted: list<array{key: string, name: string}>, detached_steps: list<array<string, string>>, synced: int, mass_delete: bool} */
    public function previewContractRemoval(ProjectIntegration $integration, string $contractId, User $actor): array
    {
        $this->enforceOwner($integration->project, $actor);

        return $this->integrationContractService->previewRemovalForIntegration($integration, $contractId, $actor);
    }

    /** One integration per project; keys are unique across every project (the key alone must
     *  identify the project the sender pushes to), so a key held by another project is
     *  rejected too. */
    protected function validateBeforeCreate(Project $project, User $actor, ProjectIntegrationDTO $dto): void
    {
        // The official project's key is reserved: only an admin (the `postboy:official-project`
        // command) may create it, or any owner could make every account join their project.
        if ($dto->key === OfficialProjectService::officialKey() && ! $actor->is_admin) {
            throw ValidationException::withMessages(['key' => [self::RESERVED_KEY_MESSAGE]]);
        }

        Validator::validate(['project' => $project->id], [
            'project' => [Rule::unique('project_integrations', 'project_id')],
        ], [
            'project.unique' => self::ONE_PER_PROJECT_MESSAGE,
        ]);

        Validator::validate($dto->toArray(), [
            'key' => [Rule::unique('project_integrations', 'key')],
        ], [
            'key.unique' => 'This key is already in use.',
        ]);
    }

    /** The push credential check (ADR 027 §4): an unknown key and a wrong or missing token are
     *  indistinguishable to the caller, so keys can't be probed. */
    public function authenticate(string $key, ?string $token): ?ProjectIntegration
    {
        /** @var ProjectIntegration|null $integration */
        $integration = $this->getQuery()->where('key', $key)->first();
        if ($integration === null || $token === null || ! hash_equals($integration->token_hash, hash('sha256', $token))) {
            return null;
        }

        return $integration;
    }

    /** Import path (ADR 038 §1): whether the project has an integration, which makes every row an
     *  import made in it source-managed. */
    public function existsForImport(Project $project): bool
    {
        return $this->getQuery()->where('project_id', $project->id)->exists();
    }

    /** The last push that wasn't a dry run (ADR 028 §5); there is no run history. */
    public function recordPush(ProjectIntegration $integration, string $status, ?array $summary, ?array $source, ?string $error): void
    {
        $integration->update([
            'last_synced_at' => now(),
            'last_status' => $status,
            'last_summary' => $summary,
            'last_source' => $source,
            'last_error' => $error,
        ]);
    }

    private function generateToken(): string
    {
        return 'pbi_'.Str::random(40);
    }

    private function enforceOwner(Project $project, User $actor): void
    {
        if ($project->created_by !== $actor->id) {
            throw new ModelNotFoundException;
        }
    }
}
