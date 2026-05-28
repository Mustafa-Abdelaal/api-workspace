<?php

namespace App\Http\Requests;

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
            'auth_required' => ['sometimes', 'required', 'boolean'],
            'resource_id' => ['sometimes', 'nullable', 'string'],
            'folder_id' => ['sometimes', 'nullable', 'string'],
        ];
    }
}
