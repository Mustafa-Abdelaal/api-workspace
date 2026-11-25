<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RequestDTOResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $consumers = null;
        if ($this->relationLoaded('endpoint') && $this->relationLoaded('referencingEndpoints')) {
            $consumers = collect([$this->endpoint])
                ->concat($this->referencingEndpoints)
                ->filter()
                ->unique('id')
                ->values();
        }

        return [
            /** @example 01JDCXC5AH2QRN8FYS2N2BEHGH */
            'id' => $this->id,
            /** @example 01JDYQPK8H8QRD6H614N8Z8HW9 */
            'endpoint_id' => $this->endpoint_id,
            /** @example The body a buyer sends to place an order. */
            'description' => $this->description,
            /** @example {"id":"01JDJHE5J1RHWDMQCZ6ZCVP5MQ"} */
            'endpoint' => $this->whenLoaded('endpoint', fn () => [
                'name' => $this->endpoint->name,
                'method' => $this->endpoint->method->value,
                'path' => $this->endpoint->path,
            ]),
            /** @example 3 */
            'used_by_count' => $consumers?->count(),
            /** @example [] */
            'used_by' => $consumers?->map(fn ($e) => [
                'id' => $e->id,
                'name' => $e->name,
                'method' => $e->method->value,
                'path' => $e->path,
            ])->values(),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
