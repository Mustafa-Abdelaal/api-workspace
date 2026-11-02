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
            'id' => $this->id,
            'environment_id' => $this->environment_id,
            'key' => $this->key,
            'value' => $this->value,
            // Null = not set: the client guesses from the name (VAR-SECRET-FLAG).
            'is_secret' => $resource->getAttribute('is_secret'),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
