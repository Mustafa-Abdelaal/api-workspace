<?php

namespace App\DataTransferObjects;

class EndpointExampleDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $name = null,
        public readonly mixed $requestHeaders = null,
        public readonly mixed $requestQueryParams = null,
        public readonly mixed $requestBody = null,
        public readonly ?int $responseStatusCode = null,
        public readonly mixed $responseBody = null,
        public readonly ?int $order = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            requestHeaders: $data['request_headers'] ?? null,
            requestQueryParams: $data['request_query_params'] ?? null,
            requestBody: $data['request_body'] ?? null,
            responseStatusCode: $data['response_status_code'] ?? null,
            responseBody: $data['response_body'] ?? null,
            order: $data['order'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'request_headers' => $this->requestHeaders,
            'request_query_params' => $this->requestQueryParams,
            'request_body' => $this->requestBody,
            'response_status_code' => $this->responseStatusCode,
            'response_body' => $this->responseBody,
            'order' => $this->order,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'request_headers' => ['sometimes', 'nullable', 'array'],
            'request_query_params' => ['sometimes', 'nullable', 'array'],
            'request_body' => ['sometimes', 'nullable', 'array'],
            'response_status_code' => ['sometimes', 'nullable', 'integer', 'min:100', 'max:599'],
            'response_body' => ['sometimes', 'nullable', 'array'],
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
