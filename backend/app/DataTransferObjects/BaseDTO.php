<?php

namespace App\DataTransferObjects;

use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

abstract class BaseDTO
{
    /**
     * Validate the DTO against its own rules.
     * Throws a ValidationException on failure.
     * Use this when the DTO is constructed outside of an HTTP context (e.g. console commands, jobs).
     *
     * @throws ValidationException
     */
    public function validate(): void
    {
        Validator::validate($this->toArray(), static::rules());
    }

    public function toArrayExcept(array $except = []): array
    {
        return Arr::except($this->toArray(), $except);
    }

    /**
     * Returns only the provided keys with non-null values.
     * Useful for partial updates where you want to skip null-valued fields.
     */
    public function toFilteredArray(?callable $callback = null): array
    {
        return array_filter($this->toArray(), $callback ?? fn ($v) => ! is_null($v));
    }

    public function toFilteredArrayExcept(array $except = []): array
    {
        return Arr::except($this->toFilteredArray(), $except);
    }

    /**
     * Construct the DTO from a validated data array.
     * Only keys present in $data will be included in toArray() output.
     */
    abstract public static function fromArray(array $data): static;

    /**
     * Returns only the keys that were explicitly provided in the input.
     * Null values for provided keys are preserved (to support field clearing on updates).
     */
    abstract public function toArray(): array;

    abstract public static function rules(): array;
}
