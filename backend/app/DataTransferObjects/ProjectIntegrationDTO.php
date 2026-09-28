<?php

namespace App\DataTransferObjects;

final class ProjectIntegrationDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $key = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            key: $data['key'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'key' => $this->key,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'key' => ['required', 'string', 'regex:/^[a-z0-9][a-z0-9-]{1,62}$/'],
        ];
    }
}
