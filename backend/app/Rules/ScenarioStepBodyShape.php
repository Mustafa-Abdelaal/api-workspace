<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\DataAwareRule;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * The shape of a Workflow step's `body` for its `body_mode` (UX-workflow-file-upload). The server never holds a
 * file, so a File part and a Binary body carry a file name only: no bytes, no path, no content.
 *
 * - `multipart`: a list of parts `{key, type: text|file, value (text) | file_name (file), enabled}`.
 * - `binary`: exactly `{file_name}`, a string.
 * - `form`, `raw`, none: any JSON body, as before.
 */
class ScenarioStepBodyShape implements DataAwareRule, ValidationRule
{
    /** The longest file name kept, as a file system allows. */
    private const MAX_FILE_NAME = 255;

    /** @var array<string, mixed> */
    private array $data = [];

    /** @param  array<string, mixed>  $data */
    public function setData(array $data): static
    {
        $this->data = $data;

        return $this;
    }

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        // `steps.3.body` → the sibling `steps.3.body_mode`.
        $mode = data_get($this->data, substr($attribute, 0, -strlen('body')).'body_mode');

        if ($value === null) {
            return;
        }

        match ($mode) {
            'multipart' => $this->validateMultipart($value, $fail),
            'binary' => $this->validateBinary($value, $fail),
            default => null,
        };
    }

    private function validateMultipart(mixed $value, Closure $fail): void
    {
        if (! is_array($value) || ! array_is_list($value)) {
            $fail('A Form-data body must be a list of parts.');

            return;
        }

        foreach ($value as $part) {
            if (! is_array($part)) {
                $fail('Each Form-data part must be an object.');

                return;
            }

            if (array_diff(array_keys($part), ['key', 'type', 'value', 'file_name', 'enabled']) !== []) {
                $fail('A Form-data part holds only a key, type, value or file name, and enabled.');

                return;
            }

            if (! is_string($part['key'] ?? null) || trim($part['key']) === '') {
                $fail('Each Form-data part needs a key.');

                return;
            }

            if (array_key_exists('enabled', $part) && ! is_bool($part['enabled'])) {
                $fail('A Form-data part\'s enabled must be true or false.');

                return;
            }

            $type = $part['type'] ?? null;
            if ($type === 'text') {
                if (array_key_exists('file_name', $part) || (array_key_exists('value', $part) && $part['value'] !== null && ! is_string($part['value']))) {
                    // `null` is an empty value: the request pipeline turns `''` into `null` before this rule runs.
                    $fail('A text part holds a string value and no file name.');

                    return;
                }
            } elseif ($type === 'file') {
                if (array_key_exists('value', $part)) {
                    $fail('A file part keeps its file name only, never the file.');

                    return;
                }
                if (! $this->isFileName($part['file_name'] ?? '')) {
                    $fail('A file part\'s file name must be text of at most '.self::MAX_FILE_NAME.' characters.');

                    return;
                }
            } else {
                $fail('A Form-data part\'s type must be text or file.');

                return;
            }
        }
    }

    private function validateBinary(mixed $value, Closure $fail): void
    {
        // `{}` arrives as `[]`: a Binary body with no file chosen yet.
        if (! is_array($value) || array_is_list($value) && $value !== []) {
            $fail('A Binary body must be an object with a file name.');

            return;
        }

        if (array_diff(array_keys($value), ['file_name']) !== []) {
            $fail('A Binary body keeps its file name only, never the file.');

            return;
        }

        if (array_key_exists('file_name', $value) && ! $this->isFileName($value['file_name'])) {
            $fail('A Binary body\'s file name must be text of at most '.self::MAX_FILE_NAME.' characters.');
        }
    }

    /** `null` is a File row with no file chosen yet: the request pipeline turns the empty name `''` into `null`. */
    private function isFileName(mixed $name): bool
    {
        return $name === null || is_string($name) && strlen($name) <= self::MAX_FILE_NAME;
    }
}
