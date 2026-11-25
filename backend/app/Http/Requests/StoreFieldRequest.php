<?php

namespace App\Http\Requests;

use App\DataTransferObjects\FieldDTO;
use App\Enums\FieldType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreFieldRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example customer_email */
            'name' => ['required', 'string', 'max:255'],
            /** @example string */
            'type' => ['required', 'string', Rule::enum(FieldType::class)],
            /** @example true */
            'required' => ['sometimes', 'boolean'],
            /** @example true */
            'nullable' => ['sometimes', 'boolean'],
            /** @example maya.cohen@example.com */
            'default_value' => ['nullable', 'string'],
            /** @example maya.cohen@example.com */
            'example' => ['nullable', 'string'],
            /** @example [] */
            'enum_values' => ['nullable', 'array'],
            'enum_values.*' => ['string'],
            /** @example 01JDPNC92NWKY1Y1YDJDYXJFR7 */
            'resource_id' => ['nullable', 'string', 'exists:resources,id'],
            /** @example The buyer's login email. */
            'description' => ['nullable', 'string', 'max:'.FieldDTO::DESCRIPTION_MAX],
        ];
    }
}
