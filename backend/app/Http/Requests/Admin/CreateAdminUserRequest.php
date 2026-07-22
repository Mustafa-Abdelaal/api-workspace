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
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'project_id' => ['sometimes', 'nullable', 'string', 'exists:projects,id'],
            'role' => ['required_with:project_id', 'nullable', 'string', 'in:backend,frontend,qa'],
        ];
    }
}
