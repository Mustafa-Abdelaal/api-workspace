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

    public function index(Request $request, string $integration): AnonymousResourceCollection
    {
        $integration = $this->projectIntegrationService->findForMember($request->user(), $integration);

        return IntegrationUserTokenResource::collection(
            $this->integrationUserTokenService->list($integration, $request->user())
        );
    }

    public function store(Request $request, string $integration): JsonResponse
    {
        $integration = $this->projectIntegrationService->findForMember($request->user(), $integration);
        $resource = new IntegrationUserTokenResource(
            $this->integrationUserTokenService->create($integration, $request->user())
        );

        return $resource->response()->setStatusCode(201);
    }

    public function rotate(Request $request, string $userToken): IntegrationUserTokenResource
    {
        $userToken = $this->integrationUserTokenService->findForActor($request->user(), $userToken);

        return new IntegrationUserTokenResource(
            $this->integrationUserTokenService->rotate($userToken, $request->user())
        );
    }

    public function destroy(Request $request, string $userToken): Response
    {
        $userToken = $this->integrationUserTokenService->findForActor($request->user(), $userToken);
        $this->integrationUserTokenService->revoke($userToken, $request->user());

        return response()->noContent();
    }
}
