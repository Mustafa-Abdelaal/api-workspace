<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentAuthConfigDTO;
use App\Enums\ProjectRole;
use App\Models\Environment;
use App\Models\EnvironmentAuthConfig;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class EnvironmentAuthConfigService extends BaseService
{
    public function __construct(
        private readonly EnvironmentAuthConfig $environmentAuthConfig,
        private readonly ProjectMemberService $projectMemberService,
    ) {}

    public function getModel(): Model
    {
        return $this->environmentAuthConfig;
    }

    public function findForEnvironment(Environment $environment): EnvironmentAuthConfig
    {
        $config = $environment->authConfig()->firstOrCreate([]);

        if ($config->wasRecentlyCreated) {
            // Reload so nullable columns not present at insert time (login_endpoint_id,
            // token_path, username, password) are populated rather than "missing".
            $config->refresh();
        }

        // Auto-vivifying this singleton row is an implementation detail, not an HTTP
        // "created" event — reset the flag so JsonResource doesn't force a 201 on GET/PUT.
        $config->wasRecentlyCreated = false;

        return $config;
    }

    public function update(Environment $environment, User $user, EnvironmentAuthConfigDTO $dto): EnvironmentAuthConfig
    {
        $this->projectMemberService->assertRole($environment->project, $user, [ProjectRole::Owner, ProjectRole::Backend]);
        $this->validateBeforeUpdate($environment, $dto);

        $config = $this->findForEnvironment($environment);
        $config->update($dto->toArray());

        return $config;
    }

    protected function validateBeforeUpdate(Environment $environment, EnvironmentAuthConfigDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            'login_endpoint_id' => ['nullable', Rule::exists('endpoints', 'id')->where('project_id', $environment->project_id)],
        ]);
    }
}
