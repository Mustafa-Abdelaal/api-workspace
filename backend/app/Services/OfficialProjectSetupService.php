<?php

namespace App\Services;

use App\DataTransferObjects\ProjectDTO;
use App\DataTransferObjects\ProjectIntegrationDTO;
use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/** Creates the official "Postboy API" project and its integration once per instance (idempotent). */
class OfficialProjectSetupService extends BaseService
{
    /** The token name the Default login asks for, so a member's tokens there are told apart from the generic `postboy-login` one. */
    private const LOGIN_DEVICE_NAME = 'postboy-api-project';

    public function __construct(
        private readonly ProjectIntegration $projectIntegration,
        private readonly OfficialProjectService $officialProjectService,
        private readonly ProjectService $projectService,
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly AuthLoginService $authLoginService,
        private readonly ProjectVariableService $projectVariableService,
        private readonly OfficialProjectWorkflowService $officialProjectWorkflowService,
    ) {}

    public function getModel(): Model
    {
        return $this->projectIntegration;
    }

    /** @return array{project: Project, code: string|null} `code` is the project code, set only on the run that creates the integration (it is never shown again). */
    public function ensure(User $owner): array
    {
        $existing = $this->officialProjectService->officialProject();

        if ($existing !== null) {
            $this->ensureLoginAndVariables($existing);
            $this->officialProjectWorkflowService->ensureStarterWorkflows($existing, $owner);

            return ['project' => $existing, 'code' => null];
        }

        return DB::transaction(function () use ($owner): array {
            $project = $this->projectService->create($owner, ProjectDTO::fromArray([
                'name' => (string) config('postboy.official_project_name'),
                'description' => (string) config('postboy.official_project_description'),
            ]));
            $integration = $this->projectIntegrationService->create(
                $project,
                $owner,
                ProjectIntegrationDTO::fromArray(['key' => (string) config('postboy.official_integration_key')]),
            );

            $this->ensureLoginAndVariables($project);
            $this->officialProjectWorkflowService->ensureStarterWorkflows($project, $owner);

            return ['project' => $project, 'code' => $integration->plainToken];
        });
    }

    /**
     * Default Auth logs in through `POST /api/auth/login` with each member's own account: `email`,
     * `password`, `syncCode` and `integrationKey` are project variables with an empty shared value
     * that each member fills with a personal value (owner preference 8). The login also sends a fixed
     * `device_name` extra body field, which names the token it creates. Only empty fields and missing variables are
     * filled, so a rerun creates nothing twice and overwrites no one's edit. The login and sync
     * endpoints exist only once the first deploy push has synced them; the deploy runs this command
     * (`--existing-only`) right after each push, so the first push's deploy links them (DEPLOYMENT.md §11).
     */
    private function ensureLoginAndVariables(Project $project): void
    {
        $this->projectVariableService->createIfMissingForImport($project, 'email', '');
        $this->projectVariableService->createIfMissingForImport($project, 'integrationKey', '');
        $this->projectVariableService->createIfMissingForImport($project, 'password', '', isSecret: true);
        $this->projectVariableService->createIfMissingForImport($project, 'syncCode', '', isSecret: true);

        // The sync route takes a sync code, not a login token. Only an endpoint nobody has given auth
        // yet is set: the import never writes auth after create (ADR 038 §6), so this sticks.
        $project->endpoints()
            ->where('method', 'PUT')
            ->where('path', '/integrations/:key/sync')
            ->whereNull('local_owner_id')
            ->whereIn('auth_type', [AuthType::None->value, AuthType::Inherit->value])
            ->whereNull('auth_config')
            ->get()
            ->each(fn (Endpoint $endpoint) => $endpoint->update([
                'auth_type' => AuthType::Bearer,
                'auth_config' => ['token' => '{{syncCode}}'],
            ]));

        $loginEndpointId = $project->endpoints()
            ->where('method', 'POST')
            ->where('path', '/auth/login')
            ->whereNull('local_owner_id')
            ->value('id');

        $tokenVariable = $this->authLoginService->defaultLoginFor($project)->token_variable_key;
        $this->authLoginService->fillDefaultLogin($project, array_filter([
            'auth_type' => 'bearer',
            'auth_config' => ['token' => '{{'.$tokenVariable.'}}'],
            'username' => '{{email}}',
            'password' => '{{password}}',
            'username_field' => 'email',
            'password_field' => 'password',
            'token_path' => 'token',
            'extra_fields' => [['key' => 'device_name', 'value' => self::LOGIN_DEVICE_NAME]],
            'login_endpoint_id' => $loginEndpointId,
        ], fn (mixed $value): bool => $value !== null));
    }
}
