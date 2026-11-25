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
            /** @example Seller */
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example 2 */
            'position' => ['sometimes', 'integer', 'min:0'],
            /** @example bearer */
            'auth_type' => ['sometimes', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            /** @example {"token":"{{token}}"} */
            'auth_config' => ['sometimes', 'nullable', 'array'],
            /** @example 01JDYD6DRKYVW747W7MF4H0V0N */
            'login_endpoint_id' => ['sometimes', 'nullable', 'string'],
            /** @example token */
            'token_path' => ['sometimes', 'nullable', 'string', 'max:500'],
            /** @example {{email}} */
            'username' => ['sometimes', 'nullable', 'string', 'max:255'],
            /** @example {{password}} */
            'password' => ['sometimes', 'nullable', 'string', 'max:255'],
            /** @example email */
            'username_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            /** @example password */
            'password_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            /** @example token */
            'token_variable_key' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
