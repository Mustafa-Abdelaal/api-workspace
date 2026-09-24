<?php

namespace App\DataTransferObjects;

final class ProxyRequestDTO extends BaseDTO
{
    public function __construct(
        public readonly string $method,
        public readonly string $url,
        public readonly array $headers,
        public readonly ?string $body,
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            method: $data['method'],
            url: $data['url'],
            headers: $data['headers'] ?? [],
            body: $data['body'] ?? null,
        );
    }

    public function toArray(): array
    {
        return [
            'method' => $this->method,
            'url' => $this->url,
            'headers' => $this->headers,
            'body' => $this->body,
        ];
    }

    public static function rules(): array
    {
        return [
            'method' => ['required', 'string', 'in:GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS'],
            'url' => ['required', 'string', 'url:http,https'],
            'headers' => ['array'],
            'body' => ['nullable', 'string'],
        ];
    }
}
