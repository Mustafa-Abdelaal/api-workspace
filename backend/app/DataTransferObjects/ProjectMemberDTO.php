<?php

namespace App\DataTransferObjects;

final class ProjectMemberDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $userId = null,
        public readonly ?string $role = null,
        public readonly ?string $name = null,
        public readonly ?string $email = null,
        public readonly ?bool $canEdit = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            userId: $data['user_id'] ?? null,
            role: $data['role'] ?? null,
            name: $data['name'] ?? null,
            email: $data['email'] ?? null,
            canEdit: array_key_exists('can_edit', $data) ? (bool) $data['can_edit'] : null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'user_id' => $this->userId,
            'role' => $this->role,
            'name' => $this->name,
            'email' => $this->email,
            'can_edit' => $this->canEdit,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'user_id' => ['sometimes', 'string'],
            'role' => ['sometimes', 'string'],
            'name' => ['sometimes', 'string'],
            'email' => ['sometimes', 'string'],
            'can_edit' => ['sometimes', 'boolean'],
        ];
    }
}
