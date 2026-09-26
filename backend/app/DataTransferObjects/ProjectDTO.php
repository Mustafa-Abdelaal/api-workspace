<?php

namespace App\DataTransferObjects;

final class ProjectDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $name = null,
        public readonly ?string $description = null,
        public readonly ?string $baseUrl = null,
        public readonly ?string $defaultAuthType = null,
        public readonly ?array $defaultAuthConfig = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            description: $data['description'] ?? null,
            baseUrl: $data['base_url'] ?? null,
            defaultAuthType: $data['default_auth_type'] ?? null,
            defaultAuthConfig: $data['default_auth_config'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'description' => $this->description,
            'base_url' => $this->baseUrl,
            'default_auth_type' => $this->defaultAuthType,
            'default_auth_config' => $this->defaultAuthConfig,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'base_url' => ['nullable', 'string', 'max:500'],
            'default_auth_type' => ['nullable', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            'default_auth_config' => ['nullable', 'array'],
        ];
    }
}
