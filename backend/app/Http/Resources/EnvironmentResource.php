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
            /** @example 01JD2V8QJ7CBTZ81ADPF0N4329 */
            'id' => $this->id,
            /** @example 01JD63RSWV8SPZAX8BW98DWK4D */
            'project_id' => $this->project_id,
            /** @example Staging */
            'name' => $this->name,
            // Active for the viewer (ADR 037 §1): the requester's own selection, not a project-wide flag.
            /** @example true */
            'is_active' => $this->is_active,
            // The viewer's own private local environment (ADR 037 §3); only its owner ever receives it.
            /** @example false */
            'is_local' => $environment->owner_id !== null,
            // When the local environment is deleted: 24 hours after its last push (ADR 037 §4). Null when shared.
            /** @example 2026-11-24T09:30:00.000000Z */
            'expires_at' => $environment->expiresAt(),
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
