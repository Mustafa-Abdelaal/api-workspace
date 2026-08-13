<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreEndpointExampleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'request_method' => ['nullable', 'string', 'max:10'],
            'request_url' => ['nullable', 'string', 'max:2048'],
            'request_headers' => ['nullable', 'array'],
            'request_query_params' => ['nullable', 'array'],
            'request_body' => ['nullable', 'array'],
            'response_status_code' => ['nullable', 'integer', 'min:100', 'max:599'],
            'response_body' => ['nullable', 'array'],
            'contract_snapshot' => ['nullable', 'array'],
            'contract_snapshot.dto' => ['nullable', 'array'],
            'contract_snapshot.dto.*.name' => ['required_with:contract_snapshot.dto', 'string'],
            'contract_snapshot.dto.*.type' => ['required_with:contract_snapshot.dto', 'string'],
            'contract_snapshot.resource' => ['nullable', 'array'],
            'contract_snapshot.resource.*.name' => ['required_with:contract_snapshot.resource', 'string'],
            'contract_snapshot.resource.*.type' => ['required_with:contract_snapshot.resource', 'string'],
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
