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
            /** @example Seller app */
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example 2 */
            'position' => ['sometimes', 'integer', 'min:0'],
            /** @example ["01JDAD0S0NJZJQT10F45CV67GD","01JD2HR5E981MX4XW72BEV8DPB"] */
            'folder_ids' => ['sometimes', 'array'],
            'folder_ids.*' => ['string', 'distinct'],
            /** @example ["01JD252FMNYKGS050BM72Z67R5","01JDG9CHEVJHJVM5A3YDPBJ9WZ"] */
            'endpoint_ids' => ['sometimes', 'array'],
            'endpoint_ids.*' => ['string', 'distinct'],
        ];
    }
}
