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
            /** @example maya.cohen@example.com */
            'email' => ['required_without:token', 'nullable', 'string', 'email', 'max:255'],
            /** @example correct-horse-42 */
            'password' => ['required_without:token', 'nullable', 'string'],
            // Matched verbatim against personal_access_tokens.token — no hashing. See AuthService::resolveUserFromToken().
            /** @example 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08 */
            'token' => ['required_without_all:email,password', 'nullable', 'string'],
            // Optional: a login step that sends only a username and password (a project's Default login)
            // gets LoginDTO::DEFAULT_DEVICE_NAME.
            /** @example postboy-web */
            'device_name' => ['nullable', 'string', 'max:255'],
        ];
    }
}
