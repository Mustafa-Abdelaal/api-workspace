<?php

namespace App\DataTransferObjects;

use App\Enums\ResponseShape;
use Illuminate\Validation\Rule;

final class EndpointExampleDTO extends BaseDTO
{
    public function __construct(
        public readonly ?string $name = null,
        public readonly ?string $requestMethod = null,
        public readonly ?string $requestUrl = null,
        public readonly mixed $requestHeaders = null,
        public readonly mixed $requestQueryParams = null,
        public readonly mixed $requestBody = null,
        public readonly ?int $responseStatusCode = null,
        public readonly mixed $responseBody = null,
        public readonly mixed $responseHeaders = null,
        public readonly ?string $responseBodyText = null,
        public readonly mixed $contractSnapshot = null,
        public readonly ?int $order = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            requestMethod: $data['request_method'] ?? null,
            requestUrl: $data['request_url'] ?? null,
            requestHeaders: $data['request_headers'] ?? null,
            requestQueryParams: $data['request_query_params'] ?? null,
            requestBody: $data['request_body'] ?? null,
            responseStatusCode: $data['response_status_code'] ?? null,
            responseBody: $data['response_body'] ?? null,
            responseHeaders: $data['response_headers'] ?? null,
            responseBodyText: $data['response_body_text'] ?? null,
            contractSnapshot: $data['contract_snapshot'] ?? null,
            order: $data['order'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'request_method' => $this->requestMethod,
            'request_url' => $this->requestUrl,
            'request_headers' => $this->requestHeaders,
            'request_query_params' => $this->requestQueryParams,
            'request_body' => $this->requestBody,
            'response_status_code' => $this->responseStatusCode,
            'response_body' => $this->responseBody,
            'response_headers' => $this->responseHeaders,
            'response_body_text' => $this->responseBodyText,
            'contract_snapshot' => $this->contractSnapshot,
            'order' => $this->order,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'string', 'max:255'],
            'request_method' => ['sometimes', 'nullable', 'string', 'max:10'],
            'request_url' => ['sometimes', 'nullable', 'string', 'max:2048'],
            'request_headers' => ['sometimes', 'nullable', 'array'],
            'request_query_params' => ['sometimes', 'nullable', 'array'],
            'request_body' => ['sometimes', 'nullable', 'array'],
            'response_status_code' => ['sometimes', 'nullable', 'integer', 'min:100', 'max:599'],
            'response_body' => ['sometimes', 'nullable', 'array'],
            'response_headers' => ['sometimes', 'nullable', 'array'],
            'response_headers.*' => ['nullable', 'string'],
            'response_body_text' => ['sometimes', 'nullable', 'string', 'prohibits:response_body'],
            'contract_snapshot' => ['sometimes', 'nullable', 'array'],
            'contract_snapshot.dto' => ['sometimes', 'nullable', 'array'],
            'contract_snapshot.dto.*.name' => ['required_with:contract_snapshot.dto', 'string'],
            'contract_snapshot.dto.*.type' => ['required_with:contract_snapshot.dto', 'string'],
            'contract_snapshot.resource' => ['sometimes', 'nullable', 'array'],
            'contract_snapshot.resource.*.name' => ['required_with:contract_snapshot.resource', 'string'],
            'contract_snapshot.resource.*.type' => ['required_with:contract_snapshot.resource', 'string'],
            // `nullable` skips the key check for `response: null` (no linked Resource); an array must carry all three.
            'contract_snapshot.response' => ['sometimes', 'nullable', 'array', 'required_array_keys:shape,wrapped,extra'],
            'contract_snapshot.response.shape' => ['sometimes', Rule::enum(ResponseShape::class)],
            'contract_snapshot.response.wrapped' => ['sometimes', 'boolean'],
            'contract_snapshot.response.extra' => ['sometimes', 'array'],
            'contract_snapshot.response.extra.*.name' => ['required_with:contract_snapshot.response.extra', 'string'],
            'contract_snapshot.response.extra.*.type' => ['required_with:contract_snapshot.response.extra', 'string'],
            'order' => ['sometimes', 'integer', 'min:0'],
        ];
    }
}
