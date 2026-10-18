<?php

namespace App\DataTransferObjects;

use Illuminate\Contracts\Validation\ValidationRule;

/** The import body shared by the push and the file import (ADR 027 §5, ADR 028 §1). Only the push
 *  accepts an `environment` (ADR 031 §1), which the file import's rules prohibit, and
 *  `allow_mass_delete` (ADR 037 §5). `override` defaults
 *  to true: every imported endpoint is reset to the document, discarding edits (ADR 033). */
final class OpenApiImportDTO extends BaseDTO
{
    public function __construct(
        public readonly bool $dryRun = false,
        public readonly ?array $source = null,
        public readonly array $spec = [],
        public readonly ?string $environment = null,
        public readonly bool $override = true,
        public readonly bool $allowMassDelete = false,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            dryRun: (bool) ($data['dry_run'] ?? false),
            source: $data['source'] ?? null,
            spec: $data['spec'] ?? [],
            environment: $data['environment'] ?? null,
            override: (bool) ($data['override'] ?? true),
            allowMassDelete: (bool) ($data['allow_mass_delete'] ?? false),
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'dry_run' => $this->dryRun,
            'source' => $this->source,
            'spec' => $this->spec,
            'environment' => $this->environment,
            'override' => $this->override,
            'allow_mass_delete' => $this->allowMassDelete,
        ], array_flip($this->provided));
    }

    /** The push's rules: `environment` names an environment exactly, so surrounding whitespace is
     *  rejected rather than trimmed (the sync route skips TrimStrings). The rule is implicit, so an
     *  empty string is checked too instead of being skipped as "not present". */
    public static function pushRules(): array
    {
        $environmentName = new class implements ValidationRule
        {
            public bool $implicit = true;

            public function validate(string $attribute, mixed $value, \Closure $fail): void
            {
                if ($value !== null && (! is_string($value) || mb_strlen($value) > 255 || preg_match('/\A\S(.*\S)?\z/su', $value) !== 1)) {
                    $fail('The environment must be an environment name of 1–255 characters, with no leading or trailing whitespace.');
                }
            }
        };

        // `allow_mass_delete` confirms a push that deletes more than the safety net allows (ADR 037 §5);
        // only a push deletes, so the file import doesn't take it.
        return [...self::rules(), 'environment' => [$environmentName], 'allow_mass_delete' => ['sometimes', 'boolean']];
    }

    /** The file import's rules; `environment` is the push's alone (ADR 031 §1). */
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
            'override' => ['sometimes', 'boolean'],
            'environment' => ['nullable', 'prohibited'],
            'source' => ['sometimes', 'nullable', 'array', $object],
            'source.*' => ['nullable', 'string', 'max:1000'],
            'spec' => ['required', 'array', $object, $document],
        ];
    }
}
