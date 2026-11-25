<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateProjectRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Pharmacy API */
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example Orders, stock and prescriptions for the pharmacy app. */
            'description' => ['nullable', 'string'],
            /** @example https://staging.example.com */
            'base_url' => ['nullable', 'string', 'max:500'],
            /** @example bearer */
            'default_auth_type' => ['nullable', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            /** @example {"token":"{{token}}"} */
            'default_auth_config' => ['nullable', 'array'],
        ];
    }
}
