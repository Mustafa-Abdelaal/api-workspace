<?php

namespace App\Services\SourceSync;

/** Local `$ref` resolution and the contract hash over one OpenAPI document (ADR 028 §2). One
 *  instance per document: component canonical forms are cached. */
final class SpecResolver
{
    private const SCHEMA_PREFIX = '#/components/schemas/';

    /** The `x-*` keys the mapper reads (enum value labels, in the order it prefers them), so the only
     *  ones a hash keeps: a label change is a contract change. Every other `x-*` key is stripped. */
    public const ENUM_LABEL_KEYS = ['x-enum-descriptions', 'x-enum-varnames', 'x-enumNames'];

    /** @var array<string, array{0: mixed, 1: list<string>}> canonical form and direct `$ref`s, per `$ref` */
    private array $components = [];

    public function __construct(private readonly array $spec) {}

    /** The object a local `#/…` JSON pointer names, or null when it doesn't resolve. */
    public function target(string $ref): ?array
    {
        if (! str_starts_with($ref, '#/')) {
            return null;
        }

        $node = $this->spec;
        foreach (explode('/', substr($ref, 2)) as $segment) {
            $segment = str_replace(['~1', '~0'], ['/', '~'], $segment);
            if (! is_array($node) || ! array_key_exists($segment, $node)) {
                return null;
            }
            $node = $node[$segment];
        }

        return is_array($node) ? $node : null;
    }

    /** Follows a chain of `$ref`s (a parameter, request body or response reference) to the object. */
    public function deref(mixed $node): ?array
    {
        $seen = [];
        while (is_array($node) && is_string($node['$ref'] ?? null)) {
            if (isset($seen[$node['$ref']])) {
                return null;
            }
            $seen[$node['$ref']] = true;
            $node = $this->target($node['$ref']);
        }

        return is_array($node) ? $node : null;
    }

    /** `#/components/schemas/Foo` → `Foo`; null for any other pointer. */
    public static function componentName(string $ref): ?string
    {
        if (! str_starts_with($ref, self::SCHEMA_PREFIX)) {
            return null;
        }

        return str_replace(['~1', '~0'], ['/', '~'], substr($ref, strlen(self::SCHEMA_PREFIX)));
    }

    /**
     * SHA-256 of the contract plus every component it reaches, each in canonical form (`x-*` keys
     * stripped, objects key-sorted) with its `$ref`s left as strings. Inlining the references
     * instead would copy a shared component once per path to it, which is exponential for schemas
     * that reference each other; this way a changed component still changes the hash of every
     * contract that reaches it, and a recursive one needs no special case.
     */
    public function hash(array $contract): string
    {
        $referenced = [];
        $pending = $this->refsIn($contract);
        while ($pending !== []) {
            $ref = array_pop($pending);
            if (array_key_exists($ref, $referenced)) {
                continue;
            }
            [$referenced[$ref], $refs] = $this->component($ref);
            array_push($pending, ...$refs);
        }
        ksort($referenced, SORT_STRING);

        return hash('sha256', json_encode(
            ['contract' => $this->canonical($contract), 'refs' => $referenced],
            JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR,
        ));
    }

    /** @return array{0: mixed, 1: list<string>} */
    private function component(string $ref): array
    {
        if (! isset($this->components[$ref])) {
            $target = $this->target($ref);
            $this->components[$ref] = $target === null ? [null, []] : [$this->canonical($target), $this->refsIn($target)];
        }

        return $this->components[$ref];
    }

    /** @return list<string> */
    private function refsIn(mixed $node): array
    {
        if (! is_array($node)) {
            return [];
        }
        $refs = is_string($node['$ref'] ?? null) ? [$node['$ref']] : [];
        foreach ($node as $key => $value) {
            if (is_array($value) && ! (is_string($key) && str_starts_with($key, 'x-'))) {
                array_push($refs, ...$this->refsIn($value));
            }
        }

        return $refs;
    }

    private function canonical(mixed $node): mixed
    {
        if (! is_array($node)) {
            return $node;
        }
        if (array_is_list($node)) {
            return array_map(fn (mixed $item) => $this->canonical($item), $node);
        }

        $canonical = [];
        foreach ($node as $key => $value) {
            if (is_string($key) && str_starts_with($key, 'x-') && ! in_array($key, self::ENUM_LABEL_KEYS, true)) {
                continue;
            }
            $canonical[$key] = $this->canonical($value);
        }
        ksort($canonical, SORT_STRING);

        return $canonical;
    }
}
