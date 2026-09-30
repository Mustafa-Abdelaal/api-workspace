<?php

namespace App\Services\SourceSync;

/** A Resource the import finds or creates by `sourceKey` and whose fields it rewrites. */
final class PlannedResource
{
    public function __construct(
        public readonly string $sourceKey,
        /** The name on create; `fallbackName` is used when another Resource in the project has it. */
        public readonly string $name,
        public readonly string $fallbackName,
        /** @var list<PlannedField> */
        public readonly array $fields,
    ) {}
}
