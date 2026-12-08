<?php

namespace App\DataTransferObjects;

final class IamExchangeDTO extends BaseDTO
{
    public function __construct(
        public readonly string $code,
        public readonly string $codeVerifier,
        public readonly string $redirectUri,
        public readonly string $deviceName,
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            code: $data['code'],
            codeVerifier: $data['code_verifier'],
            redirectUri: $data['redirect_uri'],
            deviceName: $data['device_name'] ?? LoginDTO::DEFAULT_DEVICE_NAME,
        );
    }

    public function toArray(): array
    {
        return [
            'code' => $this->code,
            'code_verifier' => $this->codeVerifier,
            'redirect_uri' => $this->redirectUri,
            'device_name' => $this->deviceName,
        ];
    }

    public static function rules(): array
    {
        return [
            'code' => ['required', 'string', 'max:8192'],
            'code_verifier' => ['required', 'string', 'min:43', 'max:128'],
            'redirect_uri' => ['required', 'string', 'url:http,https', 'max:2048'],
            'device_name' => ['nullable', 'string', 'max:255'],
        ];
    }
}
