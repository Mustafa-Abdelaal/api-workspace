<?php

namespace App\DataTransferObjects;

final class EnvironmentVariableDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $key = null,
        public readonly ?string $value = null,
        public readonly ?bool $is_secret = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            key: $data['key'] ?? null,
            value: $data['value'] ?? null,
            is_secret: $data['is_secret'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'key' => $this->key,
            'value' => $this->value,
            'is_secret' => $this->is_secret,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'key' => ['sometimes', 'string', 'max:255'],
            'value' => ['sometimes', 'nullable', 'string'],
            'is_secret' => ['sometimes', 'nullable', 'boolean'],
        ];
    }
}
