<?php

namespace App\DataTransferObjects;

final class ScenarioRunDTO extends BaseDTO
{
    public function __construct(
        public readonly ?array $steps = null,
        public readonly ?array $threadVariables = null,
        public readonly ?bool $passed = null,
        public readonly ?string $startedAt = null,
        public readonly ?string $finishedAt = null,
        public readonly ?string $environmentName = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            steps: $data['steps'] ?? null,
            threadVariables: $data['thread_variables'] ?? null,
            passed: array_key_exists('passed', $data) ? $data['passed'] : null,
            startedAt: $data['started_at'] ?? null,
            finishedAt: $data['finished_at'] ?? null,
            environmentName: $data['environment_name'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'steps' => $this->steps,
            'thread_variables' => $this->threadVariables,
            'passed' => $this->passed,
            'started_at' => $this->startedAt,
            'finished_at' => $this->finishedAt,
            'environment_name' => $this->environmentName,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'steps' => ['required', 'array'],
            'thread_variables' => ['sometimes', 'nullable', 'array'],
            'passed' => ['sometimes', 'nullable', 'boolean'],
            'started_at' => ['required', 'date'],
            'finished_at' => ['required', 'date'],
            'environment_name' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
