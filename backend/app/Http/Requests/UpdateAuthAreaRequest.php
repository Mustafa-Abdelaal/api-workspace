<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateAuthAreaRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'position' => ['sometimes', 'integer', 'min:0'],
            'folder_ids' => ['sometimes', 'array'],
            'folder_ids.*' => ['string', 'distinct'],
            'endpoint_ids' => ['sometimes', 'array'],
            'endpoint_ids.*' => ['string', 'distinct'],
        ];
    }
}
