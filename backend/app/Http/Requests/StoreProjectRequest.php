<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProjectRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'base_url' => ['nullable', 'string', 'max:500'],
            'default_auth_type' => ['nullable', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            'default_auth_config' => ['nullable', 'array'],
        ];
    }
}
