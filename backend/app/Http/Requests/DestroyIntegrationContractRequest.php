<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** Removing a stored contract (ADR 031 §6). `allow_mass_delete` confirms a removal that would delete
 *  more than the safety net allows (ADR 037 §5); without it such a removal is a 409. */
class DestroyIntegrationContractRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example true */
            'allow_mass_delete' => ['sometimes', 'boolean'],
        ];
    }
}
