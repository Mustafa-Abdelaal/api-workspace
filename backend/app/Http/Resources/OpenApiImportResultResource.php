<?php

namespace App\Http\Resources;

use App\Services\SourceSync\ImportResult;
use App\Services\SyncDeletionService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** The import reply (wire contract, `docs/source-sync.md` §4): `warnings` is always empty, and
 *  `environment` echoes the push's (ADR 031 §1), `null` for the Manual push and the file import.
 *  `deleted`, `detached_steps` and `refused` report sync deletion (ADR 037 §5); a refused push is
 *  sent as a 409 with a top-level `message`, like the other errors. */
class OpenApiImportResultResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ImportResult $result */
        $result = $this->resource;

        return [
            'status' => $result->status,
            'environment' => $result->environment,
            'summary' => $result->summary,
            'changes' => $result->changes,
            'deleted' => $result->deleted,
            'detached_steps' => $result->detachedSteps,
            'refused' => $result->refused,
            // A dry run's hint that the real push, without `allow_mass_delete`, would be refused.
            'would_be_refused' => $result->wouldBeRefused,
            'warnings' => [],
        ];
    }

    public function with(Request $request): array
    {
        /** @var ImportResult $result */
        $result = $this->resource;
        if ($result->refused === null) {
            return [];
        }

        $percent = SyncDeletionService::MASS_DELETE_PERCENT;
        $min = SyncDeletionService::MASS_DELETE_MIN;

        return ['message' => "Refused: this push would delete {$result->refused['deleted']} of the project's {$result->refused['synced']} synced endpoints (more than {$percent}% and more than {$min}). Check the deleted list, then push again with \"allow_mass_delete\": true to apply it."];
    }

    public function withResponse(Request $request, $response): void
    {
        /** @var ImportResult $result */
        $result = $this->resource;
        if ($result->refused !== null) {
            $response->setStatusCode(409);
        }
    }
}
