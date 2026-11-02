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
            'id' => $this->id,
            'project_id' => $this->project_id,
            'key' => $this->key,
            'value' => $this->value,
            // Null = not set: the client guesses from the name (VAR-SECRET-FLAG).
            'is_secret' => $resource->getAttribute('is_secret'),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
