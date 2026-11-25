<?php

namespace App\Http\Requests;

use App\Services\OfficialProjectService;
use App\Services\ProjectIntegrationService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreProjectIntegrationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example pms */
            'key' => ['required', 'string', 'regex:/^[a-z0-9][a-z0-9-]{1,62}$/', Rule::notIn([OfficialProjectService::officialKey()])],
        ];
    }

    public function messages(): array
    {
        return [
            'key.regex' => 'The key must be 2–63 lowercase letters, digits or hyphens, starting with a letter or digit.',
            'key.not_in' => ProjectIntegrationService::RESERVED_KEY_MESSAGE,
        ];
    }
}
