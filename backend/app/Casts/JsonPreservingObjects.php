<?php

namespace App\Casts;

use Illuminate\Contracts\Database\Eloquent\CastsAttributes;
use Illuminate\Contracts\Database\Eloquent\ComparesCastableAttributes;
use Illuminate\Database\Eloquent\Model;

/**
 * A JSON column whose objects stay objects: `{}` and `{"a":{}}` decode to stdClass, lists stay
 * arrays. Laravel's `array` cast turns `{}` into `[]`, and its `object` cast's dirty check
 * decodes to arrays, so a change between `{}` and `[]` would never be written.
 *
 * @implements CastsAttributes<mixed, mixed>
 */
class JsonPreservingObjects implements CastsAttributes, ComparesCastableAttributes
{
    public function get(Model $model, string $key, mixed $value, array $attributes): mixed
    {
        return $value === null ? null : json_decode((string) $value);
    }

    public function set(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        return $value === null ? null : (string) json_encode($value, JSON_THROW_ON_ERROR);
    }

    public function compare(Model $model, string $key, mixed $firstValue, mixed $secondValue): bool
    {
        return self::canonical($firstValue) === self::canonical($secondValue);
    }

    private static function canonical(mixed $value): ?string
    {
        return $value === null ? null : (string) json_encode(json_decode((string) $value));
    }
}
