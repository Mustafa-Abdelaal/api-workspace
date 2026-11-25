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
            /** @example 9f2c4e71b0a3d8e5 */
            'compare_hash' => $stored['compare_hash'],
            /** @example GET */
            'method' => $stored['method'],
            /** @example /orders/:id */
            'path' => $stored['path'],
            /** @example [{"key":"id","value":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y"}] */
            'path_params' => $stored['path_params'],
            /** @example [{"key":"page","value":"1","enabled":true}] */
            'query_params' => array_map(fn (array $param) => ['key' => $param['key'], 'required' => $param['required']], $stored['query_params']),
            /** @example [] */
            'request_fields' => self::fields($stored['request_fields']),
            // The response Resource by its `source_key`, not its id: the contract may name one the rows don't have.
            /** @example data */
            'response_resource_key' => $stored['response']['resource'],
            /** @example single */
            'response_shape' => $stored['response']['shape'],
            /** @example true */
            'response_wrapped' => $stored['response']['wrapped'],
            /** @example [] */
            'response_fields' => self::fields($stored['response']['fields']),
            /** @example [] */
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
