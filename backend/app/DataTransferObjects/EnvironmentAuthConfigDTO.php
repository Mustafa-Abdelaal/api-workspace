<?php

namespace App\DataTransferObjects;

final class EnvironmentAuthConfigDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $login_endpoint_id = null,
        public readonly ?string $token_path = null,
        public readonly ?string $username = null,
        public readonly ?string $password = null,
        public readonly ?string $username_field = null,
        public readonly ?string $password_field = null,
        public readonly ?string $token_variable_key = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            login_endpoint_id: $data['login_endpoint_id'] ?? null,
            token_path: $data['token_path'] ?? null,
            username: $data['username'] ?? null,
            password: $data['password'] ?? null,
            username_field: $data['username_field'] ?? null,
            password_field: $data['password_field'] ?? null,
            token_variable_key: $data['token_variable_key'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'login_endpoint_id' => $this->login_endpoint_id,
            'token_path' => $this->token_path,
            'username' => $this->username,
            'password' => $this->password,
            'username_field' => $this->username_field,
            'password_field' => $this->password_field,
            'token_variable_key' => $this->token_variable_key,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'login_endpoint_id' => ['sometimes', 'nullable', 'string'],
            'token_path' => ['sometimes', 'nullable', 'string', 'max:500'],
            'username' => ['sometimes', 'nullable', 'string', 'max:255'],
            'password' => ['sometimes', 'nullable', 'string', 'max:255'],
            'username_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            'password_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            'token_variable_key' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
