<?php

namespace App\DataTransferObjects;

final class VariableOverrideDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $key = null,
        public readonly ?string $value = null,
        public readonly ?bool $is_secret = null,
        public readonly ?string $environment_id = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            key: $data['key'] ?? null,
            value: $data['value'] ?? null,
            is_secret: $data['is_secret'] ?? null,
            environment_id: $data['environment_id'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'key' => $this->key,
            'value' => $this->value,
            'is_secret' => $this->is_secret,
            'environment_id' => $this->environment_id,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'key' => ['sometimes', 'string', 'max:255'],
            'value' => ['sometimes', 'nullable', 'string'],
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
            'environment_id' => ['sometimes', 'nullable', 'string', 'ulid'],
        ];
    }
}
