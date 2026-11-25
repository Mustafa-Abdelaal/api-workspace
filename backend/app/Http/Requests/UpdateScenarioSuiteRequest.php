<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\HasScenarioStepRules;
use App\Http\Requests\Concerns\PreservesJsonObjects;
use Illuminate\Foundation\Http\FormRequest;

class UpdateScenarioSuiteRequest extends FormRequest
{
    use HasScenarioStepRules;
    use PreservesJsonObjects;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example Checkout smoke test */
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            /** @example Places an order and checks it shows up in the list. */
            'description' => ['sometimes', 'nullable', 'string'],
            /** @example 3 */
            'thread_count' => ['sometimes', 'integer', 'min:1', 'max:50'],
            /** @example 142 */
            'delay_ms' => ['sometimes', 'integer', 'min:0'],
            ...static::scenarioStepRules(),
            // Keyed again (same rule) so the API document carries the field's example.
            /** @example [{"endpoint_id":"01JDYQPK8H8QRD6H614N8Z8HW9","label":"Place an order","method":"POST","url":"{{baseUrl}}/orders","sort_order":1,"enabled":true}] */
            'steps' => static::scenarioStepRules()['steps'],
        ];
    }

    protected function jsonObjectFields(): array
    {
        return ['steps.*.body'];
    }
}
