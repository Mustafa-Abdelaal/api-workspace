<?php

namespace App\DataTransferObjects;

use App\Enums\FieldType;
use Illuminate\Validation\Rule;

final class FieldDTO extends BaseDTO
{
    /** The longest `description` the API accepts; the OpenAPI import cuts longer ones to fit. */
    public const DESCRIPTION_MAX = 10000;

    public function __construct(
        public readonly ?string $name = null,
        public readonly ?string $type = null,
        public readonly ?bool $required = null,
        public readonly ?bool $nullable = null,
        public readonly ?string $defaultValue = null,
        public readonly ?string $example = null,
        public readonly ?array $enumValues = null,
        public readonly ?string $resourceId = null,
        public readonly ?string $description = null,
        /** Import only (one label or null per `enum_values` entry); `rules()` leaves it out, so the API can't set it. */
        public readonly ?array $enumLabels = null,
        /** Import only (the generated sample, as text); `rules()` leaves it out, so the API can't set it. */
        public readonly ?string $sampleValue = null,
        /** Import only (the other shapes the value may have, see PlannedField); `rules()` leaves it out, so the API can't set it. */
        public readonly ?array $alternatives = null,
        private readonly array $provided = [],
    ) {}

    public static function fromArray(array $data): static
    {
        return new self(
            name: $data['name'] ?? null,
            type: $data['type'] ?? null,
            required: $data['required'] ?? null,
            nullable: $data['nullable'] ?? null,
            defaultValue: $data['default_value'] ?? null,
            example: $data['example'] ?? null,
            enumValues: $data['enum_values'] ?? null,
            resourceId: $data['resource_id'] ?? null,
            description: $data['description'] ?? null,
            enumLabels: $data['enum_labels'] ?? null,
            sampleValue: $data['sample_value'] ?? null,
            alternatives: $data['alternatives'] ?? null,
            provided: array_keys($data),
        );
    }

    public function toArray(): array
    {
        return array_intersect_key([
            'name' => $this->name,
            'type' => $this->type,
            'required' => $this->required,
            'nullable' => $this->nullable,
            'default_value' => $this->defaultValue,
            'example' => $this->example,
            'enum_values' => $this->enumValues,
            'resource_id' => $this->resourceId,
            'description' => $this->description,
            'enum_labels' => $this->enumLabels,
            'sample_value' => $this->sampleValue,
            'alternatives' => $this->alternatives,
        ], array_flip($this->provided));
    }

    public static function rules(): array
    {
        return [
            'name' => ['sometimes', 'filled', 'string', 'max:255'],
            'type' => ['sometimes', 'string', Rule::enum(FieldType::class)],
            'required' => ['sometimes', 'boolean'],
            'nullable' => ['sometimes', 'boolean'],
            'default_value' => ['nullable', 'string'],
            'example' => ['nullable', 'string'],
            'enum_values' => ['nullable', 'array'],
            'enum_values.*' => ['string'],
            'resource_id' => ['nullable', 'string', 'exists:resources,id'],
            'description' => ['nullable', 'string', 'max:'.self::DESCRIPTION_MAX],
        ];
    }
}
