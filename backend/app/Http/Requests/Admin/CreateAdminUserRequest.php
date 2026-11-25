<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class CreateAdminUserRequest extends FormRequest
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
            /** @example 01JDEFW1MQRQCXTBC787G92V47 */
            'project_id' => ['sometimes', 'nullable', 'string', 'exists:projects,id'],
            /** @example backend */
            'role' => ['required_with:project_id', 'nullable', 'string', 'in:backend,frontend,qa'],
        ];
    }
}
