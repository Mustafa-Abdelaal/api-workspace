<?php

namespace App\Http\Resources;

use App\Models\IntegrationContract;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** What an integration's latest shared push leaves its readers without, for the Integrations tab:
 *  the push's environment (null for the Manual push) and time (null before the first push), and per
 *  gap a count with up to 50 of its endpoints (`id` null when the endpoint has no row in the app). */
class IntegrationReadinessResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var array{contract: IntegrationContract|null, gaps: array<string, array{count: int, endpoints: list<array{id: string|null, method: string, path: string}>}>} $readiness */
        $readiness = $this->resource;
        $contract = $readiness['contract'];

        return [
            /** @example "production" */
            'environment' => $contract?->environment?->name,
            /** @example "2026-11-24T09:30:00.000000Z" */
            'synced_at' => $contract?->synced_at,
            /** @example {"count":41,"endpoints":[{"id":"01JD4FC9RNJV69WK0727JFGV09","method":"GET","path":"/v1/customers"}]} */
            'no_description' => $readiness['gaps']['no_description'],
            /** @example {"count":12,"endpoints":[{"id":"01JD4FC9RNJV69WK0727JFGV09","method":"POST","path":"/v1/orders"}]} */
            'no_example' => $readiness['gaps']['no_example'],
            /** @example {"count":9,"endpoints":[{"id":null,"method":"DELETE","path":"/v1/orders/{order}"}]} */
            'no_response_shape' => $readiness['gaps']['no_response_shape'],
        ];
    }
}
