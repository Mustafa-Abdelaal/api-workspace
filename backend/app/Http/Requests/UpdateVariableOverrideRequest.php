<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateVariableOverrideRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'key' => ['sometimes', 'required', 'string', 'max:255'],
            'value' => ['sometimes', 'nullable', 'string'],
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
            // Null or absent = every environment of the project. An id from another project is a 404 (VariableOverrideService).
            'environment_id' => ['sometimes', 'nullable', 'string', 'ulid'],
        ];
    }
}
