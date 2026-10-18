<?php

namespace App\Http\Controllers;

use App\Http\Resources\EndpointSourceContractResource;
use App\Http\Resources\SourceEnvironmentsResource;
use App\Services\EndpointService;
use App\Services\IntegrationContractService;
use App\Services\ProjectIntegrationService;
use App\Services\ProjectService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

/** Each push source's stored contract (ADR 031 §6): members read presence and one endpoint across
 *  environments; the project owner removes a source. */
class IntegrationContractController extends BaseController
{
    public function __construct(
        private readonly IntegrationContractService $integrationContractService,
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly ProjectService $projectService,
        private readonly EndpointService $endpointService,
    ) {}

    public function indexForProject(Request $request, string $project): SourceEnvironmentsResource
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return new SourceEnvironmentsResource($this->integrationContractService->listForProject($project, $request->user()));
    }

    public function indexForEndpoint(Request $request, string $endpoint): AnonymousResourceCollection
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);

        return EndpointSourceContractResource::collection($this->integrationContractService->listForEndpoint($endpoint, $request->user()));
    }

    public function destroy(Request $request, string $integration, string $contract): Response
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);
        $this->projectIntegrationService->deleteContract($integration, $contract, $request->user());

        return response()->noContent();
    }
}
