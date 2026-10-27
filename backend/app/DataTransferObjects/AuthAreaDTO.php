<?php

namespace App\DataTransferObjects;

final class AuthAreaDTO extends BaseDTO
{
    /**
     * @param  list<string>|null  $folder_ids  The area's folder targets; replaces the whole list when provided.
     * @param  list<string>|null  $endpoint_ids  The area's single-endpoint targets; replaces the whole list when provided.
     */
    public function __construct(
        public readonly ?string $name = null,
        public readonly ?int $position = null,
        public readonly ?array $folder_ids = null,
        public readonly ?array $endpoint_ids = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            position: isset($data['position']) ? (int) $data['position'] : null,
            folder_ids: isset($data['folder_ids']) ? array_values($data['folder_ids']) : null,
            endpoint_ids: isset($data['endpoint_ids']) ? array_values($data['endpoint_ids']) : null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'position' => $this->position,
            'folder_ids' => $this->folder_ids,
            'endpoint_ids' => $this->endpoint_ids,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'position' => ['sometimes', 'integer', 'min:0'],
            'folder_ids' => ['sometimes', 'array'],
            'folder_ids.*' => ['string', 'distinct'],
            'endpoint_ids' => ['sometimes', 'array'],
            'endpoint_ids.*' => ['string', 'distinct'],
        ];
    }
}
