<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProjectDefaultHeaderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * The unique-per-project check on `key` relies on the column's case-insensitive
     * (`utf8mb4_unicode_ci`) collation to catch a case-only duplicate, but that collation
     * is PAD SPACE, not whitespace-insensitive — a leading/trailing-space variant of an
     * existing key would pass the DB check and create a second row the frontend's own
     * `normalizeHeaderKey()` (`.trim().toLowerCase()`) silently collapses back into one,
     * dropping it from what's actually sent (audit F-H6).
     */
    protected function prepareForValidation(): void
    {
        if (is_string($this->input('key'))) {
            $this->merge(['key' => trim($this->input('key'))]);
        }
    }

    public function rules(): array
    {
        return [
            /** @example Accept */
            'key' => ['required', 'string', 'max:500'],
            /** @example application/json */
            'value' => ['required', 'string', 'max:2000'],
            /** @example 2 */
            'order' => ['nullable', 'integer'],
        ];
    }
}
