<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\AuthAreaDTO;
use App\Http\Requests\StoreAuthAreaRequest;
use App\Http\Requests\UpdateAuthAreaRequest;
use App\Http\Resources\AuthAreaResource;
use App\Services\AuthAreaService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class AuthAreaController extends BaseController
{
    public function __construct(
        private readonly AuthAreaService $authAreaService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return AuthAreaResource::collection(
            $this->authAreaService->list($project, $request->user())
        );
    }

    public function store(StoreAuthAreaRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $area = $this->authAreaService->create(
            $project,
            $request->user(),
            AuthAreaDTO::fromArray($request->validated())
        );
        $resource = new AuthAreaResource($area);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $authArea): AuthAreaResource
    {
        $user = $request->user();

        return new AuthAreaResource(
            $this->authAreaService->withViewer($this->authAreaService->findForUser($user, $authArea), $user)
        );
    }

    public function update(UpdateAuthAreaRequest $request, string $authArea): AuthAreaResource
    {
        $area = $this->authAreaService->update(
            $this->authAreaService->findForUser($request->user(), $authArea),
            $request->user(),
            AuthAreaDTO::fromArray($request->validated())
        );

        return new AuthAreaResource($area);
    }

    public function destroy(Request $request, string $authArea): Response
    {
        $this->authAreaService->delete(
            $this->authAreaService->findForUser($request->user(), $authArea),
            $request->user()
        );

        return response()->noContent();
    }
}
