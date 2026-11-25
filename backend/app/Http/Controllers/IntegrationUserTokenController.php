<?php

namespace App\Http\Controllers;

use App\Http\Resources\IntegrationUserTokenResource;
use App\Services\IntegrationUserTokenService;
use App\Services\ProjectIntegrationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

/** Personal sync codes (ADR 037 §2). */
class IntegrationUserTokenController extends BaseController
{
    public function __construct(
        private readonly IntegrationUserTokenService $integrationUserTokenService,
        private readonly ProjectIntegrationService $projectIntegrationService,
    ) {}

    /**
     * List personal sync codes.
     *
     * Returns the signed-in member's personal sync code for the integration (shown masked). Any
     * member of the project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $integration): AnonymousResourceCollection
    {
        $integration = $this->projectIntegrationService->findForMember($request->user(), $integration);

        return IntegrationUserTokenResource::collection(
            $this->integrationUserTokenService->list($integration, $request->user())
        );
    }

    /**
     * Create a personal sync code.
     *
     * Creates the member's personal sync code, shown in full once. It pushes only to the member's
     * private local environment. Needs the right to edit the project.
     */
    public function store(Request $request, string $integration): JsonResponse
    {
        $integration = $this->projectIntegrationService->findForMember($request->user(), $integration);
        $resource = new IntegrationUserTokenResource(
            $this->integrationUserTokenService->create($integration, $request->user())
        );

        return $resource->response()->setStatusCode(201);
    }

    /**
     * Rotate a personal sync code.
     *
     * Replaces the code with a new one, shown once; the old one stops working at once. Only its
     * owner may rotate it.
     */
    public function rotate(Request $request, string $userToken): IntegrationUserTokenResource
    {
        $userToken = $this->integrationUserTokenService->findForActor($request->user(), $userToken);

        return new IntegrationUserTokenResource(
            $this->integrationUserTokenService->rotate($userToken, $request->user())
        );
    }

    /**
     * Delete a personal sync code.
     *
     * Revokes the code and answers 204. Only its owner may delete it.
     */
    public function destroy(Request $request, string $userToken): Response
    {
        $userToken = $this->integrationUserTokenService->findForActor($request->user(), $userToken);
        $this->integrationUserTokenService->revoke($userToken, $request->user());

        return response()->noContent();
    }
}
