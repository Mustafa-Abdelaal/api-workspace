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

    /**
     * Import an OpenAPI file into a project.
     *
     * The manual twin of the sync push: the same importer, run as the signed-in user, on an OpenAPI
     * document of up to 10 MB. Needs the right to edit the project (checked under the import's lock);
     * a project you may not edit answers 404 and an invalid document 422.
     */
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

    /**
     * Import an OpenAPI file into a new project.
     *
     * Creates a project owned by the signed-in user and imports the OpenAPI document into it in one
     * transaction, so a failed import leaves no empty project behind. Documents up to 10 MB; an
     * invalid one answers 422.
     */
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
