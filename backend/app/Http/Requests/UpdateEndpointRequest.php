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
            'method' => ['sometimes', 'required', 'string', Rule::enum(HttpMethod::class)],
            'path' => ['sometimes', 'required', 'string', 'max:2048'],
            'name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            ...EndpointDTO::notesRules(),
            'postman_item_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'auth_type' => ['sometimes', 'required', Rule::enum(AuthType::class)],
            'auth_config' => ['sometimes', 'nullable', 'array'],
            'query_params' => ['sometimes', 'nullable', 'array'],
            'headers' => ['sometimes', 'nullable', 'array'],
            'path_params' => ['sometimes', 'nullable', 'array'],
            'path_params.*' => ['nullable', 'string'],
            'body' => ['sometimes', 'nullable', 'string'],
            'body_mode' => ['sometimes', 'nullable', 'string', Rule::in(['form', 'urlencoded', 'raw'])],
            'chain_rules' => ['sometimes', 'nullable', 'array', 'list', 'max:50'],
            'chain_rules.*.json_path' => ['required', 'string', 'max:1024'],
            'chain_rules.*.variable_key' => ['required', 'string', 'max:255'],
            'chain_rules.*.scope' => ['required', 'string', Rule::in(['env', 'project', 'global'])],
            'resource_id' => ['sometimes', 'nullable', 'string'],
            'response_shape' => ['sometimes', Rule::enum(ResponseShape::class)],
            'response_wrapped' => ['sometimes', 'boolean'],
            'request_schema_id' => ['sometimes', 'nullable', 'string'],
            'folder_id' => ['sometimes', 'nullable', 'string'],
            'order' => ['sometimes', 'required', 'integer', 'min:0'],
        ];
    }
}
