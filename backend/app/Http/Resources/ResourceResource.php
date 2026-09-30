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
            'id' => $this->id,
            'project_id' => $this->project_id,
            'parent_id' => $this->parent_id,
            'name' => $this->name,
            'description' => $this->description,
            // ADR 028 §6: set on Resources an OpenAPI import created, null on hand-made ones.
            'source' => $model->source_key === null ? null : ['key' => $model->source_key],
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
