<?php

namespace App\DataTransferObjects;

class ProjectMemberDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $userId = null,
        public readonly ?string $role = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            userId: $data['user_id'] ?? null,
            role: $data['role'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'user_id' => $this->userId,
            'role' => $this->role,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'user_id' => ['sometimes', 'string'],
            'role' => ['sometimes', 'string'],
        ];
    }
}
