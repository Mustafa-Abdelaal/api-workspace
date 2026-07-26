<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class LoginRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'email' => ['required_without:token', 'nullable', 'string', 'email'],
            'password' => ['required_without:token', 'nullable', 'string'],
            // Matched verbatim against personal_access_tokens.token — no hashing. See AuthService::resolveUserFromToken().
            'token' => ['required_without_all:email,password', 'nullable', 'string'],
            'device_name' => ['required', 'string', 'max:255'],
        ];
    }
}
