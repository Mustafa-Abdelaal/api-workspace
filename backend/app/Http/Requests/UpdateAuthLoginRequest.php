<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateAuthLoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'position' => ['sometimes', 'integer', 'min:0'],
            'auth_type' => ['sometimes', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            'auth_config' => ['sometimes', 'nullable', 'array'],
            'login_endpoint_id' => ['sometimes', 'nullable', 'string'],
            'token_path' => ['sometimes', 'nullable', 'string', 'max:500'],
            'username' => ['sometimes', 'nullable', 'string', 'max:255'],
            'password' => ['sometimes', 'nullable', 'string', 'max:255'],
            'username_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            'password_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            'token_variable_key' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
