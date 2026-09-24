<?php

namespace App\DataTransferObjects;

final class ScenarioSuiteDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $name = null,
        public readonly ?string $description = null,
        public readonly ?int $threadCount = null,
        public readonly ?int $delayMs = null,
        public readonly ?array $steps = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            description: $data['description'] ?? null,
            threadCount: $data['thread_count'] ?? null,
            delayMs: $data['delay_ms'] ?? null,
            steps: $data['steps'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'description' => $this->description,
            'thread_count' => $this->threadCount,
            'delay_ms' => $this->delayMs,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string'],
            'thread_count' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'delay_ms' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
