<?php

namespace App\Http\Requests;

use App\DataTransferObjects\FieldDTO;
use App\Enums\FieldType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreBatchFieldRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example [] */
            'fields' => ['required', 'array', 'min:1', 'max:100'],
            'fields.*.name' => ['required', 'string', 'max:255'],
            'fields.*.type' => ['required', 'string', Rule::enum(FieldType::class)],
            'fields.*.required' => ['sometimes', 'boolean'],
            'fields.*.nullable' => ['sometimes', 'boolean'],
            'fields.*.default_value' => ['nullable', 'string'],
            'fields.*.example' => ['nullable', 'string'],
            'fields.*.enum_values' => ['nullable', 'array'],
            'fields.*.enum_values.*' => ['string'],
            'fields.*.resource_id' => ['nullable', 'string', 'exists:resources,id'],
            'fields.*.description' => ['nullable', 'string', 'max:'.FieldDTO::DESCRIPTION_MAX],
        ];
    }
}
