<?php

namespace App\DataTransferObjects;

/** The import body shared by the push and the file import (ADR 027 §5, ADR 028 §1). `environment`
 *  isn't carried: Phase 1 only accepts `null` (ADR 027 §1). */
final class OpenApiImportDTO extends BaseDTO
{
    public function __construct(
        public readonly bool $dryRun = false,
        public readonly ?array $source = null,
        public readonly array $spec = [],
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            dryRun: (bool) ($data['dry_run'] ?? false),
            source: $data['source'] ?? null,
            spec: $data['spec'] ?? [],
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'dry_run' => $this->dryRun,
            'source' => $this->source,
            'spec' => $this->spec,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        $object = function (string $attribute, mixed $value, \Closure $fail): void {
            if (is_array($value) && $value !== [] && array_is_list($value)) {
                $fail("The {$attribute} field must be an object.");
            }
        };

        // One rule on `spec` rather than `spec.openapi`/`spec.paths` rules: nested rules would make
        // validated() keep only the nested keys they name and drop `components` and `servers`.
        $document = function (string $attribute, mixed $spec, \Closure $fail): void {
            if (! is_array($spec)) {
                return;
            }
            $paths = $spec['paths'] ?? null;
            $marker = $spec['x-postboy'] ?? null;
            if (! is_string($spec['openapi'] ?? null) || ! str_starts_with($spec['openapi'], '3.')) {
                $fail('The spec must be an OpenAPI 3.x document.');
            } elseif (! is_array($paths) || ($paths !== [] && array_is_list($paths))) {
                $fail('The spec must have a paths object.');
            } elseif ($marker !== null && (! is_array($marker) || ($marker['schema_version'] ?? 1) !== 1)) {
                $fail('Unsupported x-postboy.schema_version; only 1 is supported.');
            }
        };

        return [
            'dry_run' => ['sometimes', 'boolean'],
            'environment' => ['nullable', 'prohibited'],
            'source' => ['sometimes', 'nullable', 'array', $object],
            'source.*' => ['nullable', 'string', 'max:1000'],
            'spec' => ['required', 'array', $object, $document],
        ];
    }
}
