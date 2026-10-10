<?php

namespace App\Http\Requests\Concerns;

use stdClass;

/**
 * Laravel decodes a JSON request body into PHP arrays, so `{}` and `[]` both arrive as `[]`.
 * For the fields named by `jsonObjectFields()`, `validated()` restores the object shape from
 * the raw request body: every JSON object (nested ones too) becomes stdClass, lists stay
 * arrays. Only the shape changes — keys and values are still the validated ones.
 */
trait PreservesJsonObjects
{
    /**
     * Dot paths of the validated fields whose JSON objects must stay objects; `*` matches
     * every item of a list (e.g. `steps.*.body`).
     *
     * @return list<string>
     */
    abstract protected function jsonObjectFields(): array;

    /**
     * @param  array-key|null  $key
     * @param  mixed  $default
     * @return mixed
     */
    public function validated($key = null, $default = null)
    {
        $data = $this->validator->validated();
        $raw = $this->isJson() ? json_decode($this->getContent()) : null;

        if ($raw instanceof stdClass) {
            foreach ($this->jsonObjectFields() as $path) {
                $data = self::restoreObjectsAt($data, $raw, explode('.', $path));
            }
        }

        return data_get($data, $key, $default);
    }

    /**
     * @param  array<array-key, mixed>  $data
     * @param  list<string>  $segments
     * @return array<array-key, mixed>
     */
    private static function restoreObjectsAt(array $data, mixed $raw, array $segments): array
    {
        $segment = array_shift($segments);
        $keys = $segment === '*' ? array_keys($data) : [$segment];

        foreach ($keys as $key) {
            if (! array_key_exists($key, $data)) {
                continue;
            }

            $rawChild = self::rawChild($raw, $key);
            $data[$key] = $segments === []
                ? self::matchShape($data[$key], $rawChild)
                : (is_array($data[$key]) ? self::restoreObjectsAt($data[$key], $rawChild, $segments) : $data[$key]);
        }

        return $data;
    }

    /** Rebuild a validated value with the object/list shape of its raw counterpart. */
    private static function matchShape(mixed $value, mixed $raw): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        $shaped = [];
        foreach ($value as $key => $item) {
            $shaped[$key] = self::matchShape($item, self::rawChild($raw, $key));
        }

        return $raw instanceof stdClass ? (object) $shaped : $shaped;
    }

    private static function rawChild(mixed $raw, int|string $key): mixed
    {
        if ($raw instanceof stdClass) {
            return $raw->{$key} ?? null;
        }

        return is_array($raw) ? ($raw[$key] ?? null) : null;
    }
}
