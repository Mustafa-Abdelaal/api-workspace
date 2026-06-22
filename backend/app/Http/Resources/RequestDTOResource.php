<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RequestDTOResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'endpoint_id' => $this->endpoint_id,
            'description' => $this->description,
            'endpoint' => $this->whenLoaded('endpoint', fn () => [
                'name' => $this->endpoint->name,
                'method' => $this->endpoint->method->value,
                'path' => $this->endpoint->path,
            ]),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
