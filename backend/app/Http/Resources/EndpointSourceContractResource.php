<?php

namespace App\Http\Resources;

use App\Models\IntegrationContract;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** One endpoint as one source's contract stored it (ADR 031 §6): the facts the Contract view compares
 *  across environments, with fields by name, type, required and nullable only. */
class EndpointSourceContractResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        /** @var array{contract: IntegrationContract, endpoint: array<string, mixed>, resource_fields: list<array<string, mixed>>} $entry */
        $entry = $this->resource;
        $stored = $entry['endpoint'];

        return [
            ...(new IntegrationContractResource($entry['contract']))->toArray($request),
            'compare_hash' => $stored['compare_hash'],
            'method' => $stored['method'],
            'path' => $stored['path'],
            'path_params' => $stored['path_params'],
            'query_params' => array_map(fn (array $param) => ['key' => $param['key'], 'required' => $param['required']], $stored['query_params']),
            'request_fields' => self::fields($stored['request_fields']),
            // The response Resource by its `source_key`, not its id: the contract may name one the rows don't have.
            'response_resource_key' => $stored['response']['resource'],
            'response_shape' => $stored['response']['shape'],
            'response_wrapped' => $stored['response']['wrapped'],
            'response_fields' => self::fields($stored['response']['fields']),
            'resource_fields' => self::fields($entry['resource_fields']),
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $fields
     * @return list<array{name: mixed, type: mixed, required: mixed, nullable: mixed}>
     */
    private static function fields(array $fields): array
    {
        return array_map(fn (array $field) => [
            'name' => $field['name'],
            'type' => $field['type'],
            'required' => $field['required'],
            'nullable' => $field['nullable'],
        ], $fields);
    }
}
