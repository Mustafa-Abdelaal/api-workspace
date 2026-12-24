<?php

namespace App\DataTransferObjects;

final class LoginDTO extends BaseDTO
{
    /** The device a login without `device_name` gets its token under (one token per device per user). */
    public const DEFAULT_DEVICE_NAME = 'postboy-login';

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
            deviceName: $data['device_name'] ?? self::DEFAULT_DEVICE_NAME,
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
            'email' => ['required_without:token', 'nullable', 'string', 'email', 'max:255'],
            'password' => ['required_without:token', 'nullable', 'string'],
            'token' => ['required_without_all:email,password', 'nullable', 'string'],
            'device_name' => ['nullable', 'string', 'max:255'],
        ];
    }
}
