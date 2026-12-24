<?php

namespace App\DataTransferObjects;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Enums\ResponseShape;
use Illuminate\Validation\Rule;

final class EndpointDTO extends BaseDTO
{
    /** The longest an endpoint, or one proxied send, may wait for its reply. */
    public const MAX_WAIT_SECONDS = 300;

    public function __construct(
        public readonly ?string $method = null,
        public readonly ?string $path = null,
        public readonly ?string $name = null,
        public readonly ?string $description = null,
        public readonly ?string $notes = null,
        /** @var array<string, string>|null keyed `body:<dotted path>`, `query:<key>`, `header:<key>` (ADR 038 §3) */
        public readonly ?array $fieldNotes = null,
        /** the Postman request the enrich import paired this endpoint with (ADR 038 §6) */
        public readonly ?string $postmanItemId = null,
        public readonly ?string $authType = null,
        public readonly ?array $authConfig = null,
        public readonly mixed $queryParams = null,
        /** @var list<array<string, mixed>>|null what the OpenAPI document says about each query param; import-only, no request rule accepts it */
        public readonly ?array $queryParamDocs = null,
        public readonly mixed $headers = null,
        public readonly mixed $pathParams = null,
        /** @var list<array<string, mixed>>|null the same for each path param; import-only too */
        public readonly ?array $pathParamDocs = null,
        public readonly ?string $body = null,
        public readonly ?string $bodyMode = null,
        public readonly ?array $chainRules = null,
        public readonly ?int $waitSeconds = null,
        public readonly ?string $resourceId = null,
        public readonly ?string $responseShape = null,
        public readonly ?bool $responseWrapped = null,
        public readonly ?string $requestSchemaId = null,
        public readonly ?string $folderId = null,
        public readonly ?int $order = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            method: $data['method'] ?? null,
            path: $data['path'] ?? null,
            name: $data['name'] ?? null,
            description: $data['description'] ?? null,
            notes: $data['notes'] ?? null,
            // No notes is stored as null, never as an empty list.
            fieldNotes: ($data['field_notes'] ?? []) === [] ? null : $data['field_notes'],
            postmanItemId: $data['postman_item_id'] ?? null,
            authType: $data['auth_type'] ?? null,
            authConfig: $data['auth_config'] ?? null,
            queryParams: $data['query_params'] ?? null,
            queryParamDocs: $data['query_param_docs'] ?? null,
            headers: $data['headers'] ?? null,
            pathParams: $data['path_params'] ?? null,
            pathParamDocs: $data['path_param_docs'] ?? null,
            body: $data['body'] ?? null,
            bodyMode: $data['body_mode'] ?? null,
            chainRules: $data['chain_rules'] ?? null,
            waitSeconds: isset($data['wait_seconds']) ? (int) $data['wait_seconds'] : null,
            resourceId: $data['resource_id'] ?? null,
            responseShape: $data['response_shape'] ?? null,
            responseWrapped: isset($data['response_wrapped']) ? (bool) $data['response_wrapped'] : null,
            requestSchemaId: $data['request_schema_id'] ?? null,
            folderId: $data['folder_id'] ?? null,
            order: isset($data['order']) ? (int) $data['order'] : null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'method' => $this->method,
            'path' => $this->path,
            'name' => $this->name,
            'description' => $this->description,
            'notes' => $this->notes,
            'field_notes' => $this->fieldNotes,
            'postman_item_id' => $this->postmanItemId,
            'auth_type' => $this->authType,
            'auth_config' => $this->authConfig,
            'query_params' => $this->queryParams,
            'query_param_docs' => $this->queryParamDocs,
            'headers' => $this->headers,
            'path_params' => $this->pathParams,
            'path_param_docs' => $this->pathParamDocs,
            'body' => $this->body,
            'body_mode' => $this->bodyMode,
            'chain_rules' => $this->chainRules,
            'wait_seconds' => $this->waitSeconds,
            'resource_id' => $this->resourceId,
            'response_shape' => $this->responseShape,
            'response_wrapped' => $this->responseWrapped,
            'request_schema_id' => $this->requestSchemaId,
            'folder_id' => $this->folderId,
            'order' => $this->order,
        ], array_flip($this->provided));
    }

    /** The team's notes (ADR 038 §3): free text, and one note per body field, query param or header,
     *  keyed `body:<dotted path>`, `query:<key>` or `header:<key>`. */
    public static function notesRules(): array
    {
        return [
            'notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
            'field_notes' => ['sometimes', 'nullable', 'array', 'max:500', function (string $attribute, mixed $value, \Closure $fail): void {
                foreach (array_keys((array) $value) as $key) {
                    if (! is_string($key) || preg_match('/^(body|query|header):.+$/', $key) !== 1) {
                        $fail('Each field note is keyed body:<field>, query:<key> or header:<key>.');

                        return;
                    }
                }
            }],
            'field_notes.*' => ['string', 'max:2000'],
        ];
    }

    /** Null keeps the default wait. */
    public static function waitSecondsRules(): array
    {
        return ['sometimes', 'nullable', 'integer', 'min:1', 'max:'.self::MAX_WAIT_SECONDS];
    }

    public static function rules(): array
    {
        return [
            'method' => ['sometimes', 'string', Rule::enum(HttpMethod::class)],
            'path' => ['sometimes', 'string', 'max:2048'],
            'description' => ['nullable', 'string'],
            ...self::notesRules(),
            'postman_item_id' => ['sometimes', 'nullable', 'string', 'max:255'],
            'auth_type' => ['sometimes', Rule::enum(AuthType::class)],
            'auth_config' => ['sometimes', 'nullable', 'array'],
            'query_params' => ['sometimes', 'nullable', 'array'],
            'headers' => ['sometimes', 'nullable', 'array'],
            'path_params' => ['sometimes', 'nullable', 'array'],
            'path_params.*' => ['nullable', 'string'],
            'body' => ['sometimes', 'nullable', 'string'],
            'body_mode' => ['sometimes', 'nullable', 'string', Rule::in(['form', 'urlencoded', 'raw', 'multipart', 'binary'])],
            'chain_rules' => ['sometimes', 'nullable', 'array', 'list', 'max:50'],
            'chain_rules.*.json_path' => ['required', 'string', 'max:1024'],
            'chain_rules.*.variable_key' => ['required', 'string', 'max:255'],
            'chain_rules.*.scope' => ['required', 'string', Rule::in(['env', 'project', 'global'])],
            'wait_seconds' => self::waitSecondsRules(),
            'resource_id' => ['sometimes', 'nullable', 'string'],
            'response_shape' => ['sometimes', 'string', Rule::enum(ResponseShape::class)],
            'response_wrapped' => ['sometimes', 'boolean'],
            'request_schema_id' => ['sometimes', 'nullable', 'string'],
            'folder_id' => ['sometimes', 'nullable', 'string'],
            'order' => ['sometimes', 'integer', 'min:0'],
            'name' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
