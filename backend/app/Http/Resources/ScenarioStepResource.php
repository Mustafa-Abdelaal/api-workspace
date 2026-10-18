<?php

namespace App\Http\Resources;

use App\Models\ScenarioStep;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ScenarioStepResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var ScenarioStep $step */
        $step = $this->resource;

        return [
            'id' => $this->id,
            'scenario_suite_id' => $this->scenario_suite_id,
            'endpoint_id' => $this->endpoint_id,
            'sort_order' => $this->sort_order,
            'label' => $this->label,
            'method' => $this->method,
            'url' => $this->url,
            'headers' => $this->headers,
            'path_params' => $this->path_params,
            'body' => $this->body,
            'assertions' => $this->assertions,
            'extract' => $this->extract,
            'thread_count' => $this->thread_count,
            'delay_ms' => $this->delay_ms,
            'auth_type' => $this->auth_type,
            'auth_config' => $this->auth_config,
            'blocking' => $this->blocking,
            // Bound to a member's local-only endpoint (ADR 037 §6.3): their name, shown to everyone,
            // including members who can't open the endpoint. Null for a shared or no endpoint.
            'endpoint_private_to' => $step->endpoint?->localOwner?->name,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
