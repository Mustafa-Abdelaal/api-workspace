<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProjectDefaultHeaderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'key' => ['required', 'string', 'max:500'],
            'value' => ['required', 'string', 'max:2000'],
            'order' => ['nullable', 'integer'],
        ];
    }
}
