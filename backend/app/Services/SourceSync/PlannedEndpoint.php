<?php

namespace App\Services\SourceSync;

/** One operation mapped onto an endpoint (ADR 028 §3–§4). */
final class PlannedEndpoint
{
    public function __construct(
        public readonly string $key,
        public readonly string $hash,
        public readonly string $method,
        public readonly string $path,
        /** @var list<string> */
        public readonly array $pathParamKeys,
        /** @var list<array{key: string, value: string, enabled: bool}> */
        public readonly array $queryParams,
        public readonly string $name,
        public readonly ?string $description,
        /** @var list<string> folder names from the root down; empty for the project root */
        public readonly array $folderPath,
        public readonly bool $authNone,
        public readonly ?string $bodyMode,
        public readonly ?string $body,
        /** @var list<PlannedField> */
        public readonly array $requestFields,
        /** The `schema:<Component>` key of the response Resource. */
        public readonly ?string $responseResourceKey,
        /** A generated Resource for an inline response object (`response:<key>`). */
        public readonly ?PlannedResource $inlineResponse,
        /** How `responseResourceKey` is returned (ADR 030 §1): `single`, `list` or `paginated`. */
        public readonly string $responseShape = 'single',
        /** Whether it sits under `data`; always true for a paginator. */
        public readonly bool $responseWrapped = true,
        /** @var list<PlannedField> the keys the endpoint adds to its Resource (ADR 030 §2) */
        public readonly array $responseFields = [],
        /** The body a project with an integration creates the endpoint with: only the fields with a
         *  spec example or default, never a type placeholder (ADR 038 §3); null when none has one. */
        public readonly ?string $seededBody = null,
        /** @var list<array<string, mixed>> what the document says about each query param, in `queryParams` order (source layer) */
        public readonly array $queryParamDocs = [],
        /** The status of the success response the contract reads (the first of 200, 201, then any 2xx). */
        public readonly int $successStatus = 200,
        /** The JSON request body's own `example` in the document; null when it gives none. */
        public readonly mixed $requestExample = null,
        /** The success response's own JSON `example` in the document; null when it gives none. */
        public readonly mixed $responseExample = null,
        /** @var array<int, array{body: mixed, given: bool}> the documented 401, 403, 404 and 422 responses with a JSON body, by status: the document's own `example` (`given`), else one built from the schema */
        public readonly array $errorResponses = [],
        /** @var list<array<string, mixed>> what the document says about each path param, in path order (source layer) */
        public readonly array $pathParamDocs = [],
    ) {}
}
