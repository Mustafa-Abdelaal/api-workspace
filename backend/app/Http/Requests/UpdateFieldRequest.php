<?php

namespace App\Http\Requests;

use App\DataTransferObjects\FieldDTO;
use App\Enums\FieldType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateFieldRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example customer_email */
            'name' => ['sometimes', 'filled', 'string', 'max:255'],
            /** @example string */
            'type' => ['sometimes', 'string', Rule::enum(FieldType::class)],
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
            /** @example 01JDC7012V2NANCV6QCH2BYNWN */
            'resource_id' => ['nullable', 'string', 'exists:resources,id'],
            /** @example The buyer's login email. */
            'description' => ['nullable', 'string', 'max:'.FieldDTO::DESCRIPTION_MAX],
        ];
    }
}
