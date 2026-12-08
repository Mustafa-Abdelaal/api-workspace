<?php

namespace App\Http\Requests\Concerns;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Rules\ScenarioStepBodyShape;
use Illuminate\Validation\Rule;

trait HasScenarioStepRules
{
    protected static function scenarioStepRules(): array
    {
        return [
            'steps' => ['sometimes', 'array'],
            // The saved step this one was edited from, so a detached step keeps its marker (ADR 037 §6.4).
            'steps.*.id' => ['sometimes', 'nullable', 'string'],
            'steps.*.endpoint_id' => ['sometimes', 'nullable', 'string'],
            'steps.*.label' => ['required', 'string', 'max:255'],
            'steps.*.method' => ['required', 'string', Rule::in(array_column(HttpMethod::cases(), 'value'))],
            'steps.*.url' => ['required', 'string', 'max:2048'],
            'steps.*.headers' => ['sometimes', 'nullable', 'array'],
            'steps.*.path_params' => ['sometimes', 'nullable', 'array'],
            'steps.*.path_params.*' => ['nullable', 'string'],
            'steps.*.body' => ['sometimes', 'nullable', 'array', new ScenarioStepBodyShape],
            // How `body` is read (UX-workflow-file-upload): `multipart` parts and a `binary` file hold a file name, never a file.
            'steps.*.body_mode' => ['sometimes', 'nullable', 'string', Rule::in(['form', 'raw', 'multipart', 'binary'])],
            'steps.*.sort_order' => ['sometimes', 'integer', 'min:0'],
            'steps.*.thread_count' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'steps.*.delay_ms' => ['sometimes', 'nullable', 'integer', 'min:0'],
            'steps.*.auth_type' => ['sometimes', 'nullable', Rule::enum(AuthType::class)],
            'steps.*.auth_config' => ['sometimes', 'nullable', 'array'],
            'steps.*.blocking' => ['sometimes', 'nullable', 'boolean'],
            // "Run as" (ADR 039 §7); the service checks the login belongs to this project.
            'steps.*.auth_login_id' => ['sometimes', 'nullable', 'string'],
            // `false` skips the step in runs (UX-workflow-postman-runner-parity).
            'steps.*.enabled' => ['sometimes', 'boolean'],
            ...static::scenarioStepAssertionRules(),
            ...static::scenarioStepExtractRules(),
        ];
    }

    protected static function scenarioStepExtractRules(): array
    {
        return [
            'steps.*.extract' => ['sometimes', 'nullable', 'array'],
            'steps.*.extract.*.jsonPath' => ['required', 'string'],
            'steps.*.extract.*.variableKey' => ['required', 'string'],
            'steps.*.extract.*.scope' => ['sometimes', 'nullable', 'string', Rule::in(['env', 'project', 'global', 'workflow'])],
        ];
    }

    protected static function scenarioStepAssertionRules(): array
    {
        return [
            'steps.*.assertions' => ['sometimes', 'nullable', 'array'],
            'steps.*.assertions.perThread' => ['sometimes', 'array'],
            'steps.*.assertions.perThread.*.type' => ['required', 'string', Rule::in(['status', 'field', 'arrayLength', 'schema'])],
            'steps.*.assertions.perThread.*.operator' => ['sometimes', 'string', Rule::in(['eq', 'neq', 'exists', 'lte', 'gte'])],
            'steps.*.assertions.perThread.*.path' => ['sometimes', 'string'],
            'steps.*.assertions.perThread.*.expected' => ['sometimes'],
            'steps.*.assertions.perThread.*.resourceId' => ['sometimes', 'string'],
            'steps.*.assertions.batch' => ['sometimes', 'array'],
            'steps.*.assertions.batch.*.type' => ['required', 'string', Rule::in(['statusDistribution'])],
            'steps.*.assertions.batch.*.rules' => ['sometimes', 'array'],
            'steps.*.assertions.batch.*.rules.*.status' => ['required', 'integer'],
            'steps.*.assertions.batch.*.rules.*.count' => ['required', 'array'],
            'steps.*.assertions.batch.*.rules.*.count.operator' => ['required', 'string', Rule::in(['eq', 'lte', 'gte'])],
            'steps.*.assertions.batch.*.rules.*.count.expected' => ['required', 'integer', 'min:0'],
        ];
    }
}
