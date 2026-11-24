<?php

namespace App\Http\Resources;

use App\Enums\ResponseShape;
use App\Models\Endpoint;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class EndpointResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var Endpoint $endpoint */
        $endpoint = $this->resource;
        /** @var ResponseShape $shape the model's enum cast */
        $shape = $endpoint->getAttribute('response_shape');
        /** @var list<array{json_path: string, variable_key: string, scope: string}>|null $chainRules the model's array cast */
        $chainRules = $endpoint->getAttribute('chain_rules');
        /** @var list<array<string, mixed>>|null $queryParamDocs the model's array cast */
        $queryParamDocs = $endpoint->getAttribute('query_param_docs');

        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            'folder_id' => $this->folder_id,
            'order' => $this->order,
            'resource_id' => $this->resource_id,
            // ADR 030 §1: how `resource_id` is returned (single|list|paginated, under `data` or not).
            'response_shape' => $shape->value,
            'response_wrapped' => $endpoint->response_wrapped,
            'request_schema_id' => $this->request_schema_id,
            'method' => $this->method->value,
            'path' => $this->path,
            'name' => $this->name,
            'description' => $this->description,
            // ADR 038 §3: the team's notes, never written by an import. `field_notes` is keyed
            // `body:<dotted path>`, `query:<key>`, `header:<key>`; both null when none were saved.
            'notes' => $endpoint->notes,
            'field_notes' => $endpoint->getAttribute('field_notes'),
            // ADR 038 §6: the Postman request the enrich import paired this endpoint with; null until then.
            'postman_item_id' => $endpoint->getAttribute('postman_item_id'),
            'auth_type' => $this->auth_type->value,
            'auth_config' => $this->auth_config,
            'query_params' => $this->query_params,
            // What the OpenAPI document says about each query param (source layer, written by imports
            // only); null on hand-made rows. Rebuilt in contract order, as MySQL re-sorts object keys.
            'query_param_docs' => $queryParamDocs === null ? null : array_map(fn (array $doc): array => [
                'key' => $doc['key'],
                'description' => $doc['description'] ?? null,
                'type' => $doc['type'] ?? null,
                'required' => (bool) ($doc['required'] ?? false),
                'enum_values' => $doc['enum_values'] ?? null,
                'enum_labels' => $doc['enum_labels'] ?? null,
                'example' => $doc['example'] ?? null,
                'default_value' => $doc['default_value'] ?? null,
                'sample' => $doc['sample'] ?? null,
            ], $queryParamDocs),
            'headers' => $this->headers,
            'path_params' => $this->path_params,
            'body' => $this->body,
            'body_mode' => $this->body_mode,
            // ADR 034: saved post-request extraction rules, null when none were ever saved.
            // MySQL's JSON type re-sorts object keys, so each rule is rebuilt in contract order.
            'chain_rules' => $chainRules === null ? null : array_map(fn (array $rule): array => [
                'json_path' => $rule['json_path'],
                'variable_key' => $rule['variable_key'],
                'scope' => $rule['scope'],
            ], $chainRules),
            // ADR 028 §6: set on rows an OpenAPI import created, null on hand-made ones.
            'source' => $endpoint->source_key === null ? null : [
                'key' => $endpoint->source_key,
                'removed_at' => $endpoint->source_removed_at,
            ],
            // ADR 037 §3: only the viewer's own local push has it. Nobody else ever receives such a row.
            'is_local' => $endpoint->local_owner_id !== null,
            'created_at' => $this->created_at,
            'updated_at' => $this->updated_at,
        ];
    }
}
