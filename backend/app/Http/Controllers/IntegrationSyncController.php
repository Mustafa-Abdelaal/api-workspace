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

    /**
     * Push a contract into a project (sync).
     *
     * The Source Sync push: send the complete OpenAPI document of an API as spec and Postboy
     * creates, updates and (once no source holds them any more) deletes the project's synced
     * endpoints. Authenticate with the integration's sync code as Authorization: Bearer pbi_...
     * (project code) or pbu_... (a member's personal code), not with a user token. Send dry_run:
     * true first to see what would change; a push that would delete too many endpoints answers 409
     * unless allow_mass_delete is true. A wrong code answers 401, an invalid document 422, and
     * more than 30 pushes a minute 429.
     */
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
