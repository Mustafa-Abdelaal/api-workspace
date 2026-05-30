<?php

namespace App\Http\Requests\Concerns;

use App\Enums\HttpMethod;
use Illuminate\Validation\Rule;

trait HasScenarioStepRules
{
    protected static function scenarioStepRules(): array
    {
        return [
            'steps' => ['sometimes', 'array'],
            'steps.*.label' => ['required', 'string', 'max:255'],
            'steps.*.method' => ['required', 'string', Rule::in(array_column(HttpMethod::cases(), 'value'))],
            'steps.*.url' => ['required', 'string', 'max:2048'],
            'steps.*.headers' => ['sometimes', 'nullable', 'array'],
            'steps.*.body' => ['sometimes', 'nullable', 'array'],
            'steps.*.assertions' => ['sometimes', 'nullable', 'array'],
            'steps.*.sort_order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
