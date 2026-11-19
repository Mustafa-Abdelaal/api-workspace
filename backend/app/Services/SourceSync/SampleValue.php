<?php

namespace App\Services\SourceSync;

use App\Enums\FieldType;

/**
 * A plausible sample for a field the OpenAPI document gives no `example` or `default` for
 * (UX-sync-sample-values, ADR 038 §4), so a synced endpoint is usable at its first send instead of
 * opening on `""` and `0`. It reads the schema's `format`, then the field's name, then its
 * constraints (`minimum`/`maximum`, `minLength`/`maxLength`), and is a pure function of those: the
 * same document always yields the same sample, so a repeated push rewrites nothing.
 *
 * Returns null for a type with no scalar sample (an enum, an array, an object, a file): the caller
 * keeps its type placeholder.
 *
 * With `$request = true` a request body field whose slug ends in `_id` (a bare `id` excepted)
 * opens on `{{slug}}` instead of `1`, so a first send can't land on someone else's record;
 * responses and everything else keep their samples.
 */
final class SampleValue
{
    private const BY_FORMAT = [
        'email' => 'user@example.com',
        'idn-email' => 'user@example.com',
        'date' => '2026-01-15',
        'date-time' => '2026-01-15T09:30:00Z',
        'time' => '09:30:00',
        'uuid' => '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
        'uri' => 'https://example.com',
        'url' => 'https://example.com',
        'hostname' => 'example.com',
        'ipv4' => '192.0.2.1',
        'ipv6' => '2001:db8::1',
        'password' => 'Passw0rd!',
    ];

    /**
     * @param  array<string, mixed>  $facts  the field's schema keywords
     */
    public static function for(string $name, string $type, array $facts, bool $request = false): string|int|float|bool|null
    {
        return match ($type) {
            FieldType::String->value => self::text($name, $facts, $request),
            FieldType::Integer->value => self::number($name, $facts, false, $request),
            FieldType::Number->value => self::number($name, $facts, true, $request),
            FieldType::Boolean->value => preg_match('/(^|_)(active|enabled|visible|published|status)$/', self::slug($name)) === 1,
            default => null,
        };
    }

    /** @param array<string, mixed> $facts */
    private static function text(string $name, array $facts, bool $request): ?string
    {
        $format = is_string($facts['format'] ?? null) ? strtolower($facts['format']) : '';
        $slug = self::slug($name);
        $value = self::BY_FORMAT[$format] ?? match (true) {
            str_contains($slug, 'email') => 'user@example.com',
            (bool) preg_match('/(^|_)(phone|mobile|tel|telephone|msisdn)(_|$)/', $slug) => '+15551234567',
            $slug === 'id' || str_ends_with($slug, '_id') => '1',
            (bool) preg_match('/(^|_)(url|uri|link|website|homepage)$/', $slug) => 'https://example.com',
            str_contains($slug, 'password') => 'Passw0rd!',
            $slug === 'first_name' => 'John',
            $slug === 'last_name' || $slug === 'surname' => 'Doe',
            $slug === 'username' || $slug === 'user_name' => 'john_doe',
            (bool) preg_match('/(^|_)(full_name|customer_name|user_name|contact_name)$/', $slug) => 'John Doe',
            (bool) preg_match('/(^|_)name$/', $slug) => 'Sample name',
            (bool) preg_match('/(^|_)(note|notes|comment|comments|remark|remarks|reason|message|memo)$/', $slug) => 'Sample note',
            (bool) preg_match('/(^|_)(description|summary|details|body|text)$/', $slug) => 'Sample description',
            (bool) preg_match('/(^|_)title$/', $slug) => 'Sample title',
            (bool) preg_match('/(^|_)(address|street)$/', $slug) => '12 Main Street',
            $slug === 'city' => 'London',
            (bool) preg_match('/(^|_)country(_code)?$/', $slug) => 'US',
            (bool) preg_match('/(^|_)currency(_code)?$/', $slug) => 'USD',
            (bool) preg_match('/(^|_)(locale|language|lang)$/', $slug) => 'en',
            (bool) preg_match('/(^|_)(timezone|time_zone)$/', $slug) => 'UTC',
            (bool) preg_match('/(^|_)(zip|zipcode|postal_code|postcode)$/', $slug) => '12345',
            (bool) preg_match('/(^|_)(code|sku|barcode|reference|ref|number|no)$/', $slug) => 'ABC123',
            (bool) preg_match('/(^|_)(at|datetime|timestamp)$/', $slug) => '2026-01-15T09:30:00Z',
            (bool) preg_match('/(^|_)(date|day)$/', $slug) => '2026-01-15',
            $slug === 'time' || str_ends_with($slug, '_time') => '09:30:00',
            default => 'Sample text',
        };

        // A request body `*_id` field opens on `{{slug}}` instead of `1`. idVariable already ruled
        // out a pattern the value would break and a maxLength it wouldn't fit, so return it as-is:
        // fitLength and the pattern check below must not cut or reject it.
        if ($request && $value === '1' && ($variable = self::idVariable($name, $facts)) !== null) {
            return $variable;
        }

        $value = self::fitLength($value, $facts);

        // A `pattern` is not generated from; a value that misses it would only look wrong, so a field
        // whose pattern the sample doesn't satisfy keeps its placeholder.
        $pattern = $facts['pattern'] ?? null;
        if (is_string($pattern) && ! self::matches($pattern, $value)) {
            return null;
        }

        return $value;
    }

    /** Whether `$value` matches the schema's regular expression; one PHP can't compile counts as no match. */
    private static function matches(string $pattern, string $value): bool
    {
        set_error_handler(static fn (): bool => true);
        try {
            return preg_match('~'.str_replace('~', '\\~', $pattern).'~u', $value) === 1;
        } finally {
            restore_error_handler();
        }
    }

    /** `{{slug}}` for a request body `*_id` field the constraints allow, else null: a slug that
     *  doesn't end in `_id`, a `pattern`, or a `minLength`/`maxLength` the variable can't meet. */
    private static function idVariable(string $name, array $facts): ?string
    {
        $slug = self::slug($name);
        if (! str_ends_with($slug, '_id')) {
            return null;
        }
        if (is_string($facts['pattern'] ?? null)) {
            return null;
        }
        $variable = '{{'.$slug.'}}';
        $max = is_int($facts['maxLength'] ?? null) ? $facts['maxLength'] : null;
        if ($max !== null && mb_strlen($variable) > $max) {
            return null;
        }
        $min = is_int($facts['minLength'] ?? null) ? $facts['minLength'] : null;
        if ($min !== null && mb_strlen($variable) < $min) {
            return null;
        }

        return $variable;
    }

    /** @param array<string, mixed> $facts */
    private static function number(string $name, array $facts, bool $fraction, bool $request = false): int|float|string
    {
        $slug = self::slug($name);
        if ($request && ($variable = self::idVariable($name, $facts)) !== null) {
            return $variable;
        }
        $value = match (true) {
            $slug === 'id' || str_ends_with($slug, '_id') => 1,
            (bool) preg_match('/(^|_)(per_page|page_size|limit|size)$/', $slug) => 15,
            (bool) preg_match('/(^|_)(offset|skip)$/', $slug) => 0,
            (bool) preg_match('/(^|_)page$/', $slug) => 1,
            (bool) preg_match('/(^|_)(amount|price|total|cost|balance|subtotal|tax|fee|discount|rate|salary|value)$/', $slug) => $fraction ? 10.5 : 10,
            (bool) preg_match('/(^|_)(quantity|qty|count|number)$/', $slug) => 1,
            $slug === 'age' => 30,
            $slug === 'year' => 2026,
            (bool) preg_match('/(^|_)(latitude|lat)$/', $slug) => $fraction ? 51.5074 : 51,
            (bool) preg_match('/(^|_)(longitude|lng|lon)$/', $slug) => $fraction ? -0.1278 : 0,
            default => 1,
        };

        return self::within($value, $facts, $fraction);
    }

    /**
     * The value moved inside `minimum`/`maximum` (exclusive bounds included) and onto a multiple of
     * `multipleOf` when the document sets them. A document whose minimum is above its maximum has
     * no valid value; the minimum wins. Decimals are rounded so float noise (`3.3 + 0.01`) never
     * reaches the body.
     *
     * @param  array<string, mixed>  $facts
     */
    private static function within(int|float $value, array $facts, bool $fraction): int|float
    {
        $step = $fraction ? 0.01 : 1;
        $min = self::bound($facts['minimum'] ?? null);
        $max = self::bound($facts['maximum'] ?? null);
        // OpenAPI 3.0 flags an exclusive bound with a boolean, 3.1 gives the number itself.
        $exclusiveMin = ($facts['exclusiveMinimum'] ?? null) === true ? $min : self::bound($facts['exclusiveMinimum'] ?? null);
        $exclusiveMax = ($facts['exclusiveMaximum'] ?? null) === true ? $max : self::bound($facts['exclusiveMaximum'] ?? null);

        $lower = $exclusiveMin !== null ? $exclusiveMin + $step : $min;
        $upper = $exclusiveMax !== null ? $exclusiveMax - $step : $max;
        if ($lower !== null && $value < $lower) {
            $value = $lower;
        }
        if ($upper !== null && $upper >= ($lower ?? $upper) && $value > $upper) {
            $value = $upper;
        }

        $multiple = self::bound($facts['multipleOf'] ?? null);
        if ($multiple !== null && $multiple > 0) {
            $onto = ceil($value / $multiple - 1e-9) * $multiple;
            if ($upper !== null && $onto > $upper && $upper >= ($lower ?? $upper)) {
                $onto = floor($upper / $multiple + 1e-9) * $multiple;
            }
            $value = round($onto, 6);
        }

        return $fraction ? round($value, $multiple !== null ? 6 : 2) : (int) round($value);
    }

    private static function bound(mixed $bound): int|float|null
    {
        return is_int($bound) || is_float($bound) ? $bound : null;
    }

    /** @param array<string, mixed> $facts */
    private static function fitLength(string $value, array $facts): string
    {
        $min = is_int($facts['minLength'] ?? null) ? $facts['minLength'] : 0;
        $max = is_int($facts['maxLength'] ?? null) ? $facts['maxLength'] : null;
        if ($max !== null && mb_strlen($value) > $max) {
            $value = mb_substr($value, 0, max($max, 0));
        }
        if (mb_strlen($value) < $min) {
            $value .= str_repeat('a', min($min, 1000) - mb_strlen($value));
        }

        return $value;
    }

    /** `userEmail`, `User-Email` and `user_email` read alike. */
    private static function slug(string $name): string
    {
        $snake = preg_replace('/([a-z0-9])([A-Z])/', '$1_$2', $name) ?? $name;

        return trim((string) preg_replace('/[^a-z0-9]+/', '_', strtolower($snake)), '_');
    }
}
