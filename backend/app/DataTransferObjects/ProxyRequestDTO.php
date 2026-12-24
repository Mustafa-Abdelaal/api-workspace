<?php

namespace App\DataTransferObjects;

use Illuminate\Http\UploadedFile;

final class ProxyRequestDTO extends BaseDTO
{
    /** The largest single file a multipart send may carry, in kilobytes. */
    public const MAX_FILE_KB = 10240;

    /** The largest total of every file in one multipart send, in bytes. */
    public const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

    /** The most parts (text fields and files together) one multipart send may carry. */
    public const MAX_PARTS = 100;

    /**
     * @param  array<string, string>  $headers
     * @param  list<array{name: string, value: ?string, file: ?UploadedFile}>|null  $parts  Form-data fields in order, for a multipart send; `null` for a plain body.
     * @param  ?UploadedFile  $binary  One file sent as the whole body (a Binary send); `null` for any other body.
     * @param  list<string>  $credentialHeaders  Names of the headers that carry a credential, kept from another origin on a redirect.
     * @param  ?int  $timeoutSeconds  How long to wait for the reply; `null` keeps the proxy's default.
     */
    public function __construct(
        public readonly string $method,
        public readonly string $url,
        public readonly array $headers,
        public readonly ?string $body,
        public readonly ?array $parts = null,
        public readonly ?UploadedFile $binary = null,
        public readonly array $credentialHeaders = [],
        public readonly ?int $timeoutSeconds = null,
    ) {}

    public static function fromArray(array $data): static
    {
        $parts = isset($data['parts'])
            ? array_values(array_map(fn (array $part) => [
                'name' => $part['name'],
                'value' => $part['value'] ?? null,
                'file' => $part['file'] ?? null,
            ], $data['parts']))
            : null;

        return new self(
            method: $data['method'],
            url: $data['url'],
            headers: $data['headers'] ?? [],
            body: $data['body'] ?? null,
            parts: $parts,
            binary: $data['binary'] ?? null,
            credentialHeaders: array_values(array_filter($data['credential_headers'] ?? [], is_string(...))),
            // A multipart send carries it as text.
            timeoutSeconds: isset($data['timeout_seconds']) ? (int) $data['timeout_seconds'] : null,
        );
    }

    public function toArray(): array
    {
        return [
            'method' => $this->method,
            'url' => $this->url,
            'headers' => $this->headers,
            'body' => $this->body,
            'timeout_seconds' => $this->timeoutSeconds,
        ];
    }

    public static function rules(): array
    {
        return [
            'method' => ['required', 'string', 'in:GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS'],
            'url' => ['required', 'string', 'url:http,https'],
            'headers' => ['array'],
            'credential_headers' => ['nullable', 'array'],
            'credential_headers.*' => ['nullable', 'string'],
            'timeout_seconds' => ['nullable', 'integer', 'min:1', 'max:'.EndpointDTO::MAX_WAIT_SECONDS],
            'body' => ['nullable', 'string', 'prohibits:parts,binary'],
            'binary' => ['nullable', 'file', 'max:'.self::MAX_FILE_KB, 'prohibits:parts'],
            'parts' => ['nullable', 'array', 'max:'.self::MAX_PARTS],
            'parts.*.name' => ['required', 'string', 'max:255'],
            'parts.*.value' => ['nullable', 'string'],
            'parts.*.file' => ['nullable', 'file', 'max:'.self::MAX_FILE_KB],
        ];
    }
}
