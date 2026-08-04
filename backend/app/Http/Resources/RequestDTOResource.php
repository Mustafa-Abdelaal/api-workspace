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
            'id' => $this->id,
            'endpoint_id' => $this->endpoint_id,
            'description' => $this->description,
            'endpoint' => $this->whenLoaded('endpoint', fn () => [
                'name' => $this->endpoint->name,
                'method' => $this->endpoint->method->value,
                'path' => $this->endpoint->path,
            ]),
            'used_by_count' => $consumers?->count(),
            'used_by' => $consumers?->map(fn ($e) => [
                'id' => $e->id,
                'name' => $e->name,
                'method' => $e->method->value,
                'path' => $e->path,
            ])->values(),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
