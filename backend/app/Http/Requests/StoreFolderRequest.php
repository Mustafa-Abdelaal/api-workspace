<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreFolderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Orders */
            'name' => ['required', 'string', 'max:255'],
            /** @example 01JD0FCQMZ8ZJF2VWSCH61ESWQ */
            'parent_id' => ['nullable', 'string'],
            /** @example 2 */
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
