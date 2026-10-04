<?php

namespace App\Http\Resources;

use App\Services\SourceSync\ImportResult;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** The import reply (wire contract, `docs/source-sync.md` §4): `warnings` is always empty, and
 *  `environment` echoes the push's (ADR 031 §1), `null` for the Manual push and the file import. */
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
            'warnings' => [],
        ];
    }
}
