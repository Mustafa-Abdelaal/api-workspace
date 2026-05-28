<?php

namespace App\DataTransferObjects;

use App\Enums\HttpMethod;
use Illuminate\Validation\Rule;

class EndpointDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $method = null,
        public readonly ?string $path = null,
        public readonly ?string $name = null,
        public readonly ?string $description = null,
        public readonly ?bool $authRequired = null,
        public readonly ?string $resourceId = null,
        public readonly ?string $folderId = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            method: $data['method'] ?? null,
            path: $data['path'] ?? null,
            name: $data['name'] ?? null,
            description: $data['description'] ?? null,
            authRequired: $data['auth_required'] ?? null,
            resourceId: $data['resource_id'] ?? null,
            folderId: $data['folder_id'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'method' => $this->method,
            'path' => $this->path,
            'name' => $this->name,
            'description' => $this->description,
            'auth_required' => $this->authRequired,
            'resource_id' => $this->resourceId,
            'folder_id' => $this->folderId,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'method' => ['sometimes', 'string', Rule::enum(HttpMethod::class)],
            'path' => ['sometimes', 'string', 'max:2048'],
            'description' => ['nullable', 'string'],
            'auth_required' => ['sometimes', 'boolean'],
            'resource_id' => ['sometimes', 'nullable', 'string'],
            'folder_id' => ['sometimes', 'nullable', 'string'],
        ];
    }
}
