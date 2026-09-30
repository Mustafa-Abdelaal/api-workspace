<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\OpenApiImportDTO;
use App\DataTransferObjects\ProjectDTO;
use App\Http\Requests\ImportOpenApiIntoNewProjectRequest;
use App\Http\Requests\ImportOpenApiRequest;
use App\Http\Resources\OpenApiFileImportResultResource;
use App\Services\OpenApiImportService;
use App\Services\ProjectService;
use Illuminate\Support\Arr;

/** The OpenAPI file import (ADR 028 §1): the push's importer, acting as the signed-in user. */
class OpenApiImportController extends BaseController
{
    public function __construct(
        private readonly OpenApiImportService $openApiImportService,
        private readonly ProjectService $projectService,
    ) {}

    /** `POST /api/projects/{project}/openapi-import` — edit rights are checked under the import's lock. */
    public function store(ImportOpenApiRequest $request, string $project): OpenApiFileImportResultResource
    {
        return new OpenApiFileImportResultResource(
            $this->openApiImportService->importForUser(
                $this->projectService->findForUser($request->user(), $project),
                $request->user(),
                OpenApiImportDTO::fromArray($request->validated()),
            )
        );
    }

    /** `POST /api/openapi-import` — creates the project and imports into it in one transaction. */
    public function storeIntoNewProject(ImportOpenApiIntoNewProjectRequest $request): OpenApiFileImportResultResource
    {
        $validated = $request->validated();

        return new OpenApiFileImportResultResource(
            $this->openApiImportService->importIntoNewProject(
                $request->user(),
                ProjectDTO::fromArray(['name' => $validated['name']]),
                OpenApiImportDTO::fromArray(Arr::except($validated, ['name'])),
            )
        );
    }
}
