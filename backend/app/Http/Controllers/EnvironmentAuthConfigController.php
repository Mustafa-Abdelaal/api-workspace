<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EnvironmentAuthConfigDTO;
use App\Http\Requests\UpdateEnvironmentAuthConfigRequest;
use App\Http\Resources\EnvironmentAuthConfigResource;
use App\Services\EnvironmentAuthConfigService;
use App\Services\EnvironmentService;
use Illuminate\Http\Request;

class EnvironmentAuthConfigController extends BaseController
{
    public function __construct(
        private readonly EnvironmentAuthConfigService $environmentAuthConfigService,
        private readonly EnvironmentService $environmentService,
    ) {}

    public function show(Request $request, string $environment): EnvironmentAuthConfigResource
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);

        return new EnvironmentAuthConfigResource(
            $this->environmentAuthConfigService->findForEnvironment($environment)
        );
    }

    public function update(UpdateEnvironmentAuthConfigRequest $request, string $environment): EnvironmentAuthConfigResource
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);
        $config = $this->environmentAuthConfigService->update(
            $environment,
            $request->user(),
            EnvironmentAuthConfigDTO::fromArray($request->validated())
        );

        return new EnvironmentAuthConfigResource($config);
    }
}
