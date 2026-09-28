<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProjectIntegrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'key' => ['required', 'string', 'regex:/^[a-z0-9][a-z0-9-]{1,62}$/'],
        ];
    }

    public function messages(): array
    {
        return [
            'key.regex' => 'The key must be 2–63 lowercase letters, digits or hyphens, starting with a letter or digit.',
        ];
    }
}
