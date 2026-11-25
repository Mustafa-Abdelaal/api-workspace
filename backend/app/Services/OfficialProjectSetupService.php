<?php

namespace App\Services;

use App\DataTransferObjects\ProjectDTO;
use App\DataTransferObjects\ProjectIntegrationDTO;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/** Creates the official "Postboy API" project and its integration once per instance (idempotent). */
class OfficialProjectSetupService extends BaseService
{
    public function __construct(
        private readonly ProjectIntegration $projectIntegration,
        private readonly OfficialProjectService $officialProjectService,
        private readonly ProjectService $projectService,
        private readonly ProjectIntegrationService $projectIntegrationService,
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

            return ['project' => $project, 'code' => $integration->plainToken];
        });
    }
}
