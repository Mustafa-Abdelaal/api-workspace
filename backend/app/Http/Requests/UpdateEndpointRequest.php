<?php

namespace App\Http\Requests;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateEndpointRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'method' => ['sometimes', 'required', 'string', Rule::enum(HttpMethod::class)],
            'path' => ['sometimes', 'required', 'string', 'max:2048'],
            'name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'auth_type' => ['sometimes', 'required', Rule::enum(AuthType::class)],
            'auth_config' => ['sometimes', 'nullable', 'array'],
            'query_params' => ['sometimes', 'nullable', 'array'],
            'headers' => ['sometimes', 'nullable', 'array'],
            'resource_id' => ['sometimes', 'nullable', 'string'],
            'request_schema_id' => ['sometimes', 'nullable', 'string'],
            'folder_id' => ['sometimes', 'nullable', 'string'],
            'order' => ['sometimes', 'required', 'integer', 'min:0'],
        ];
    }
}
