<?php

namespace App\Http\Requests;

use App\DataTransferObjects\EndpointDTO;
use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Enums\ResponseShape;
use App\Http\Requests\Concerns\NormalizesKeyValueRows;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateEndpointRequest extends FormRequest
{
    use NormalizesKeyValueRows;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->normalizeKeyValueRows();
    }

    public function rules(): array
    {
        return [
            /** @example GET */
            'method' => ['sometimes', 'required', 'string', Rule::enum(HttpMethod::class)],
            /** @example /orders/:id */
            'path' => ['sometimes', 'required', 'string', 'max:2048'],
            /** @example List orders */
            'name' => ['nullable', 'string', 'max:255'],
            /** @example Lists the shop's orders, newest first. */
            'description' => ['nullable', 'string'],
            ...EndpointDTO::notesRules(),
            // Keyed again (same rules) so the API document carries each field's example.
            /** @example Needs a seller account; returns 404 for another shop's order. */
            'notes' => EndpointDTO::notesRules()['notes'],
            /** @example {"body:email":"The buyer's login email."} */
            'field_notes' => EndpointDTO::notesRules()['field_notes'],
            /** @example 01JDWFCZ65YH8NJVTBYNT1M1WK */
            'postman_item_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            /** @example bearer */
            'auth_type' => ['sometimes', 'required', Rule::enum(AuthType::class)],
            /** @example {"token":"{{token}}"} */
            'auth_config' => ['sometimes', 'nullable', 'array'],
            /** @example [{"key":"page","value":"1","enabled":true}] */
            'query_params' => ['sometimes', 'nullable', 'array'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'headers' => ['sometimes', 'nullable', 'array'],
            /** @example [{"key":"id","value":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y"}] */
            'path_params' => ['sometimes', 'nullable', 'array'],
            'path_params.*' => ['nullable', 'string'],
            /** @example quantity=2&sku=ABC-123 */
            'body' => ['sometimes', 'nullable', 'string'],
            /** @example form */
            'body_mode' => ['sometimes', 'nullable', 'string', Rule::in(['form', 'urlencoded', 'raw', 'multipart', 'binary'])],
            /** @example [] */
            'chain_rules' => ['sometimes', 'nullable', 'array', 'list', 'max:50'],
            'chain_rules.*.json_path' => ['required', 'string', 'max:1024'],
            'chain_rules.*.variable_key' => ['required', 'string', 'max:255'],
            'chain_rules.*.scope' => ['required', 'string', Rule::in(['env', 'project', 'global'])],
            /** @example 60 */
            'wait_seconds' => EndpointDTO::waitSecondsRules(),
            /** @example 01JDWQYQ0NTQ8QCFJZPKJQ016H */
            'resource_id' => ['sometimes', 'nullable', 'string'],
            /** @example single */
            'response_shape' => ['sometimes', Rule::enum(ResponseShape::class)],
            /** @example true */
            'response_wrapped' => ['sometimes', 'boolean'],
            /** @example 01JDAN2X0NEKJDCQG5A3PK0QA5 */
            'request_schema_id' => ['sometimes', 'nullable', 'string'],
            /** @example 01JD83MXYKR9A30DTNE5MZG14B */
            'folder_id' => ['sometimes', 'nullable', 'string'],
            /** @example 2 */
            'order' => ['sometimes', 'required', 'integer', 'min:0'],
        ];
    }
}
