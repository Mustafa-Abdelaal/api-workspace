<?php

namespace App\DataTransferObjects;

final class LoginDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $email,
        public readonly ?string $password,
        public readonly ?string $token,
        public readonly string $deviceName,
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            email: $data['email'] ?? null,
            password: $data['password'] ?? null,
            token: $data['token'] ?? null,
            deviceName: $data['device_name'],
        );
    }

    public function toArray(): array
    {
        return [
            'email' => $this->email,
            'password' => $this->password,
            'token' => $this->token,
            'device_name' => $this->deviceName,
        ];
    }

    public static function rules(): array
    {
        return [
            'email' => ['required_without:token', 'nullable', 'string', 'email'],
            'password' => ['required_without:token', 'nullable', 'string'],
            'token' => ['required_without_all:email,password', 'nullable', 'string'],
            'device_name' => ['required', 'string', 'max:255'],
        ];
    }
}
