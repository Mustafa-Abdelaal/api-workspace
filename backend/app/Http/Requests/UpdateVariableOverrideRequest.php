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
            /** @example baseUrl */
            'key' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example https://staging.example.com */
            'value' => ['sometimes', 'nullable', 'string'],
            /** @example false */
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
            // Null or absent = every environment of the project. An id from another project is a 404 (VariableOverrideService).
            /** @example 01JD8ZY36DYDWX6ZCN216ZR1A5 */
            'environment_id' => ['sometimes', 'nullable', 'string', 'ulid'],
        ];
    }
}
