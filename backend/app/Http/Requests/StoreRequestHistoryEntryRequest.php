<?php

namespace App\Http\Requests;

use App\Enums\HistoryEntryKind;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRequestHistoryEntryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example request */
            'kind' => ['sometimes', Rule::enum(HistoryEntryKind::class)],
            /** @example GET */
            'method' => ['required', 'string', 'max:10'],
            /** @example https://api.example.com/orders */
            'url' => ['required', 'string', 'max:2048'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'request_headers' => ['nullable', 'array'],
            /** @example quantity=2&sku=ABC-123 */
            'request_body' => ['nullable', 'string'],
            /** @example 200 */
            'response_status_code' => ['required', 'integer', 'min:0', 'max:599'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'response_headers' => ['nullable', 'array'],
            /** @example quantity=2&sku=ABC-123 */
            'response_body' => ['nullable', 'string'],
            /** @example 142 */
            'duration_ms' => ['required', 'integer', 'min:0'],
            // The login the request was sent with, as a name (ADR 039 §8); absent for No Auth or one login.
            /** @example Seller */
            'auth_login_name' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
