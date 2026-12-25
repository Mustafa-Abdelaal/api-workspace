<?php

namespace App\Services\SourceSync;

/** Everything an OpenAPI document asks of a project, built without touching the database. */
final class ImportPlan
{
    /** The `key` column's length. */
    private const MAX_VARIABLE_LENGTH = 255;

    public function __construct(
        /** @var list<PlannedEndpoint> in document order, duplicate keys dropped */
        public readonly array $endpoints,
        /** @var list<PlannedResource> components reachable from a 2xx response */
        public readonly array $resources,
        /** An absolute `servers[0].url`, with server variables written as `{{name}}`. */
        public readonly ?string $baseUrl,
        /** @var array<string, string> server variable name => default */
        public readonly array $serverVariables,
        /** @var array<string, list<string>> endpoint key => folder path before collapse */
        public readonly array $folderSources = [],
    ) {}

    /**
     * Every `{{name}}` in the plan (ADR 032): in the base URL and every endpoint's path, query-param
     * values and body, whether or not this import writes them, plus every server variable. Each maps to its server
     * variable's default, or null. `baseUrl` is reserved for the Base URL, so it is left out.
     *
     * @return array<string, ?string>
     */
    public function variables(): array
    {
        $texts = [$this->baseUrl ?? ''];
        foreach ($this->endpoints as $endpoint) {
            $texts[] = $endpoint->path;
            $texts[] = $endpoint->body ?? '';
            foreach ($endpoint->queryParams as $param) {
                $texts[] = $param['value'];
            }
        }

        // Names referenced outside a generated request-body sample: path params, query values,
        // the base URL and server variables. A generated `{{name}}` sample is only kept as a
        // variable if the name is also referenced here; otherwise a push would create an empty
        // variable in every environment, shadowing a Global of the same name (ADR 032).
        $intentionalTexts = [$this->baseUrl ?? ''];
        foreach ($this->endpoints as $endpoint) {
            $intentionalTexts[] = $endpoint->path;
            foreach ($endpoint->queryParams as $param) {
                $intentionalTexts[] = $param['value'];
            }
        }
        $intentionalNames = [];
        preg_match_all('/\{\{\s*([^{}\s][^{}\r\n]*?)\s*}}/', implode("\n", $intentionalTexts), $intentionalMatches);
        foreach ($intentionalMatches[1] as $name) {
            $intentionalNames[$name] = true;
        }

        // A request field with no example or default whose sample is exactly `{{name}}` is a
        // generated placeholder, not a real variable reference.
        $generatedSampleNames = [];
        foreach ($this->endpoints as $endpoint) {
            foreach ($endpoint->requestFields as $field) {
                if ($field->example === null && $field->defaultValue === null
                    && is_string($field->sampleValue)
                    && preg_match('/^\{\{\s*([^{}\s][^{}\r\n]*?)\s*\}\}$/', $field->sampleValue, $g)) {
                    $generatedSampleNames[$g[1]] = true;
                }
            }
        }

        $variables = $this->serverVariables;
        preg_match_all('/\{\{\s*([^{}\s][^{}\r\n]*?)\s*}}/', implode("\n", $texts), $matches);
        foreach ($matches[1] as $name) {
            if (isset($generatedSampleNames[$name]) && ! isset($intentionalNames[$name])) {
                continue;
            }
            if (mb_strlen($name) <= self::MAX_VARIABLE_LENGTH) {
                $variables[$name] ??= null;
            }
        }
        unset($variables['baseUrl']);

        return $variables;
    }

    /**
     * The plan as a push source stores it (ADR 031 §2): per endpoint key its contract parts, its
     * `source_hash` and a comparison hash over only what the Contract view compares; per Resource key
     * (inline responses included) its fields and their hash. Name, auth and body are left out.
     *
     * @return array{endpoints: array<string, array<string, mixed>>, resources: array<string, array{hash: string, fields: list<array<string, mixed>>}>}
     */
    public function contract(): array
    {
        $resources = [];
        foreach ([...$this->resources, ...array_filter(array_map(fn (PlannedEndpoint $endpoint) => $endpoint->inlineResponse, $this->endpoints))] as $resource) {
            $fields = array_map(self::field(...), $resource->fields);
            $resources[$resource->sourceKey] = ['hash' => hash('sha256', (string) json_encode($fields)), 'fields' => $fields];
        }

        $endpoints = [];
        foreach ($this->endpoints as $endpoint) {
            $resourceKey = $endpoint->inlineResponse->sourceKey ?? $endpoint->responseResourceKey;
            $stored = [
                'method' => $endpoint->method,
                'path' => $endpoint->path,
                'path_params' => $endpoint->pathParamKeys,
                'query_params' => array_map(fn (array $param) => ['key' => $param['key'], 'required' => $param['enabled']], $endpoint->queryParams),
                'request_fields' => array_map(self::field(...), $endpoint->requestFields),
                'response' => [
                    'resource' => $resourceKey,
                    'shape' => $endpoint->responseShape,
                    'wrapped' => $endpoint->responseWrapped,
                    'fields' => array_map(self::field(...), $endpoint->responseFields),
                ],
            ];
            $endpoints[$endpoint->key] = [
                'hash' => $endpoint->hash,
                'compare_hash' => self::compareHash($stored, $resourceKey === null ? [] : ($resources[$resourceKey]['fields'] ?? [])),
                'folder' => $this->folderSources[$endpoint->key] ?? [],
                ...$stored,
            ];
        }

        return ['endpoints' => $endpoints, 'resources' => $resources];
    }

    /** @return array<string, mixed> */
    private static function field(PlannedField $field): array
    {
        return [
            'name' => $field->name,
            'type' => $field->type,
            'required' => $field->required,
            'nullable' => $field->nullable,
            'default_value' => $field->defaultValue,
            'example' => $field->example,
            'enum_values' => $field->enumValues,
            'enum_labels' => $field->enumLabels,
            'sample_value' => $field->sampleValue,
            'resource' => $field->resourceKey,
            'description' => $field->description,
            // Only when there are any, so a Resource without them keeps the hash earlier pushes stored.
            ...($field->alternatives === null ? [] : ['alternatives' => $field->alternatives]),
        ];
    }

    /**
     * Exactly the facts the Contract view compares across environments (ADR 031 §2, §7): query-param
     * keys and `required`; request, extra response and response-Resource fields by name, type,
     * required and nullable; the response shape, under-`data` flag and Resource key. Descriptions,
     * examples and nested Resources are left out, so a "differs" badge always has a visible cause.
     *
     * @param  array<string, mixed>  $stored
     * @param  list<array<string, mixed>>  $resourceFields
     */
    private static function compareHash(array $stored, array $resourceFields): string
    {
        $facts = function (array $fields): array {
            $rows = array_map(fn (array $field) => [$field['name'], $field['type'], $field['required'], $field['nullable']], $fields);
            sort($rows);

            return $rows;
        };
        $query = array_map(fn (array $param) => [$param['key'], $param['required']], $stored['query_params']);
        sort($query);

        return hash('sha256', (string) json_encode([
            'query' => $query,
            'request' => $facts($stored['request_fields']),
            'response' => [$stored['response']['resource'], $stored['response']['shape'], $stored['response']['wrapped'], $facts($stored['response']['fields'])],
            'resource' => $facts($resourceFields),
        ]));
    }
}
