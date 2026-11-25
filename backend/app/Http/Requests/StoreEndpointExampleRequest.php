<?php

namespace App\Http\Requests;

use App\Enums\ResponseShape;
use App\Http\Requests\Concerns\PreservesJsonObjects;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreEndpointExampleRequest extends FormRequest
{
    use PreservesJsonObjects;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Order found */
            'name' => ['required', 'string', 'max:255'],
            /** @example GET */
            'request_method' => ['nullable', 'string', 'max:10'],
            /** @example https://api.example.com/orders */
            'request_url' => ['nullable', 'string', 'max:2048'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'request_headers' => ['nullable', 'array'],
            /** @example [] */
            'request_query_params' => ['nullable', 'array'],
            /** @example {"email":"maya.cohen@example.com","quantity":2} */
            'request_body' => ['nullable', 'array'],
            /** @example 200 */
            'response_status_code' => ['nullable', 'integer', 'min:100', 'max:599'],
            /** @example {"email":"maya.cohen@example.com","quantity":2} */
            'response_body' => ['nullable', 'array'],
            // A map of name => value, like `request_headers` (UX-examples-text-headers).
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'response_headers' => ['nullable', 'array'],
            'response_headers.*' => ['nullable', 'string'],
            // A body that isn't a JSON object or list (text, CSV, HTML): an example has one body or the other.
            /** @example quantity=2&sku=ABC-123 */
            'response_body_text' => ['nullable', 'string', 'prohibits:response_body'],
            /** @example {"id":"01JDGQ8ST5ABCHY7A1JFC78307"} */
            'contract_snapshot' => ['nullable', 'array'],
            'contract_snapshot.dto' => ['nullable', 'array'],
            'contract_snapshot.dto.*.name' => ['required_with:contract_snapshot.dto', 'string'],
            'contract_snapshot.dto.*.type' => ['required_with:contract_snapshot.dto', 'string'],
            'contract_snapshot.resource' => ['nullable', 'array'],
            'contract_snapshot.resource.*.name' => ['required_with:contract_snapshot.resource', 'string'],
            'contract_snapshot.resource.*.type' => ['required_with:contract_snapshot.resource', 'string'],
            // `nullable` skips the key check for `response: null` (no linked Resource); an array must carry all three.
            'contract_snapshot.response' => ['nullable', 'array', 'required_array_keys:shape,wrapped,extra'],
            'contract_snapshot.response.shape' => ['sometimes', Rule::enum(ResponseShape::class)],
            'contract_snapshot.response.wrapped' => ['sometimes', 'boolean'],
            'contract_snapshot.response.extra' => ['sometimes', 'array'],
            'contract_snapshot.response.extra.*.name' => ['required_with:contract_snapshot.response.extra', 'string'],
            'contract_snapshot.response.extra.*.type' => ['required_with:contract_snapshot.response.extra', 'string'],
            /** @example 2 */
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }

    protected function jsonObjectFields(): array
    {
        return ['request_body', 'response_body'];
    }
}
