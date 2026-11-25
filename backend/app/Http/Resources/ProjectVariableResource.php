<?php

namespace App\Http\Resources;

use App\Models\ProjectVariable;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectVariableResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ProjectVariable $resource */
        $resource = $this->resource;

        return [
            /** @example 01JDGNAXPHMFGXCHJ1T947YBEH */
            'id' => $this->id,
            /** @example 01JD81PFWQ09PXPBJZ83W5CXP3 */
            'project_id' => $this->project_id,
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
