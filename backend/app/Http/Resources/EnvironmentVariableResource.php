<?php

namespace App\Http\Resources;

use App\Models\EnvironmentVariable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EnvironmentVariableResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var EnvironmentVariable $resource */
        $resource = $this->resource;

        return [
            /** @example 01JDW3YHJNG18SM72DP9C74QPX */
            'id' => $this->id,
            /** @example 01JD47CDYVYQYBRXCNRZ2SM349 */
            'environment_id' => $this->environment_id,
            /** @example baseUrl */
            'key' => $this->key,
            /** @example https://staging.example.com */
            'value' => $this->value,
            // Null = not set: the client guesses from the name (VAR-SECRET-FLAG).
            /** @example false */
            'is_secret' => $resource->getAttribute('is_secret'),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
