<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateEndpointExampleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'request_method' => ['sometimes', 'nullable', 'string', 'max:10'],
            'request_url' => ['sometimes', 'nullable', 'string', 'max:2048'],
            'request_headers' => ['sometimes', 'nullable', 'array'],
            'request_query_params' => ['sometimes', 'nullable', 'array'],
            'request_body' => ['sometimes', 'nullable', 'array'],
            'response_status_code' => ['sometimes', 'nullable', 'integer', 'min:100', 'max:599'],
            'response_body' => ['sometimes', 'nullable', 'array'],
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
