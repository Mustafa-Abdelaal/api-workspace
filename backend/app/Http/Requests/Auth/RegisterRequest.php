<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class RegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Maya Cohen */
            'name' => ['required', 'string', 'max:255'],
            /** @example maya.cohen@example.com */
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            /** @example correct-horse-42 */
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ];
    }
}
