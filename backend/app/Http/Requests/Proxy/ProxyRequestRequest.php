<?php

namespace App\Http\Requests\Proxy;

use Illuminate\Foundation\Http\FormRequest;

class ProxyRequestRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example GET */
            'method' => ['required', 'string', 'in:GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS'],
            /** @example https://api.example.com/orders */
            'url' => ['required', 'string', 'url:http,https'],
            /** @example [{"key":"Accept","value":"application/json","enabled":true}] */
            'headers' => ['array'],
            /** @example quantity=2&sku=ABC-123 */
            'body' => ['nullable', 'string'],
        ];
    }
}
