<?php

namespace App\Http\Requests\Auth;

use App\Services\IamSignInService;
use Illuminate\Foundation\Http\FormRequest;

class IamExchangeRequest extends FormRequest
{
    public function authorize(IamSignInService $iamSignInService): bool
    {
        // Switched off, the route does not exist (ADR 040 §5): 404 before any validation.
        abort_unless($iamSignInService->isEnabled(), 404);

        return true;
    }

    public function rules(): array
    {
        return [
            /** @example def50200a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8 */
            'code' => ['required', 'string', 'max:8192'],
            /** @example dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk */
            'code_verifier' => ['required', 'string', 'min:43', 'max:128'],
            /** @example https://postboy.example.com/oauth2/callback */
            'redirect_uri' => ['required', 'string', 'url:http,https', 'max:2048'],
            /** @example postboy-web */
            'device_name' => ['nullable', 'string', 'max:255'],
        ];
    }
}
