<?php

namespace App\Http\Controllers;

use App\DataTransferObjects\OpenApiImportDTO;
use App\Http\Requests\SyncIntegrationRequest;
use App\Http\Resources\OpenApiImportResultResource;
use App\Models\IntegrationUserToken;
use App\Models\ProjectIntegration;
use App\Services\OpenApiImportService;

/** `PUT /api/integrations/{key}/sync` — the push. `AuthenticateIntegration` has already resolved
 *  the integration from its key and code, and the member when the code is a personal one. */
class IntegrationSyncController extends BaseController
{
    public function __construct(
        private readonly OpenApiImportService $openApiImportService,
    ) {}

    public function __invoke(SyncIntegrationRequest $request): OpenApiImportResultResource
    {
        /** @var ProjectIntegration $integration */
        $integration = $request->attributes->get('integration');
        $userToken = $request->attributes->get('integrationUserToken');
        $dto = OpenApiImportDTO::fromArray($request->validated());

        return new OpenApiImportResultResource(
            $userToken instanceof IntegrationUserToken
                ? $this->openApiImportService->importForPersonalCode($userToken, $dto)
                : $this->openApiImportService->importForIntegration($integration, $dto)
        );
    }
}
