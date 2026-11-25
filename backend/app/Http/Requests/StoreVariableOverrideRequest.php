<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreVariableOverrideRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example baseUrl */
            'key' => ['required', 'string', 'max:255'],
            /** @example https://staging.example.com */
            'value' => ['nullable', 'string'],
            /** @example false */
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
            // Null or absent = every environment of the project. An id from another project is a 404 (VariableOverrideService).
            /** @example 01JDG3EZEK2QAFEKM1GZC765JK */
            'environment_id' => ['sometimes', 'nullable', 'string', 'ulid'],
        ];
    }
}
