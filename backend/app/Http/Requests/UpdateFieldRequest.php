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
            'name' => ['sometimes', 'filled', 'string', 'max:255'],
            'type' => ['sometimes', 'string', Rule::enum(FieldType::class)],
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
