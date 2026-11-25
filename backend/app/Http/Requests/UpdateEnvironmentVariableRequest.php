<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateEnvironmentVariableRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example baseUrl */
            'key' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example https://staging.example.com */
            'value' => ['sometimes', 'nullable', 'string'],
            /** @example false */
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
        ];
    }
}
