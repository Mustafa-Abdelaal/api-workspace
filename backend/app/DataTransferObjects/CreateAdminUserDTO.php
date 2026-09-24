<?php

namespace App\DataTransferObjects;

final class CreateAdminUserDTO extends BaseDTO
{
    public function __construct(
        public readonly string $name,
        public readonly string $email,
        public readonly string $password,
        public readonly ?string $projectId = null,
        public readonly ?string $role = null,
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'],
            email: $data['email'],
            password: $data['password'],
            projectId: $data['project_id'] ?? null,
            role: $data['role'] ?? null,
        );
    }

    public function toArray(): array
    {
        return [
            'name' => $this->name,
            'email' => $this->email,
            'password' => $this->password,
        ];
    }

    public static function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'project_id' => ['sometimes', 'nullable', 'string', 'exists:projects,id'],
            'role' => ['required_with:project_id', 'nullable', 'string', 'in:backend,frontend,qa'],
        ];
    }
}
