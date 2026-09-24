<?php

namespace App\DataTransferObjects;

final class EnvironmentVariableDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $key = null,
        public readonly ?string $value = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            key: $data['key'] ?? null,
            value: $data['value'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'key' => $this->key,
            'value' => $this->value,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'key' => ['sometimes', 'string', 'max:255'],
            'value' => ['sometimes', 'nullable', 'string'],
        ];
    }
}
