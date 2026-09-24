<?php

namespace App\DataTransferObjects;

final class ProjectDefaultHeaderDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $key = null,
        public readonly ?string $value = null,
        public readonly ?int $order = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            key: $data['key'] ?? null,
            value: $data['value'] ?? null,
            order: $data['order'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'key' => $this->key,
            'value' => $this->value,
            'order' => $this->order,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'key' => ['sometimes', 'required', 'string', 'max:500'],
            'value' => ['sometimes', 'required', 'string', 'max:2000'],
            'order' => ['nullable', 'integer'],
        ];
    }
}
