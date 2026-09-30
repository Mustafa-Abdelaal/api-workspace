<?php

namespace App\Http\Resources;

use App\Models\Endpoint;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EndpointResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var Endpoint $endpoint */
        $endpoint = $this->resource;

        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            'folder_id' => $this->folder_id,
            'order' => $this->order,
            'resource_id' => $this->resource_id,
            'request_schema_id' => $this->request_schema_id,
            'method' => $this->method->value,
            'path' => $this->path,
            'name' => $this->name,
            'description' => $this->description,
            'auth_type' => $this->auth_type->value,
            'auth_config' => $this->auth_config,
            'query_params' => $this->query_params,
            'headers' => $this->headers,
            'path_params' => $this->path_params,
            'body' => $this->body,
            'body_mode' => $this->body_mode,
            // ADR 028 §6: set on rows an OpenAPI import created, null on hand-made ones.
            'source' => $endpoint->source_key === null ? null : [
                'key' => $endpoint->source_key,
                'removed_at' => $endpoint->source_removed_at,
            ],
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
