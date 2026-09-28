<?php

namespace App\Http\Resources;

use App\Models\ProjectIntegration;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectIntegrationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ProjectIntegration $integration */
        $integration = $this->resource;

        return [
            'id' => $integration->id,
            'project_id' => $integration->project_id,
            'key' => $integration->key,
            'token_last_four' => $integration->token_last_four,
            'token' => $this->when($integration->plainToken !== null, fn () => $integration->plainToken),
            'last_synced_at' => $integration->last_synced_at,
            'created_at' => $integration->created_at,
            'updated_at' => $integration->updated_at,
        ];
    }
}
