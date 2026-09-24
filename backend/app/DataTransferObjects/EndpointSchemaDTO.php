<?php

namespace App\DataTransferObjects;

final class EndpointSchemaDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $description = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            description: $data['description'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'description' => $this->description,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'description' => ['nullable', 'string'],
        ];
    }
}
