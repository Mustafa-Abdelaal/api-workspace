<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateFolderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Orders */
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example 01JD65JQY1YHJSTNCH4STBRQTN */
            'parent_id' => ['sometimes', 'nullable', 'string'],
            /** @example 2 */
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
