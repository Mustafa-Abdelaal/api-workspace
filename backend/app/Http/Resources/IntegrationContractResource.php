<?php

namespace App\Http\Resources;

use App\Models\IntegrationContract;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** One push source's stored contract, without the contract itself (ADR 031 §6): the environment it
 *  came from (`null` for the Manual push) and its last push's source, counts and time. */
class IntegrationContractResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var IntegrationContract $contract */
        $contract = $this->resource;
        $environment = $contract->environment;

        return [
            'id' => $contract->id,
            'environment' => $environment === null ? null : ['id' => $environment->id, 'name' => $environment->name],
            // An empty `source` decodes to a PHP list; null keeps the type an object or nothing.
            'source' => $contract->source ?: null,
            'summary' => $contract->summary,
            'synced_at' => $contract->synced_at,
        ];
    }
}
