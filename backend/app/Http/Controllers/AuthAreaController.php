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

    /**
     * List a project's auth areas.
     *
     * Returns the project's auth areas, the named places that hold logins and the endpoints they
     * apply to. Any member of the project can read it; a project you are not a member of answers
     * 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return AuthAreaResource::collection(
            $this->authAreaService->list($project, $request->user())
        );
    }

    /**
     * Create an auth area.
     *
     * Adds an auth area in the project and returns it. The body is validated first; a failed check
     * answers 422 with the field errors. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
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

    /**
     * Show an auth area.
     *
     * Returns one auth area with its logins and the endpoints it covers. Any member of the project
     * can read it; a project you are not a member of answers 404.
     */
    public function show(Request $request, string $authArea): AuthAreaResource
    {
        $user = $request->user();

        return new AuthAreaResource(
            $this->authAreaService->withViewer($this->authAreaService->findForUser($user, $authArea), $user)
        );
    }

    /**
     * Update an auth area.
     *
     * Changes the sent fields of the auth area and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateAuthAreaRequest $request, string $authArea): AuthAreaResource
    {
        $area = $this->authAreaService->update(
            $this->authAreaService->findForUser($request->user(), $authArea),
            $request->user(),
            AuthAreaDTO::fromArray($request->validated())
        );

        return new AuthAreaResource($area);
    }

    /**
     * Delete an auth area.
     *
     * Removes the auth area for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $authArea): Response
    {
        $this->authAreaService->delete(
            $this->authAreaService->findForUser($request->user(), $authArea),
            $request->user()
        );

        return response()->noContent();
    }
}
