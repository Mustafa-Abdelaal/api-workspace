<?php

namespace App\Http\Requests;

use App\Enums\HistoryEntryKind;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRequestHistoryEntryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'kind' => ['sometimes', Rule::enum(HistoryEntryKind::class)],
            'method' => ['required', 'string', 'max:10'],
            'url' => ['required', 'string', 'max:2048'],
            'request_headers' => ['nullable', 'array'],
            'request_body' => ['nullable', 'string'],
            'response_status_code' => ['required', 'integer', 'min:0', 'max:599'],
            'response_headers' => ['nullable', 'array'],
            'response_body' => ['nullable', 'string'],
            'duration_ms' => ['required', 'integer', 'min:0'],
            // The login the request was sent with, as a name (ADR 039 §8); absent for No Auth or one login.
            'auth_login_name' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
