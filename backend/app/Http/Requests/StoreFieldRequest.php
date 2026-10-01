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
            'name' => ['required', 'string', 'max:255'],
            'type' => ['required', 'string', Rule::enum(FieldType::class)],
            'required' => ['sometimes', 'boolean'],
            'nullable' => ['sometimes', 'boolean'],
            'default_value' => ['nullable', 'string'],
            'example' => ['nullable', 'string'],
            'enum_values' => ['nullable', 'array'],
            'enum_values.*' => ['string'],
            'resource_id' => ['nullable', 'string', 'exists:resources,id'],
            'description' => ['nullable', 'string', 'max:'.FieldDTO::DESCRIPTION_MAX],
        ];
    }
}
