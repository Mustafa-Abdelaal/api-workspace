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
            /** @example 01JD8V83JXEFW3YHCZ6H6SRNWH */
            'id' => $contract->id,
            /** @example staging */
            'environment' => $environment === null ? null : ['id' => $environment->id, 'name' => $environment->name],
            // An empty `source` decodes to a PHP list; null keeps the type an object or nothing.
            /** @example {"id":"01JDT5RHEFPB4F21R3JNA9GZJV"} */
            'source' => $contract->source ?: null,
            /** @example {"id":"01JDTFYB0H8ZCN0HJHRVCS830N"} */
            'summary' => $contract->summary,
            /** @example 2026-11-24T09:30:00.000000Z */
            'synced_at' => $contract->synced_at,
        ];
    }
}
