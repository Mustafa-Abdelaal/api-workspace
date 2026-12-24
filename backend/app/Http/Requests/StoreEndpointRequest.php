<?php

namespace App\Http\Requests;

use App\DataTransferObjects\EndpointDTO;
use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Enums\ResponseShape;
use App\Http\Requests\Concerns\NormalizesKeyValueRows;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreEndpointRequest extends FormRequest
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
            'method' => ['required', 'string', Rule::enum(HttpMethod::class)],
            /** @example /orders/:id */
            'path' => ['required', 'string', 'max:2048'],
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
            /** @example bearer */
            'auth_type' => ['required', Rule::enum(AuthType::class)],
            /** @example {"token":"{{token}}"} */
            'auth_config' => ['nullable', 'array'],
            /** @example [{"key":"page","value":"1","enabled":true}] */
            'query_params' => ['nullable', 'array'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'headers' => ['nullable', 'array'],
            /** @example [{"key":"id","value":"01JD5Z8Q3K7M2N4P6R8T0V2X4Y"}] */
            'path_params' => ['nullable', 'array'],
            'path_params.*' => ['nullable', 'string'],
            /** @example quantity=2&sku=ABC-123 */
            'body' => ['nullable', 'string'],
            /** @example form */
            'body_mode' => ['nullable', 'string', Rule::in(['form', 'urlencoded', 'raw', 'multipart', 'binary'])],
            /** @example 60 */
            'wait_seconds' => EndpointDTO::waitSecondsRules(),
            /** @example 01JD67RBEQGH27JFJ7W5YSWNPN */
            'resource_id' => ['nullable', 'string'],
            /** @example single */
            'response_shape' => ['sometimes', Rule::enum(ResponseShape::class)],
            /** @example true */
            'response_wrapped' => ['sometimes', 'boolean'],
            /** @example 01JDMFWS8SPV8XJQ0VCK038VMX */
            'request_schema_id' => ['nullable', 'string'],
            /** @example 01JDPFJQ8BJBCZ4F6DEF8D052B */
            'folder_id' => ['nullable', 'string'],
        ];
    }
}
