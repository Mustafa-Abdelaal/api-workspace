<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\FolderDTO;
use App\Http\Requests\StoreFolderRequest;
use App\Http\Requests\UpdateFolderRequest;
use App\Http\Resources\FolderResource;
use App\Services\FolderService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;

class FolderController extends BaseController
{
    public function __construct(
        private readonly FolderService $folderService,
        private readonly ProjectService $projectService,
    ) {}

    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return FolderResource::collection(
            $this->folderService->list($project)
        );
    }

    public function store(StoreFolderRequest $request, string $project): JsonResponse
    {
        $project = $this->projectService->findForUser($request->user(), $project);
        $folder = $this->folderService->create(
            $project,
            $request->user(),
            FolderDTO::fromArray($request->validated())
        );
        $resource = new FolderResource($folder);

        return $resource->response()->setStatusCode(201);
    }

    public function show(Request $request, string $folder): FolderResource
    {
        return new FolderResource(
            $this->folderService->findForUser($request->user(), $folder)
        );
    }

    public function update(UpdateFolderRequest $request, string $folder): FolderResource
    {
        $model = $this->folderService->update(
            $this->folderService->findForUser($request->user(), $folder),
            $request->user(),
            FolderDTO::fromArray($request->validated())
        );

        return new FolderResource($model);
    }

    public function destroy(Request $request, string $folder): Response
    {
        $this->folderService->delete(
            $this->folderService->findForUser($request->user(), $folder),
            $request->user()
        );

        return response()->noContent();
    }
}
