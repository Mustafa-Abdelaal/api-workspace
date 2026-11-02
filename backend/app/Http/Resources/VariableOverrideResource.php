<?php

namespace App\Http\Resources;

use App\Models\VariableOverride;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class VariableOverrideResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var VariableOverride $override */
        $override = $this->resource;

        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            // Null = applies in every environment of the project.
            'environment_id' => $override->getAttribute('environment_id'),
            'key' => $this->key,
            'value' => $this->value,
            // Null = not set: the client guesses from the name (VAR-SECRET-FLAG).
            'is_secret' => $override->getAttribute('is_secret'),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
