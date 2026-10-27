<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\EnvironmentAuthConfigDTO;
use App\Http\Requests\UpdateEnvironmentAuthConfigRequest;
use App\Http\Resources\EnvironmentAuthConfigResource;
use App\Services\AuthLoginService;
use App\Services\EnvironmentService;
use Illuminate\Http\Request;

/** Today's Login Token Automation endpoints, kept for Postboy's own frontend and served from the
 *  project's *Default* login whichever environment they name (ADR 039 §10). */
class EnvironmentAuthConfigController extends BaseController
{
    public function __construct(
        private readonly AuthLoginService $authLoginService,
        private readonly EnvironmentService $environmentService,
    ) {}

    public function show(Request $request, string $environment): EnvironmentAuthConfigResource
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);

        return new EnvironmentAuthConfigResource(
            $this->authLoginService->defaultLoginFor($environment->project),
            $environment->id
        );
    }

    public function update(UpdateEnvironmentAuthConfigRequest $request, string $environment): EnvironmentAuthConfigResource
    {
        $environment = $this->environmentService->findForUser($request->user(), $environment);
        $login = $this->authLoginService->updateFromEnvironment(
            $environment,
            $request->user(),
            EnvironmentAuthConfigDTO::fromArray($request->validated())
        );

        return new EnvironmentAuthConfigResource($login, $environment->id);
    }
}
