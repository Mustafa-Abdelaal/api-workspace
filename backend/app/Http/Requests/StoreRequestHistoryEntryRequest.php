<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreRequestHistoryEntryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'method' => ['required', 'string', 'max:10'],
            'url' => ['required', 'string', 'max:2048'],
            'request_headers' => ['nullable', 'array'],
            'request_body' => ['nullable', 'string'],
            'response_status_code' => ['required', 'integer', 'min:0', 'max:599'],
            'response_headers' => ['nullable', 'array'],
            'response_body' => ['nullable', 'string'],
            'duration_ms' => ['required', 'integer', 'min:0'],
        ];
    }
}
