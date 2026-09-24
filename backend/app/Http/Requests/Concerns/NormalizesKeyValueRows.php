<?php

namespace App\Http\Requests\Concerns;

trait NormalizesKeyValueRows
{
    /**
     * Coerces a null `key`/`value` on each `headers`/`query_params` row to '' before
     * validation runs. Laravel's global `ConvertEmptyStringsToNull` middleware already
     * turns a client-sent '' into null ahead of this point, making a genuinely
     * malformed null row indistinguishable from an ordinary freshly-added, not-yet-
     * filled-in row — so rejecting null outright also rejects that everyday state.
     * Normalizing instead of rejecting fixes the actual problem (a null value reaching
     * the frontend's `interpolate()` and crashing it, see RequestPanel.tsx) without
     * touching what a legitimate save is allowed to look like.
     */
    protected function normalizeKeyValueRows(): void
    {
        foreach (['headers', 'query_params'] as $field) {
            $rows = $this->input($field);
            if (! is_array($rows)) {
                continue;
            }

            $this->merge([
                $field => array_map(
                    fn (mixed $row): mixed => is_array($row)
                        ? [...$row, 'key' => $row['key'] ?? '', 'value' => $row['value'] ?? '']
                        : $row,
                    $rows,
                ),
            ]);
        }

        // `path_params` is a flat `{name: value}` map rather than rows — same null-to-''
        // coercion, for the same ConvertEmptyStringsToNull reason.
        $pathParams = $this->input('path_params');
        if (is_array($pathParams)) {
            $this->merge([
                'path_params' => array_map(fn (mixed $value): mixed => $value ?? '', $pathParams),
            ]);
        }
    }
}
