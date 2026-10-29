<?php

namespace App\Services\SourceSync;

/** One Resource or request DTO field as the OpenAPI document describes it (ADR 028 §4). */
final class PlannedField
{
    public function __construct(
        public readonly string $name,
        public readonly string $type,
        public readonly bool $required,
        public readonly bool $nullable,
        public readonly ?string $defaultValue,
        public readonly ?string $example,
        /** @var list<string>|null */
        public readonly ?array $enumValues,
        /** The `schema:<Component>` key of the Resource this field links to. */
        public readonly ?string $resourceKey,
        public readonly ?string $description,
        /** The value a generated JSON body uses for this field (example → default → generated sample → type placeholder). */
        public readonly mixed $sample,
        /** @var list<string|null>|null One label per `enumValues` entry; null when the document labels none. */
        public readonly ?array $enumLabels = null,
        /** The generated sample (SampleValue) as text, stored on the field; null when the document gives an example or default, or the type has none. */
        public readonly ?string $sampleValue = null,
    ) {}
}
