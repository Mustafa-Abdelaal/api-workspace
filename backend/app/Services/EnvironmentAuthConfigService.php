<?php

namespace App\Services;

use App\DataTransferObjects\EnvironmentAuthConfigDTO;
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
        $this->projectMemberService->assertCanEdit($environment->project, $user);
        $this->validateBeforeUpdate($environment, $dto);

        $config = $this->findForEnvironment($environment);
        $attributes = $dto->toArray();
        // Picking a login endpoint clears the note that sync deleted the last one (ADR 037 §5).
        if (($attributes['login_endpoint_id'] ?? null) !== null) {
            $attributes['login_endpoint_detached_from'] = null;
        }
        $config->update($attributes);

        return $config;
    }

    protected function validateBeforeUpdate(Environment $environment, EnvironmentAuthConfigDTO $dto): void
    {
        Validator::validate($dto->toArray(), [
            // A shared environment's login endpoint is shared; a local one may also use its owner's
            // local-only endpoints (ADR 037 §3).
            'login_endpoint_id' => ['nullable', Rule::exists('endpoints', 'id')
                ->where('project_id', $environment->project_id)
                ->where(fn ($q) => $q->whereNull('local_owner_id')->orWhere('local_owner_id', $environment->owner_id))],
        ]);
    }
}
