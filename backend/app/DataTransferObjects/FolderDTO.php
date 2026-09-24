<?php

namespace App\DataTransferObjects;

final class FolderDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $name = null,
        public readonly ?string $parentId = null,
        public readonly ?int $order = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            parentId: $data['parent_id'] ?? null,
            order: $data['order'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'parent_id' => $this->parentId,
            'order' => $this->order,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'parent_id' => ['sometimes', 'nullable', 'string'],
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
