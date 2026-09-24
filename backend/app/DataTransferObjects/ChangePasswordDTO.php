<?php

namespace App\DataTransferObjects;

final class ChangePasswordDTO extends BaseDTO
{
    public function __construct(
        public readonly string $currentPassword,
        public readonly string $password,
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            currentPassword: $data['current_password'],
            password: $data['password'],
        );
    }

    public function toArray(): array
    {
        return [
            'password' => $this->password,
        ];
    }

    public static function rules(): array
    {
        return [
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ];
    }
}
