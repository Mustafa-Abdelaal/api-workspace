<?php

namespace App\Http\Requests;

use App\Enums\AuthType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class BulkUpdateEndpointAuthRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example ["01JD252FMNYKGS050BM72Z67R5","01JDG9CHEVJHJVM5A3YDPBJ9WZ"] */
            'endpoint_ids' => ['required', 'array', 'min:1', 'max:500'],
            'endpoint_ids.*' => ['string'],
            /** @example bearer */
            'auth_type' => ['required', Rule::enum(AuthType::class)],
            /** @example {"token":"{{token}}"} */
            'auth_config' => ['sometimes', 'nullable', 'array'],
        ];
    }
}
