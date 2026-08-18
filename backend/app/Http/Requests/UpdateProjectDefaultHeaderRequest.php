<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateProjectDefaultHeaderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** See `StoreProjectDefaultHeaderRequest::prepareForValidation()` (audit F-H6). */
    protected function prepareForValidation(): void
    {
        if (is_string($this->input('key'))) {
            $this->merge(['key' => trim($this->input('key'))]);
        }
    }

    public function rules(): array
    {
        return [
            'key' => ['sometimes', 'required', 'string', 'max:500'],
            'value' => ['sometimes', 'required', 'string', 'max:2000'],
            'order' => ['nullable', 'integer'],
        ];
    }
}
