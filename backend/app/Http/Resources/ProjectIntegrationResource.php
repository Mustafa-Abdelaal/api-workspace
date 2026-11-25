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
            /** @example 01JD0HTH2FR74NA92SE96H2NE9 */
            'id' => $integration->id,
            /** @example 01JD492S8S8VJNEBTQMX43RZ8K */
            'project_id' => $integration->project_id,
            /** @example pms */
            'key' => $integration->key,
            /** @example 4b6c */
            'token_last_four' => $integration->token_last_four,
            /** @example pbi_3fK9xQ2LmZ7vR1tY8wN4bH6c */
            'token' => $this->when($integration->plainToken !== null, fn () => $integration->plainToken),
            /** @example 2026-11-24T09:30:00.000000Z */
            'last_synced_at' => $integration->last_synced_at,
            // The last push that wasn't a dry run (ADR 028 §5): `applied` · `unchanged` · `failed`.
            /** @example applied */
            'last_status' => $integration->last_status,
            /** @example [] */
            'last_summary' => $integration->last_summary,
            // An empty `source` decodes to a PHP list; null keeps the type an object or nothing.
            /** @example [] */
            'last_source' => $integration->last_source ?: null,
            /** @example The spec has no paths. */
            'last_error' => $integration->last_error,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $integration->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $integration->updated_at,
        ];
    }
}
