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
        /** @var list<array<string, mixed>>|null $pathParamDocs the model's array cast */
        $pathParamDocs = $endpoint->getAttribute('path_param_docs');

        return [
            /** @example 01JD45TK0SCSJNJVPX4B0183GN */
            'id' => $this->id,
            /** @example 01JD0ZEF694D4QGQT5PHAFWFTQ */
            'project_id' => $this->project_id,
            /** @example 01JD2N4VMKAQ6H2KJVGH2FJZRS */
            'folder_id' => $this->folder_id,
            /** @example 2 */
            'order' => $this->order,
            /** @example 01JDG7R90HCVYQ2F452F8DGH0N */
            'resource_id' => $this->resource_id,
            // ADR 030 §1: how `resource_id` is returned (single|list|paginated, under `data` or not).
            /** @example single */
            'response_shape' => $shape->value,
            /** @example true */
            'response_wrapped' => $endpoint->response_wrapped,
            /** @example 01JDEZC32Z25CBP34QE7WFJ9EF */
            'request_schema_id' => $this->request_schema_id,
            /** @example GET */
            'method' => $this->method->value,
            /** @example /orders/:id */
            'path' => $this->path,
            /** @example List orders */
            'name' => $this->name,
            /** @example Lists the shop's orders, newest first. */
            'description' => $this->description,
            // ADR 038 §3: the team's notes, never written by an import. `field_notes` is keyed
            // `body:<dotted path>`, `query:<key>`, `header:<key>`; both null when none were saved.
            /** @example Lists the shop's orders, newest first. */
            'notes' => $endpoint->notes,
            /** @example {"body:email":"The buyer's login email."} */
            'field_notes' => $endpoint->getAttribute('field_notes'),
            // ADR 038 §6: the Postman request the enrich import paired this endpoint with; null until then.
            /** @example 01JDYQ61C5J74BEK4D61R9J32D */
            'postman_item_id' => $endpoint->getAttribute('postman_item_id'),
            /** @example bearer */
            'auth_type' => $this->auth_type->value,
            /** @example {"token":"{{token}}"} */
            'auth_config' => $this->auth_config,
            /** @example [{"key":"page","value":"1","enabled":true}] */
            'query_params' => $this->query_params,
            // What the OpenAPI document says about each query param (source layer, written by imports
            // only); null on hand-made rows. Rebuilt in contract order, as MySQL re-sorts object keys.
            /** @example [] */
            'query_param_docs' => $this->paramDocs($queryParamDocs),
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'headers' => $this->headers,
            /** @example [{"key":"id","value":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y"}] */
            'path_params' => $this->path_params,
            // The same for each `:name` path param, in path order (source layer too).
            /** @example [] */
            'path_param_docs' => $this->paramDocs($pathParamDocs),
            /** @example quantity=2&sku=ABC-123 */
            'body' => $this->body,
            /** @example form */
            'body_mode' => $this->body_mode,
            // Seconds Send waits for the reply; null keeps the default.
            /** @example 60 */
            'wait_seconds' => $endpoint->getAttribute('wait_seconds'),
            // ADR 034: saved post-request extraction rules, null when none were ever saved.
            // MySQL's JSON type re-sorts object keys, so each rule is rebuilt in contract order.
            /** @example [] */
            'chain_rules' => $chainRules === null ? null : array_map(fn (array $rule): array => [
                'json_path' => $rule['json_path'],
                'variable_key' => $rule['variable_key'],
                'scope' => $rule['scope'],
            ], $chainRules),
            // ADR 028 §6: set on rows an OpenAPI import created, null on hand-made ones.
            /** @example {"id":"01JDGF4F218XGS43AZR7Y9E92Z"} */
            'source' => $endpoint->source_key === null ? null : [
                'key' => $endpoint->source_key,
                'removed_at' => $endpoint->source_removed_at,
            ],
            // ADR 037 §3: only the viewer's own local push has it. Nobody else ever receives such a row.
            /** @example false */
            'is_local' => $endpoint->local_owner_id !== null,
            /** @example 2026-11-24T09:30:00.000000Z */
            'created_at' => $this->created_at,
            /** @example 2026-11-24T09:30:00.000000Z */
            'updated_at' => $this->updated_at,
        ];
    }

    /**
     * @param  list<array<string, mixed>>|null  $docs
     * @return list<array{key: string, description: string|null, type: string|null, required: bool, enum_values: list<string>|null, enum_labels: list<string|null>|null, example: string|null, default_value: string|null, sample: string|null}>|null
     */
    private function paramDocs(?array $docs): ?array
    {
        return $docs === null ? null : array_map(fn (array $doc): array => [
            'key' => $doc['key'],
            'description' => $doc['description'] ?? null,
            'type' => $doc['type'] ?? null,
            'required' => (bool) ($doc['required'] ?? false),
            'enum_values' => $doc['enum_values'] ?? null,
            'enum_labels' => $doc['enum_labels'] ?? null,
            'example' => $doc['example'] ?? null,
            'default_value' => $doc['default_value'] ?? null,
            'sample' => $doc['sample'] ?? null,
        ], $docs);
    }
}
