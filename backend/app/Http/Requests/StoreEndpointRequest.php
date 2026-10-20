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
            'method' => ['required', 'string', Rule::enum(HttpMethod::class)],
            'path' => ['required', 'string', 'max:2048'],
            'name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            ...EndpointDTO::notesRules(),
            'auth_type' => ['required', Rule::enum(AuthType::class)],
            'auth_config' => ['nullable', 'array'],
            'query_params' => ['nullable', 'array'],
            'headers' => ['nullable', 'array'],
            'path_params' => ['nullable', 'array'],
            'path_params.*' => ['nullable', 'string'],
            'body' => ['nullable', 'string'],
            'body_mode' => ['nullable', 'string', Rule::in(['form', 'urlencoded', 'raw'])],
            'resource_id' => ['nullable', 'string'],
            'response_shape' => ['sometimes', Rule::enum(ResponseShape::class)],
            'response_wrapped' => ['sometimes', 'boolean'],
            'request_schema_id' => ['nullable', 'string'],
            'folder_id' => ['nullable', 'string'],
        ];
    }
}
