<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\HasScenarioStepRules;
use Illuminate\Foundation\Http\FormRequest;

class UpdateScenarioSuiteRequest extends FormRequest
{
    use HasScenarioStepRules;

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
}
