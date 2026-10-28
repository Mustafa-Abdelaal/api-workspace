<?php

namespace App\DataTransferObjects;

use App\Enums\HistoryEntryKind;
use Illuminate\Validation\Rule;

final class RequestHistoryEntryDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $kind = null,
        public readonly ?string $method = null,
        public readonly ?string $url = null,
        public readonly mixed $requestHeaders = null,
        public readonly ?string $requestBody = null,
        public readonly ?int $responseStatusCode = null,
        public readonly mixed $responseHeaders = null,
        public readonly ?string $responseBody = null,
        public readonly ?int $durationMs = null,
        public readonly ?string $authLoginName = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            kind: $data['kind'] ?? null,
            method: $data['method'] ?? null,
            url: $data['url'] ?? null,
            requestHeaders: $data['request_headers'] ?? null,
            requestBody: $data['request_body'] ?? null,
            responseStatusCode: $data['response_status_code'] ?? null,
            responseHeaders: $data['response_headers'] ?? null,
            responseBody: $data['response_body'] ?? null,
            durationMs: $data['duration_ms'] ?? null,
            authLoginName: $data['auth_login_name'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'kind' => $this->kind,
            'method' => $this->method,
            'url' => $this->url,
            'request_headers' => $this->requestHeaders,
            'request_body' => $this->requestBody,
            'response_status_code' => $this->responseStatusCode,
            'response_headers' => $this->responseHeaders,
            'response_body' => $this->responseBody,
            'duration_ms' => $this->durationMs,
            'auth_login_name' => $this->authLoginName,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'kind' => ['sometimes', Rule::enum(HistoryEntryKind::class)],
            'method' => ['required', 'string', 'max:10'],
            'url' => ['required', 'string', 'max:2048'],
            'request_headers' => ['nullable', 'array'],
            'request_body' => ['nullable', 'string'],
            'response_status_code' => ['required', 'integer', 'min:0', 'max:599'],
            'response_headers' => ['nullable', 'array'],
            'response_body' => ['nullable', 'string'],
            'duration_ms' => ['required', 'integer', 'min:0'],
            'auth_login_name' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
