<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ResourceResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var \App\Models\Resource $model */
        $model = $this->resource;

        return [
            /** @example 01JDJDTFTHAB2347AKMZP7WS4D */
            'id' => $this->id,
            /** @example 01JDEDTXCN6FCBJDCD8S2Q2QJH */
            'project_id' => $this->project_id,
            /** @example 01JD8DJ3R1GSW923J3WSJ3JZCV */
            'parent_id' => $this->parent_id,
            /** @example Order */
            'name' => $this->name,
            /** @example An order with its line items and status. */
            'description' => $this->description,
            // ADR 028 §6: set on Resources an OpenAPI import created, null on hand-made ones.
            /** @example {"id":"01JDJ3THGNMXEDPNJ7GDP309CF"} */
            'source' => $model->source_key === null ? null : ['key' => $model->source_key],
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }
}
