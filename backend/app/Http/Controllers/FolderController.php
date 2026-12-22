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

    /**
     * List folders.
     *
     * Returns every folder in the project, in the order the app shows them. Any member of the
     * project can read it; a project you are not a member of answers 404.
     */
    public function index(Request $request, string $project): AnonymousResourceCollection
    {
        $project = $this->projectService->findForUser($request->user(), $project);

        return FolderResource::collection(
            $this->folderService->list($project)
        );
    }

    /**
     * Create a folder.
     *
     * Adds a folder in the project and returns it. The body is validated first; a failed check
     * answers 422 with the field errors. Needs the right to edit the project; a project you are
     * not a member of, or may not edit, answers 404.
     */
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

    /**
     * Show a folder.
     *
     * Returns one folder with its current values. Any member of the project can read it; a project
     * you are not a member of answers 404.
     */
    public function show(Request $request, string $folder): FolderResource
    {
        return new FolderResource(
            $this->folderService->findForUser($request->user(), $folder)
        );
    }

    /**
     * Update a folder.
     *
     * Changes the sent fields of the folder and returns it. Fields left out stay as they are; a
     * failed check answers 422. Needs the right to edit the project; a project you are not a
     * member of, or may not edit, answers 404.
     */
    public function update(UpdateFolderRequest $request, string $folder): FolderResource
    {
        $model = $this->folderService->update(
            $this->folderService->findForUser($request->user(), $folder),
            $request->user(),
            FolderDTO::fromArray($request->validated())
        );

        return new FolderResource($model);
    }

    /**
     * Duplicate a folder.
     *
     * Copies the folder with its subfolders and their shared endpoints, places the copy after the
     * original, and returns the new top folder. Local-only endpoints are not copied. Needs the
     * right to edit the project; a project you are not a member of, or may not edit, answers 404.
     */
    public function duplicate(Request $request, string $folder): JsonResponse
    {
        $copy = $this->folderService->duplicate(
            $this->folderService->findForUser($request->user(), $folder),
            $request->user()
        );

        return (new FolderResource($copy))->response()->setStatusCode(201);
    }

    /**
     * Delete a folder.
     *
     * Removes the folder for good and answers 204 with no body. Needs the right to edit the
     * project; a project you are not a member of, or may not edit, answers 404.
     */
    public function destroy(Request $request, string $folder): Response
    {
        $this->folderService->delete(
            $this->folderService->findForUser($request->user(), $folder),
            $request->user()
        );

        return response()->noContent();
    }
}
