<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreConcurrencyFixtureRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example 3 */
            'slots_remaining' => ['required', 'integer', 'min:1', 'max:1000'],
        ];
    }
}
