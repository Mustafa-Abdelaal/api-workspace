<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreEnvironmentVariableRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example baseUrl */
            'key' => ['required', 'string', 'max:255'],
            /** @example https://staging.example.com */
            'value' => ['nullable', 'string'],
            /** @example false */
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
        ];
    }
}
