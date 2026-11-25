<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreResourceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Order */
            'name' => ['required', 'string', 'max:255'],
            /** @example An order with its line items and status. */
            'description' => ['nullable', 'string'],
            /** @example 01JD8K47YVT56N61P1RDRV2XP3 */
            'parent_id' => ['nullable', 'string'],
        ];
    }
}
