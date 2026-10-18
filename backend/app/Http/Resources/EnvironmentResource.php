<?php

namespace App\Http\Resources;

use App\Models\Environment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EnvironmentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var Environment $environment */
        $environment = $this->resource;

        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            'name' => $this->name,
            // Active for the viewer (ADR 037 §1): the requester's own selection, not a project-wide flag.
            'is_active' => $this->is_active,
            // The viewer's own private local environment (ADR 037 §3); only its owner ever receives it.
            'is_local' => $environment->owner_id !== null,
            // When the local environment is deleted: 24 hours after its last push (ADR 037 §4). Null when shared.
            'expires_at' => $environment->expiresAt(),
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
