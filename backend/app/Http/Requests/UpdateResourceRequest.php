<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateResourceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Order */
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example An order with its line items and status. */
            'description' => ['nullable', 'string'],
            /** @example 01JDCD0D2ZC34QANY9P7GK0XRQ */
            'parent_id' => ['nullable', 'string'],
        ];
    }
}
