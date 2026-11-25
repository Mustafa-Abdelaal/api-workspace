<?php

namespace App\Http\Resources;

use App\Models\IntegrationContract;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** A project's stored contracts and, per endpoint key, the contracts that have it with its comparison
 *  hash in each (ADR 031 §6) — what presence chips and the "differs" badge are derived from. */
class SourceEnvironmentsResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var Collection<int, IntegrationContract> $contracts */
        $contracts = $this->resource;

        $endpoints = [];
        foreach ($contracts as $contract) {
            foreach ($contract->contract['endpoints'] ?? [] as $key => $stored) {
                $endpoints[$key][] = ['id' => $contract->id, 'compare_hash' => $stored['compare_hash']];
            }
        }

        return [
            /** @example [] */
            'contracts' => IntegrationContractResource::collection($contracts),
            /** @example [] */
            'endpoints' => array_map(
                fn (string|int $key, array $in) => ['key' => (string) $key, 'contracts' => $in],
                array_keys($endpoints),
                array_values($endpoints),
            ),
        ];
    }
}
