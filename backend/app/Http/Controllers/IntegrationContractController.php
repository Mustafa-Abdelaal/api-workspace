<?php

namespace App\Http\Controllers;

use App\Http\Requests\DestroyIntegrationContractRequest;
use App\Http\Resources\ContractRemovalPreviewResource;
use App\Http\Resources\EndpointSourceContractResource;
use App\Http\Resources\IntegrationReadinessResource;
use App\Http\Resources\SourceEnvironmentsResource;
use App\Services\EndpointService;
use App\Services\IntegrationContractService;
use App\Services\ProjectIntegrationService;
use App\Services\ProjectService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

/** Each push source's stored contract (ADR 031 §6): members read presence and one endpoint across
 *  environments; the project owner previews and removes a source (ADR 037 §5). */
class IntegrationContractController extends BaseController
{
    public function __construct(
        private readonly IntegrationContractService $integrationContractService,
        private readonly ProjectIntegrationService $projectIntegrationService,
        private readonly ProjectService $projectService,
        private readonly EndpointService $endpointService,
    ) {}

    /**
     * List a project's push sources.
     *
     * Returns every source (an environment, or the manual push) that has pushed a contract into
     * the project, with when it last pushed. Any member of the project can read it; a project you
     * are not a member of answers 404.
     */
    public function indexForProject(Request $request, string $project): SourceEnvironmentsResource
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return new SourceEnvironmentsResource($this->integrationContractService->listForProject($project, $request->user()));
    }

    /**
     * Show which sources have an endpoint.
     *
     * Returns, for one endpoint, each push source's stored contract for it, so the UI can show
     * field-level differences between environments. Any member of the project can read it; a
     * project you are not a member of answers 404.
     */
    public function indexForEndpoint(Request $request, string $endpoint): AnonymousResourceCollection
    {
        $endpoint = $this->endpointService->findForUser($request->user(), $endpoint);

        return EndpointSourceContractResource::collection($this->integrationContractService->listForEndpoint($endpoint, $request->user()));
    }

    /**
     * Show what an integration's last push is missing.
     *
     * Counts, in the integration's most recent shared push, the endpoints with no description, the
     * request fields with no example and the endpoints with no response shape, each with up to 50 of
     * its endpoints. Any member of the project can read it; anyone else gets 404.
     */
    public function readiness(Request $request, string $integration): IntegrationReadinessResource
    {
        $integration = $this->projectIntegrationService->findForMember($request->user(), $integration);

        return new IntegrationReadinessResource($this->integrationContractService->readinessForIntegration($integration));
    }

    /**
     * Preview removing a source's contract.
     *
     * Reports what deleting the source's stored contract would delete or keep, without changing
     * anything. Only the project owner may call it.
     */
    public function removalPreview(Request $request, string $integration, string $contract): ContractRemovalPreviewResource
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);

        return new ContractRemovalPreviewResource($this->projectIntegrationService->previewContractRemoval($integration, $contract, $request->user()));
    }

    /**
     * Remove a source's contract.
     *
     * Deletes the source's stored contract; endpoints that no other source holds are deleted with
     * it. Only the project owner may call it.
     */
    public function destroy(DestroyIntegrationContractRequest $request, string $integration, string $contract): Response
    {
        $integration = $this->projectIntegrationService->findWithOwnerCheck($request->user(), $integration);
        $this->projectIntegrationService->deleteContract($integration, $contract, $request->user(), $request->boolean('allow_mass_delete'));

        return response()->noContent();
    }
}
