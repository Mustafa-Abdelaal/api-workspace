<?php

namespace App\Services\SourceSync;

/**
 * Collapses folder paths by keeping only prefixes that appear in at least two input paths
 * (or that are listed as always kept).
 * Each output path is the longest prefix of the corresponding input path whose count is >= 2,
 * or an empty array if no such prefix exists.
 */
final class FolderCollapse
{
    /**
     * @param  list<list<string>>  $paths
     * @param  list<list<string>>  $kept  paths kept whatever their count
     * @return list<list<string>>
     */
    public static function paths(array $paths, array $kept = []): array
    {
        $always = [];
        foreach ($kept as $path) {
            $always[implode("\0", $path)] = true;
        }

        // Count how many input paths pass through each prefix (including the full path)
        // Key is implode("\0", prefix) for array keys
        $counts = [];
        foreach ($paths as $path) {
            for ($len = 1; $len <= count($path); $len++) {
                $prefix = array_slice($path, 0, $len);
                $key = implode("\0", $prefix);
                $counts[$key] = ($counts[$key] ?? 0) + 1;
            }
        }

        // For each input path, find the longest prefix with count >= 2
        $result = [];
        foreach ($paths as $path) {
            $longest = [];
            for ($len = 1; $len <= count($path); $len++) {
                $prefix = array_slice($path, 0, $len);
                $key = implode("\0", $prefix);
                if (($counts[$key] ?? 0) >= 2 || isset($always[$key])) {
                    $longest = $prefix;
                }
            }
            $result[] = $longest;
        }

        return $result;
    }
}
