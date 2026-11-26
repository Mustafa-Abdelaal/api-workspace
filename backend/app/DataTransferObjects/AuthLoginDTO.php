<?php

namespace App\DataTransferObjects;

final class AuthLoginDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $name = null,
        public readonly ?int $position = null,
        public readonly ?string $auth_type = null,
        public readonly ?array $auth_config = null,
        public readonly ?string $login_endpoint_id = null,
        public readonly ?string $token_path = null,
        public readonly ?string $username = null,
        public readonly ?string $password = null,
        public readonly ?string $username_field = null,
        public readonly ?string $password_field = null,
        public readonly ?array $extra_fields = null,
        public readonly ?string $token_variable_key = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            position: isset($data['position']) ? (int) $data['position'] : null,
            auth_type: $data['auth_type'] ?? null,
            auth_config: $data['auth_config'] ?? null,
            login_endpoint_id: $data['login_endpoint_id'] ?? null,
            token_path: $data['token_path'] ?? null,
            username: $data['username'] ?? null,
            password: $data['password'] ?? null,
            username_field: $data['username_field'] ?? null,
            password_field: $data['password_field'] ?? null,
            extra_fields: $data['extra_fields'] ?? null,
            token_variable_key: $data['token_variable_key'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'position' => $this->position,
            'auth_type' => $this->auth_type,
            'auth_config' => $this->auth_config,
            'login_endpoint_id' => $this->login_endpoint_id,
            'token_path' => $this->token_path,
            'username' => $this->username,
            'password' => $this->password,
            'username_field' => $this->username_field,
            'password_field' => $this->password_field,
            'extra_fields' => $this->extra_fields,
            'token_variable_key' => $this->token_variable_key,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'position' => ['sometimes', 'integer', 'min:0'],
            // Any auth a login can send today (ADR 039 §1); `inherit` is what endpoints use to reach a login.
            'auth_type' => ['sometimes', 'string', 'in:none,bearer,basic,api_key,oauth2'],
            'auth_config' => ['sometimes', 'nullable', 'array'],
            'login_endpoint_id' => ['sometimes', 'nullable', 'string'],
            'token_path' => ['sometimes', 'nullable', 'string', 'max:500'],
            'username' => ['sometimes', 'nullable', 'string', 'max:255'],
            'password' => ['sometimes', 'nullable', 'string', 'max:255'],
            'username_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            'password_field' => ['sometimes', 'nullable', 'string', 'max:255'],
            'extra_fields' => ['sometimes', 'nullable', 'array', 'max:20'],
            'extra_fields.*.key' => ['required', 'string', 'max:255'],
            'extra_fields.*.value' => ['nullable', 'string', 'max:2000'],
            'token_variable_key' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
