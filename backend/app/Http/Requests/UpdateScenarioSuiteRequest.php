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
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string'],
            'thread_count' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'delay_ms' => ['sometimes', 'integer', 'min:0'],
            ...static::scenarioStepRules(),
        ];
    }

    protected function jsonObjectFields(): array
    {
        return ['steps.*.body'];
    }
}
