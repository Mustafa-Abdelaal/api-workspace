<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\OpenApiImportDTO;
use App\Http\Requests\SyncIntegrationRequest;
use App\Http\Resources\OpenApiImportResultResource;
use App\Models\ProjectIntegration;
use App\Services\OpenApiImportService;

/** `PUT /api/integrations/{key}/sync` — the push. `AuthenticateIntegration` has already resolved
 *  the integration from its key and token. */
class IntegrationSyncController extends BaseController
{
    public function __construct(
        private readonly OpenApiImportService $openApiImportService,
    ) {}

    public function __invoke(SyncIntegrationRequest $request): OpenApiImportResultResource
    {
        /** @var ProjectIntegration $integration */
        $integration = $request->attributes->get('integration');

        return new OpenApiImportResultResource(
            $this->openApiImportService->importForIntegration(
                $integration,
                OpenApiImportDTO::fromArray($request->validated()),
            )
        );
    }
}
