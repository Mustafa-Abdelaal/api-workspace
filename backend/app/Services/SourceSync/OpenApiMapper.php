<?php

namespace App\Services\SourceSync;

use App\DataTransferObjects\FieldDTO;
use App\Enums\FieldType;
use App\Enums\HttpMethod;
use Illuminate\Support\Str;
use stdClass;

/**
 * Maps an OpenAPI 3.x document onto Postboy's contract model (ADR 028 §2–§4) without touching the
 * database: endpoint keys and contract hashes, the Resources reachable from 2xx responses, request
 * DTO fields, names from method and path, folders from the path's scope plus `tags[0]`, and server seeding. Only standard OpenAPI is read; `x-postboy`
 * is ignored.
 */
final class OpenApiMapper
{
    /** Longer keys don't fit the `source_key` index (700, with room for `response:`); such operations are skipped. */
    private const MAX_KEY_LENGTH = 680;

    private const MAX_NAME_LENGTH = 255;

    /** `schema:` plus the component name must fit `resources.source_key` (700); longer ones stay unlinked. */
    private const MAX_COMPONENT_LENGTH = 690;

    /** `project_variables.key` is 255 characters; a longer server variable stays a path parameter. */
    private const MAX_VARIABLE_LENGTH = 255;

    private const MAX_RESOLVE_STEPS = 64;

    /** The error responses read as "From contract" examples (ADR 038, 2026-11-25 and 2026-11-26 amendments); every other 4xx/5xx is ignored. */
    private const ERROR_STATUSES = [401, 403, 404, 422];

    /** How deep an error response's schema is followed; deeper values are null, so a cycle stops. */
    private const MAX_SAMPLE_DEPTH = 5;

    /** Levels of fields kept inside a field's alternative shape; deeper objects accept any content. */
    private const MAX_SHAPE_DEPTH = 2;

    /** First words that make a path segment an action ("run-payout-activation") rather than a noun. */
    private const ACTION_VERBS = [
        'activate', 'add', 'apply', 'approve', 'assign', 'attach', 'calculate', 'cancel', 'change', 'check', 'clear',
        'close', 'collect', 'complete', 'confirm', 'create', 'deactivate', 'delete', 'detach', 'disable', 'download',
        'enable', 'end', 'export', 'find', 'finish', 'generate', 'get', 'import', 'list', 'lock', 'login', 'logout',
        'mark', 'open', 'pause', 'print', 'process', 'publish', 'punch', 'read', 'refresh', 'register', 'reject',
        'remove', 'replace', 'reset', 'resend', 'retry', 'revoke', 'run', 'search', 'send', 'set', 'simulate', 'start',
        'store', 'submit', 'sync', 'toggle', 'unlock', 'update', 'upload', 'verify',
    ];

    /** Nouns that read the same in the singular and the plural, so "Create media" not "Create medium". */
    private const UNCOUNTABLE = ['media', 'data', 'info', 'news', 'metadata'];

    private SpecResolver $resolver;

    /** @var array<string, array> component name => its resolved schema, in discovery order */
    private array $reachable = [];

    /** @var array<string, string> */
    private array $serverVariables = [];

    /** @var array<string, true> every endpoint key of the document */
    private array $keys = [];

    /**
     * @param  list<list<string>>  $keptFolders  folder paths a login area targets: an endpoint under one never leaves it
     * @param  array<string, list<string>>  $otherFolders  endpoint key => folder path before collapse, from the other shared contracts
     */
    public function map(array $spec, array $keptFolders = [], array $otherFolders = []): ImportPlan
    {
        $this->resolver = new SpecResolver($spec);
        $this->reachable = [];

        $server = is_array($spec['servers'][0] ?? null) ? $spec['servers'][0] : [];
        $this->serverVariables = $this->readServerVariables($server);
        $operations = $this->operations($spec);
        $this->keys = array_fill_keys(array_column($operations, 'key'), true);

        // Compute collapsed folder paths for all operations (UX-sync-folder-fragmentation). A shared
        // push also counts the other shared environments' stored contracts, so an endpoint doesn't flip
        // folders between deploys (UX-sync-folder-counts-across-environments).
        $own = array_map($this->folderPath(...), $operations);
        $folders = FolderCollapse::paths([...$own, ...array_values(array_diff_key($otherFolders, $this->keys))], $keptFolders);
        foreach ($operations as $i => $operation) {
            $operations[$i]['folderPath'] = $folders[$i];
        }

        // Pass 1: the components 2xx responses reach are the ones that become Resources, and the
        // only ones a request field may link to.
        foreach ($operations as $i => $operation) {
            $resolved = $operation['responseSchema'] !== null ? $this->resolve($operation['responseSchema']) : null;
            $operations[$i]['response'] = $resolved;
            if ($resolved === null) {
                continue;
            }
            // An envelope or a resource with extra keys (ADR 030 §3) reaches its Resource directly.
            $shape = $this->responseShape($operation['responseSchema']);
            $operations[$i]['shape'] = $shape;
            if ($shape !== null) {
                $this->markReachable($shape['component'], $shape['schema']);
                foreach ($this->properties($shape['extras']) as $property) {
                    $this->reach($this->resolve($property));
                }

                continue;
            }
            $this->reach($resolved);
            if (! $this->isLinkable($resolved) && $this->hasProperties($resolved['schema'])) {
                foreach ($this->properties($resolved['schema']) as $property) {
                    $this->reach($this->resolve($property));
                }
            }
        }

        $resources = [];
        foreach ($this->reachable as $component => $schema) {
            $segments = explode('.', $component);
            $resources[] = new PlannedResource(
                sourceKey: 'schema:'.$component,
                name: $this->limit(end($segments)),
                fallbackName: $this->limit($component),
                fields: $this->fields($schema, $component),
            );
        }

        return new ImportPlan(
            endpoints: array_map(fn (array $operation) => $this->endpoint($operation), $operations),
            resources: $resources,
            baseUrl: $this->baseUrl($server),
            serverVariables: $this->serverVariables,
            folderSources: array_combine(array_column($operations, 'key'), $own),
        );
    }

    /** @return list<array{key: string, method: string, path: string, operation: array, parameters: list<array>, responseSchema: ?array, response?: ?array, shape?: ?array, folderPath?: list<string>}> */
    private function operations(array $spec): array
    {
        $operations = [];
        $seen = [];
        $paths = is_array($spec['paths'] ?? null) ? $spec['paths'] : [];

        foreach ($paths as $path => $item) {
            $path = (string) $path;
            if (! is_array($item) || ! str_starts_with($path, '/')) {
                continue;
            }
            $shared = $this->list($item['parameters'] ?? null);

            // Document order within a path item; HEAD, OPTIONS and TRACE have no endpoint method.
            foreach ($item as $verb => $operation) {
                $method = HttpMethod::tryFrom(strtoupper((string) $verb));
                if ($method === null || ! is_array($operation)) {
                    continue;
                }
                $key = $method->value.' '.preg_replace('/\{[^{}\/]*\}/', '{}', $path);
                // Two operations that normalize to the same key: the first in document order wins.
                if (isset($seen[$key]) || strlen($key) > self::MAX_KEY_LENGTH) {
                    continue;
                }
                $seen[$key] = true;

                $operations[] = [
                    'key' => $key,
                    'method' => $method->value,
                    'path' => $path,
                    'operation' => $operation,
                    'parameters' => $this->parameters([...$shared, ...$this->list($operation['parameters'] ?? null)]),
                    'responseSchema' => $this->successSchema($operation),
                ];
            }
        }

        return $operations;
    }

    /**
     * Computes the folder path for an operation from its path scope and first tag.
     *
     * @return list<string>
     */
    private function folderPath(array $operation): array
    {
        $spec = $operation['operation'];
        $tag = $this->list($spec['tags'] ?? null)[0] ?? null;
        [$scope] = $this->splitScope($operation['path']);

        return array_values(array_filter(array_map(
            fn (string $segment) => $this->limit($this->humanizeTag($segment)),
            [...$scope, ...(is_string($tag) ? explode('/', $tag) : [])],
        ), fn (string $segment) => $segment !== ''));
    }

    /** @param array{key: string, method: string, path: string, operation: array, parameters: list<array>, responseSchema: ?array, response?: ?array, shape?: ?array, folderPath: list<string>} $operation */
    private function endpoint(array $operation): PlannedEndpoint
    {
        $spec = $operation['operation'];
        $name = $this->endpointName($operation['method'], $operation['path'], $operation['key']);

        $pathParamKeys = [];
        $path = preg_replace_callback('/\{([^{}\/]+?)\??\}/', function (array $match) use (&$pathParamKeys): string {
            if (array_key_exists($match[1], $this->serverVariables)) {
                return '{{'.$match[1].'}}';
            }
            $pathParamKeys[] = $match[1];

            return ':'.$match[1];
        }, $operation['path']);
        $pathParamKeys = array_values(array_unique($pathParamKeys));

        $queryParams = [];
        $queryParamDocs = [];
        $documentedPathParams = [];
        foreach ($operation['parameters'] as $parameter) {
            $schema = is_array($parameter['schema'] ?? null) ? $parameter['schema'] : [];
            if ($parameter['in'] === 'path') {
                $documentedPathParams[$parameter['name']] = $this->paramDoc($parameter, $schema);
            }
            if ($parameter['in'] !== 'query') {
                continue;
            }
            $queryParams[] = [
                'key' => $parameter['name'],
                'value' => self::stringify($parameter['example'] ?? $schema['example'] ?? $schema['default'] ?? null) ?? '',
                'enabled' => ($parameter['required'] ?? false) === true,
            ];
            $queryParamDocs[] = $this->paramDoc($parameter, $schema);
        }
        // In path order, and only the path's own `:name` keys: a server variable is not one.
        $pathParamDocs = [];
        foreach ($pathParamKeys as $key) {
            if (isset($documentedPathParams[$key])) {
                $pathParamDocs[] = $documentedPathParams[$key];
            }
        }

        [$bodyMode, $requestSchema, $typedBody] = $this->requestBody($spec);
        $requestFields = [];
        if ($requestSchema !== null) {
            $resolved = $this->resolve($requestSchema);
            if ($this->hasProperties($resolved['schema'])) {
                $requestFields = $this->fields($resolved['schema'], null, true);
            }
        }

        $responseResourceKey = null;
        $inlineResponse = null;
        $responseShape = 'single';
        $responseWrapped = true;
        $responseFields = [];
        $response = $operation['response'] ?? null;
        $shape = $operation['shape'] ?? null;
        if ($shape !== null) {
            $responseResourceKey = 'schema:'.$shape['component'];
            $responseShape = $shape['shape'];
            $responseWrapped = $shape['wrapped'];
            $responseFields = $this->fields($shape['extras'], null);
        } elseif ($response !== null) {
            if ($this->isLinkable($response)) {
                $responseResourceKey = 'schema:'.$response['component'];
            } elseif ($this->isArray($response['schema'])) {
                $items = $this->resolve($response['schema']['items'] ?? null);
                $responseResourceKey = $this->isLinkable($items) ? 'schema:'.$items['component'] : null;
            } elseif ($this->hasProperties($response['schema'])) {
                $inlineName = $this->limit($name.' Response');
                $inlineResponse = new PlannedResource(
                    sourceKey: 'response:'.$operation['key'],
                    name: $inlineName,
                    fallbackName: $inlineName,
                    fields: $this->fields($response['schema'], null),
                );
            }
        }

        $folderPath = $operation['folderPath'];

        $security = array_key_exists('security', $spec) ? $spec['security'] : null;

        return new PlannedEndpoint(
            key: $operation['key'],
            hash: $this->resolver->hash([
                'method' => $operation['method'],
                'path' => $operation['path'],
                'parameters' => $this->contractParameters($operation['parameters']),
                'requestBody' => $this->resolver->deref($spec['requestBody'] ?? null),
                'response' => $operation['responseSchema'],
            ]),
            method: $operation['method'],
            path: $path,
            pathParamKeys: $pathParamKeys,
            pathParamDocs: $pathParamDocs,
            queryParams: $queryParams,
            queryParamDocs: $queryParamDocs,
            name: $name,
            description: is_string($spec['description'] ?? null) && trim($spec['description']) !== '' ? $spec['description'] : null,
            folderPath: $folderPath,
            authNone: $security === [],
            bodyMode: $requestFields === [] ? null : $bodyMode,
            body: $requestFields === [] ? null : $this->body($typedBody, $requestFields),
            seededBody: $this->body($typedBody, array_values(array_filter(
                $requestFields,
                fn (PlannedField $field) => $field->example !== null || $field->defaultValue !== null,
            ))),
            requestFields: $requestFields,
            responseResourceKey: $responseResourceKey,
            inlineResponse: $inlineResponse,
            responseShape: $responseShape,
            responseWrapped: $responseWrapped,
            responseFields: $responseFields,
            successStatus: $this->successStatus($spec),
            requestExample: $this->mediaExample($this->resolver->deref($spec['requestBody'] ?? null)['content'] ?? null),
            responseExample: $this->successExample($spec),
            errorResponses: $this->errorResponses($spec),
        );
    }

    /** @return list<PlannedField> */
    private function fields(array $schema, ?string $owner, bool $request = false): array
    {
        $required = array_map('strval', $this->list($schema['required'] ?? null));
        $fields = [];
        foreach ($this->properties($schema) as $name => $property) {
            $fields[] = $this->field($name, $property, in_array($name, $required, true), $owner, $request);
        }

        return $fields;
    }

    private function field(string $name, array $property, bool $required, ?string $owner, bool $request = false): PlannedField
    {
        $resolved = $this->resolve($property);
        $schema = $resolved['schema'];
        // The property's own keywords (a sibling description, default…) win over the target's.
        $facts = array_merge($schema, array_diff_key($property, array_flip(['$ref', 'anyOf', 'oneOf', 'allOf'])));

        $types = $this->types($facts);
        $nullable = $resolved['nullable'] || $types['nullable'];
        $type = $types['type'];
        $notes = [];
        $alternatives = [...$resolved['alternatives'], ...$types['others']];
        $resourceKey = null;
        $itemShapes = [];

        if ($this->isLinkable($resolved)) {
            $type = FieldType::ObjectType->value;
            $resourceKey = $this->link($resolved['component'], $owner, $notes);
        } elseif ($type === FieldType::ArrayType->value) {
            $items = $this->resolve($schema['items'] ?? null);
            if ($this->isLinkable($items)) {
                $resourceKey = $this->link($items['component'], $owner, $notes);
                // Items are only checked against a linked Resource, so only then is another shape needed.
                $itemShapes = $resourceKey === null ? [] : array_map(
                    fn (array $shape) => [...$shape, 'items' => true],
                    $this->otherShapes($items, $items['schema'], FieldType::ObjectType->value),
                );
            }
        }

        $enumValues = null;
        $enumLabels = null;
        $enum = $this->list($facts['enum'] ?? null);
        if ($enum !== [] && $resourceKey === null && $type !== FieldType::ArrayType->value) {
            $type = FieldType::Enum->value;
            $nullable = $nullable || in_array(null, $enum, true);
            $kept = array_filter($enum, fn (mixed $value) => $value !== null);
            $enumValues = array_values(array_map(fn (mixed $value) => (string) self::stringify($value), $kept));
            $enumLabels = $this->enumLabels($facts, array_keys($kept));
        }

        $isFile = ($facts['format'] ?? null) === 'binary' || isset($facts['contentMediaType']);
        if ($isFile) {
            $type = FieldType::String->value;
        }
        if ($type === null) {
            $type = FieldType::String->value;
            $notes[] = 'any type';
        }

        // Only a response is checked against its contract.
        $shapes = $request ? [] : [...$this->otherShapes($resolved, $facts, $type), ...$itemShapes];

        $example = $facts['example'] ?? $this->list($facts['examples'] ?? null)[0] ?? null;
        $default = $facts['default'] ?? null;
        // A generated sample only where the document gives neither, never for a file or a link to a Resource.
        $generated = $example === null && $default === null && ! $isFile && $resourceKey === null
            ? SampleValue::for($name, $type, $facts, $request)
            : null;

        $description = is_string($property['description'] ?? null)
            ? $property['description']
            : ($resolved['component'] === null && is_string($schema['description'] ?? null) ? $schema['description'] : null);

        return new PlannedField(
            name: $this->limit($name),
            type: $type,
            required: $required,
            nullable: $nullable,
            defaultValue: self::stringify($default),
            example: self::stringify($example),
            enumValues: $enumValues,
            resourceKey: $resourceKey,
            description: $this->describe($description, $facts, $isFile, $alternatives, $notes),
            sample: $example ?? $default ?? $generated ?? $this->placeholder($type, $enumValues),
            enumLabels: $enumLabels,
            sampleValue: self::stringify($generated),
            alternatives: $shapes === [] ? null : $shapes,
        );
    }

    /**
     * The shapes a value may have besides the one the field's own columns hold: the later entries of
     * a `type` list and the later `anyOf`/`oneOf` branches. Self-contained (see PlannedField), so a
     * component only an alternative uses needs no Resource. A scalar of `$type` again adds nothing.
     *
     * @param  array{schema: array, component: ?string, nullable: bool, alternatives: list<string>, branches: list<array{0: array, 1: array<string, true>}>, anyObject: bool}  $resolved
     * @return list<array<string, mixed>>
     */
    private function otherShapes(array $resolved, array $facts, ?string $type, int $depth = 0): array
    {
        $shapes = [];
        // An enum's values already cover every type it lists.
        foreach ($type === FieldType::Enum->value ? [] : $this->types($facts)['others'] as $other) {
            $shapes[] = $this->shapes([...$facts, 'type' => $other], $depth)[0];
        }
        $ownType = isset($facts['type']) && ! isset($resolved['schema']['type']) ? ['type' => $facts['type']] : [];
        foreach ($resolved['branches'] as [$branch, $visited]) {
            array_push($shapes, ...$this->shapes(isset($branch['$ref']) ? $branch : $branch + $ownType, $depth, $visited));
        }
        $structured = [FieldType::ObjectType->value, FieldType::ArrayType->value];
        // Beside an object or a list, `type: object` with no properties is generator filler, not a shape.
        if ($resolved['anyObject'] && array_intersect([$type, ...array_column($shapes, 'type')], $structured) === []) {
            $shapes[] = ['type' => FieldType::ObjectType->value, 'nullable' => false, 'enum_values' => null, 'fields' => null];
        }

        return array_values(array_filter(
            $shapes,
            fn (array $shape) => $shape['type'] !== $type || $shape['nullable'] || in_array($type, [...$structured, FieldType::Enum->value], true),
        ));
    }

    /**
     * Every shape a value of `$schema` may have, its first branch first.
     *
     * @param  array<string, true>  $visited  the `$ref`s already followed to get here
     * @return non-empty-list<array<string, mixed>>
     */
    private function shapes(array $schema, int $depth, array $visited = []): array
    {
        $resolved = $this->resolve($schema, $visited);
        $facts = array_merge($resolved['schema'], array_diff_key($schema, array_flip(['$ref', 'anyOf', 'oneOf', 'allOf'])));
        ['type' => $type, 'nullable' => $nullable] = $this->types($facts);
        $nullable = $nullable || $resolved['nullable'];

        $enumValues = null;
        $enum = array_key_exists('const', $facts) ? [$facts['const']] : $this->list($facts['enum'] ?? null);
        if ($enum !== [] && ! in_array($type, [FieldType::ObjectType->value, FieldType::ArrayType->value], true)) {
            $type = FieldType::Enum->value;
            $nullable = $nullable || in_array(null, $enum, true);
            $enumValues = array_values(array_map(fn (mixed $value) => (string) self::stringify($value), array_filter($enum, fn (mixed $value) => $value !== null)));
        }

        $holder = match ($type) {
            FieldType::ObjectType->value => $facts,
            FieldType::ArrayType->value => $this->itemSchema($facts['items'] ?? null),
            default => [],
        };
        $fields = null;
        if ($depth < self::MAX_SHAPE_DEPTH && $this->hasProperties($holder)) {
            $required = array_map('strval', $this->list($holder['required'] ?? null));
            $fields = [];
            foreach ($this->properties($holder) as $name => $property) {
                $shapes = $this->shapes($property, $depth + 1);
                $fields[] = [
                    'name' => $this->limit($name),
                    'required' => in_array($name, $required, true),
                    ...$shapes[0],
                    ...(count($shapes) === 1 ? [] : ['alternatives' => array_slice($shapes, 1)]),
                ];
            }
        }

        // A list whose items' fields are not kept still knows its items' types. They are read one level past the
        // limit, where a list no longer looks at its own items, so a list of itself ends.
        $itemShapes = $type === FieldType::ArrayType->value && $fields === null && $depth <= self::MAX_SHAPE_DEPTH && is_array($facts['items'] ?? null)
            ? $this->shapes($facts['items'], self::MAX_SHAPE_DEPTH + 1)
            : [];
        $itemsKnown = $itemShapes !== [] && ! in_array(null, array_column($itemShapes, 'type'), true);

        return [
            [
                'type' => $type, 'nullable' => $nullable || $type === null, 'enum_values' => $enumValues, 'fields' => $fields,
                ...($itemsKnown ? ['item_shapes' => $itemShapes] : []),
            ],
            ...$this->otherShapes($resolved, $facts, $type, $depth),
        ];
    }

    /** The schema every item of an alternative's list has; empty when items may differ. */
    private function itemSchema(mixed $items): array
    {
        $resolved = $this->resolve($items);

        return $resolved['branches'] === [] && ! $resolved['nullable'] ? $resolved['schema'] : [];
    }

    /**
     * The labels of the `enum` entries at `$indexes`, in that order: `x-enum-descriptions` (a
     * `label()` or `#[Description]`), else `x-enum-varnames` (the backed enum's case names), else
     * NSwag's `x-enumNames`. Null when the document labels none of them.
     *
     * @param  list<int>  $indexes
     * @return list<string|null>|null
     */
    private function enumLabels(array $facts, array $indexes): ?array
    {
        $sources = array_map(fn (string $key) => $this->list($facts[$key] ?? null), SpecResolver::ENUM_LABEL_KEYS);
        $labels = [];
        foreach ($indexes as $index) {
            $label = null;
            foreach ($sources as $source) {
                if (is_string($source[$index] ?? null) && trim($source[$index]) !== '') {
                    $label = $this->limit(trim($source[$index]));
                    break;
                }
            }
            $labels[] = $label;
        }

        return array_filter($labels, fn (?string $label) => $label !== null) === [] ? null : $labels;
    }

    /** A field may not link to the Resource that contains it (FieldService rejects that). */
    private function link(string $component, ?string $owner, array &$notes): ?string
    {
        if ($component === $owner) {
            $notes[] = 'self-reference';

            return null;
        }

        return isset($this->reachable[$component]) ? 'schema:'.$component : null;
    }

    /** `format: date · max 255` — the readable constraints that `fields` has no columns for. */
    private function describe(?string $description, array $facts, bool $isFile, array $alternatives, array $notes): ?string
    {
        $parts = [];
        if ($description !== null && trim($description) !== '') {
            $parts[] = trim($description);
        }
        if (is_string($facts['format'] ?? null) && ! $isFile) {
            $parts[] = 'format: '.$facts['format'];
        }
        foreach (['minLength' => 'min', 'minimum' => 'min', 'maxLength' => 'max', 'maximum' => 'max'] as $keyword => $label) {
            if (is_int($facts[$keyword] ?? null) || is_float($facts[$keyword] ?? null)) {
                $parts[] = $label.' '.$facts[$keyword];
            }
        }
        if (is_string($facts['pattern'] ?? null)) {
            $parts[] = 'pattern: '.$facts['pattern'];
        }
        if (array_key_exists('const', $facts)) {
            $parts[] = 'const: '.self::stringify($facts['const']);
        }
        if ($isFile) {
            $parts[] = 'file';
        }
        if ($alternatives !== []) {
            $parts[] = 'or: '.implode(', ', array_unique($alternatives));
        }

        $parts = [...$parts, ...$notes];
        if ($parts === []) {
            return null;
        }

        // Cut to what the field editors accept, so saving an imported field never 422s on a
        // description nobody typed.
        $text = implode(' · ', $parts);

        return mb_strlen($text) > FieldDTO::DESCRIPTION_MAX ? mb_substr($text, 0, FieldDTO::DESCRIPTION_MAX - 1).'…' : $text;
    }

    /**
     * Resolves `$ref`s, `anyOf`/`oneOf` (a null branch sets nullable; the first branch that isn't an
     * empty object wins) and `allOf` (Scramble's `[$ref, {required}]` wrapper is the `$ref`; any other
     * `allOf` is flattened) down to one concrete schema.
     *
     * `alternatives` labels the branches not taken; `branches` holds them, each with the `$ref`s followed
     * to reach it, and `anyObject` says an empty `type: object` was skipped among them.
     *
     * @return array{schema: array, component: ?string, nullable: bool, alternatives: list<string>, branches: list<array{0: array, 1: array<string, true>}>, anyObject: bool}
     */
    private function resolve(mixed $schema, array $visited = []): array
    {
        $component = null;
        $nullable = false;
        $alternatives = [];
        $others = [];
        $anyObject = false;

        for ($step = 0; $step < self::MAX_RESOLVE_STEPS; $step++) {
            if (! is_array($schema)) {
                $schema = [];
                break;
            }

            if (is_string($schema['$ref'] ?? null)) {
                $ref = $schema['$ref'];
                if (isset($visited[$ref])) {
                    $schema = [];
                    break;
                }
                $visited[$ref] = true;
                $component = SpecResolver::componentName($ref) ?? $component;
                $schema = $this->resolver->target($ref) ?? [];

                continue;
            }

            $branches = $this->list($schema['anyOf'] ?? $schema['oneOf'] ?? null);
            if ($branches !== []) {
                $constEnum = $this->constEnum($branches);
                if ($constEnum !== null) {
                    $schema = $constEnum['schema'];
                    $nullable = $nullable || $constEnum['nullable'];
                    break;
                }

                $chosen = null;
                foreach ($branches as $branch) {
                    if ($this->isNullSchema($branch)) {
                        $nullable = true;
                    } elseif (! $this->isEmptyObject($branch)) {
                        if ($chosen === null) {
                            $chosen = $branch;
                        } else {
                            $alternatives[] = $this->label($branch);
                            $others[] = [is_array($branch) ? $branch : [], $visited];
                        }
                    } elseif (isset($branch['type'])) {
                        $anyObject = true;
                    }
                }
                $schema = $chosen ?? [];
                if ($chosen === null) {
                    break;
                }

                continue;
            }

            $members = $this->list($schema['allOf'] ?? null);
            if ($members !== []) {
                $wrapped = $this->wrappedRef($members);
                if ($wrapped !== null) {
                    $schema = $wrapped;

                    continue;
                }
                $schema = $this->flatten($members, $visited);
            }

            break;
        }

        return ['schema' => $schema, 'component' => $component, 'nullable' => $nullable, 'alternatives' => $alternatives, 'branches' => $others, 'anyObject' => $anyObject];
    }

    /**
     * An enum written as `oneOf`/`anyOf` of `{const, title}` branches (the way JSON Schema labels a
     * value, and what some generators emit for a backed enum): one `enum` schema with each branch's
     * `title` (else its `description`) as the label, in `x-enum-descriptions` so `enumLabels()` reads
     * it like any other label extension. A null branch only makes it nullable. Null when any other
     * branch is present, so the usual "first branch wins" resolution applies.
     *
     * @return array{schema: array, nullable: bool}|null
     */
    private function constEnum(array $branches): ?array
    {
        $values = [];
        $labels = [];
        $nullable = false;
        foreach ($branches as $branch) {
            if ($this->isNullSchema($branch)) {
                $nullable = true;

                continue;
            }
            if (! is_array($branch) || ! array_key_exists('const', $branch)) {
                return null;
            }
            if ($branch['const'] === null) {
                $nullable = true;

                continue;
            }
            $values[] = $branch['const'];
            $labels[] = is_string($branch['title'] ?? null) ? $branch['title'] : (is_string($branch['description'] ?? null) ? $branch['description'] : null);
        }
        if ($values === []) {
            return null;
        }

        $schema = ['enum' => $values];
        if (array_filter($labels, fn (?string $label) => $label !== null) !== []) {
            $schema['x-enum-descriptions'] = $labels;
        }

        return ['schema' => $schema, 'nullable' => $nullable];
    }

    /** `allOf: [$ref X, {required: [...]}]` — one `$ref` plus objects without properties — is X. */
    private function wrappedRef(array $members): ?array
    {
        $refs = array_values(array_filter($members, fn (mixed $member) => is_array($member) && isset($member['$ref'])));
        if (count($refs) !== 1) {
            return null;
        }
        foreach ($members as $member) {
            if ($member === $refs[0] || ! is_array($member)) {
                continue;
            }
            foreach (['properties', 'items', '$ref', 'allOf', 'anyOf', 'oneOf'] as $keyword) {
                if (! empty($member[$keyword])) {
                    return null;
                }
            }
        }

        return $refs[0];
    }

    private function flatten(array $members, array $visited): array
    {
        $properties = [];
        $required = [];
        foreach ($members as $member) {
            $schema = $this->resolve($member, $visited)['schema'];
            $properties = array_replace($properties, $this->properties($schema));
            $required = [...$required, ...$this->list($schema['required'] ?? null)];
        }

        return ['type' => 'object', 'properties' => $properties, 'required' => array_values(array_unique($required, SORT_REGULAR))];
    }

    /**
     * How the 2xx response returns one Resource (ADR 030 §3), or null when it isn't one of the shapes
     * an endpoint can state (it then falls back to a generated inline Resource):
     *
     * - the Resource itself, or an array of it: `single` / `list`, not wrapped;
     * - an object with `data` holding one of those: wrapped;
     * - `{data: [Resource], links, meta}`: `paginated` (always under `data`).
     *
     * Every other key at the root (Laravel's `->additional()`, or properties merged into an unwrapped
     * Resource) is an `extras` property of the endpoint, never of the shared Resource.
     *
     * @return array{shape: string, wrapped: bool, component: string, schema: array, extras: array}|null
     */
    private function responseShape(mixed $node): ?array
    {
        $bare = $this->bareResource($node);
        if ($bare !== null) {
            return [...$bare, 'shape' => $bare['list'] ? 'list' : 'single', 'wrapped' => false];
        }

        $resolved = $this->resolve($node);
        $properties = $this->properties($resolved['schema']);
        $inner = isset($properties['data']) ? $this->bareResource($properties['data']) : null;
        // Keys inside `data` next to the Resource aren't root-level extras, so that shape stays inline.
        if ($inner === null || $inner['extras'] !== []) {
            return null;
        }
        unset($properties['data']);

        $paginated = $inner['list'] && isset($properties['links'], $properties['meta']) && $this->isPaginator($properties['links'], $properties['meta']);
        if ($paginated) {
            unset($properties['links'], $properties['meta']);
        }
        $required = array_values(array_intersect($this->list($resolved['schema']['required'] ?? null), array_keys($properties)));

        return [
            ...$inner,
            'shape' => $paginated ? 'paginated' : ($inner['list'] ? 'list' : 'single'),
            'wrapped' => true,
            'extras' => $properties === [] ? [] : ['type' => 'object', 'properties' => $properties, 'required' => $required],
        ];
    }

    /** Laravel's length-aware paginator `links` and `meta`: `links.first` or `meta.current_page` is there. */
    private function isPaginator(array $links, array $meta): bool
    {
        return array_key_exists('first', $this->properties($this->resolve($links)['schema']))
            || array_key_exists('current_page', $this->properties($this->resolve($meta)['schema']));
    }

    /**
     * One linkable component, or an array of it, optionally with extra properties.
     *
     * @return array{list: bool, component: string, schema: array, extras: array}|null
     */
    private function bareResource(mixed $node): ?array
    {
        $single = $this->singleResource($node);
        if ($single !== null) {
            return [...$single, 'list' => false];
        }

        $resolved = $this->resolve($node);
        if (! $this->isArray($resolved['schema'])) {
            return null;
        }
        $item = $this->singleResource($resolved['schema']['items'] ?? null);

        return $item === null ? null : [...$item, 'list' => true];
    }

    /** @return array{component: string, schema: array, extras: array}|null */
    private function singleResource(mixed $node): ?array
    {
        $resolved = $this->resolve($node);
        if ($this->isLinkable($resolved)) {
            return ['component' => (string) $resolved['component'], 'schema' => $resolved['schema'], 'extras' => []];
        }

        // `allOf: [$ref Resource, {properties: {…}}]`: the Resource plus the keys the endpoint adds.
        $members = is_array($node) ? $this->list($node['allOf'] ?? null) : [];
        $refs = array_values(array_filter($members, fn (mixed $member) => is_array($member) && isset($member['$ref'])));
        if (count($refs) !== 1) {
            return null;
        }
        $base = $this->resolve($refs[0]);
        if (! $this->isLinkable($base)) {
            return null;
        }
        $extras = $this->flatten(array_values(array_filter($members, fn (mixed $member) => $member !== $refs[0])), []);

        return ['component' => (string) $base['component'], 'schema' => $base['schema'], 'extras' => $extras];
    }

    private function reach(array $resolved): void
    {
        if ($this->isLinkable($resolved)) {
            $this->markReachable($resolved['component'], $resolved['schema']);

            return;
        }
        if ($this->isArray($resolved['schema'])) {
            $items = $this->resolve($resolved['schema']['items'] ?? null);
            if ($this->isLinkable($items)) {
                $this->markReachable($items['component'], $items['schema']);
            }
        }
    }

    private function markReachable(string $component, array $schema): void
    {
        if (isset($this->reachable[$component]) || strlen($component) > self::MAX_COMPONENT_LENGTH) {
            return;
        }
        $this->reachable[$component] = $schema;
        foreach ($this->properties($schema) as $property) {
            $this->reach($this->resolve($property));
        }
    }

    /** A component with properties becomes a Resource; an empty object or a scalar/array component doesn't. */
    private function isLinkable(array $resolved): bool
    {
        return $resolved['component'] !== null && $this->hasProperties($resolved['schema']);
    }

    /** @return array{type: ?string, nullable: bool, others: list<string>} */
    private function types(array $facts): array
    {
        $declared = $facts['type'] ?? null;
        $types = is_string($declared) ? [$declared] : array_values(array_filter($this->list($declared), 'is_string'));
        $nullable = in_array('null', $types, true) || ($facts['nullable'] ?? false) === true;
        $types = array_values(array_diff($types, ['null']));

        if ($types === []) {
            $types = match (true) {
                $this->hasProperties($facts) => ['object'],
                isset($facts['items']) => ['array'],
                is_bool($facts['const'] ?? null) => ['boolean'],
                is_int($facts['const'] ?? null) => ['integer'],
                is_float($facts['const'] ?? null) => ['number'],
                is_string($facts['const'] ?? null) => ['string'],
                default => [],
            };
        }

        $type = match ($types[0] ?? null) {
            'string' => FieldType::String->value,
            'integer' => FieldType::Integer->value,
            'number' => FieldType::Number->value,
            'boolean' => FieldType::Boolean->value,
            'array' => FieldType::ArrayType->value,
            'object' => FieldType::ObjectType->value,
            default => null,
        };

        return ['type' => $type, 'nullable' => $nullable, 'others' => array_slice($types, 1)];
    }

    private function isArray(array $schema): bool
    {
        return $this->types($schema)['type'] === FieldType::ArrayType->value;
    }

    private function hasProperties(array $schema): bool
    {
        return $this->properties($schema) !== [];
    }

    /** @return array<string, array> */
    private function properties(array $schema): array
    {
        if (! is_array($schema['properties'] ?? null)) {
            return [];
        }
        $properties = [];
        foreach ($schema['properties'] as $name => $property) {
            if (is_array($property)) {
                $properties[(string) $name] = $property;
            }
        }

        return $properties;
    }

    private function isNullSchema(mixed $schema): bool
    {
        return is_array($schema) && (($schema['type'] ?? null) === 'null' || ($schema['type'] ?? null) === ['null']);
    }

    /** `{}` or `type: object` with no properties, `$ref`, `items` or composition — the `anyOf` filler. */
    private function isEmptyObject(mixed $schema): bool
    {
        if (! is_array($schema)) {
            return true;
        }
        foreach (['$ref', 'items', 'allOf', 'anyOf', 'oneOf', 'enum', 'const'] as $keyword) {
            if (isset($schema[$keyword])) {
                return false;
            }
        }
        $type = $schema['type'] ?? 'object';

        return ($type === 'object' || $type === ['object']) && ! $this->hasProperties($schema);
    }

    private function label(mixed $branch): string
    {
        if (is_array($branch) && is_string($branch['$ref'] ?? null)) {
            $segments = explode('.', SpecResolver::componentName($branch['$ref']) ?? $branch['$ref']);

            return (string) end($segments);
        }
        $type = is_array($branch) ? ($branch['type'] ?? 'object') : 'object';

        return is_array($type) ? implode('/', array_filter($type, 'is_string')) : (string) $type;
    }

    /**
     * What the document says about a query or path parameter, read like a request field: the parameter's own
     * description and example win over its schema's. A list's allowed values are its items' enum, so
     * each `status[]` row picks from them.
     *
     * @return array{key: string, description: ?string, type: string, required: bool, enum_values: list<string>|null, enum_labels: list<string|null>|null, example: ?string, default_value: ?string, sample: ?string}
     */
    private function paramDoc(array $parameter, array $schema): array
    {
        $property = $schema;
        if (is_string($parameter['description'] ?? null) && trim($parameter['description']) !== '') {
            $property['description'] = $parameter['description'];
        }
        if (array_key_exists('example', $parameter)) {
            $property['example'] = $parameter['example'];
        }
        $field = $this->field($parameter['name'], $property, ($parameter['required'] ?? false) === true, null);
        $enumValues = $field->enumValues;
        $enumLabels = $field->enumLabels;
        if ($field->type === FieldType::ArrayType->value) {
            $items = $this->resolve($this->resolve($schema)['schema']['items'] ?? null)['schema'];
            $enum = array_filter($this->list($items['enum'] ?? null), fn (mixed $value) => $value !== null);
            if ($enum !== []) {
                $enumValues = array_values(array_map(fn (mixed $value) => (string) self::stringify($value), $enum));
                $enumLabels = $this->enumLabels($items, array_keys($enum));
            }
        }

        return [
            'key' => $parameter['name'],
            'description' => $field->description,
            'type' => $field->type,
            'required' => $field->required,
            'enum_values' => $enumValues,
            'enum_labels' => $enumLabels,
            'example' => $field->example,
            'default_value' => $field->defaultValue,
            // Generated like a body field's sample, only when the document gives no example or default.
            'sample' => $field->sampleValue,
        ];
    }

    /** Operation and path-item parameters merged (the operation's win), `$ref`s followed. @return list<array> */
    private function parameters(array $parameters): array
    {
        $merged = [];
        foreach ($parameters as $parameter) {
            $parameter = $this->resolver->deref($parameter);
            if ($parameter === null || ! is_string($parameter['name'] ?? null) || ! is_string($parameter['in'] ?? null)) {
                continue;
            }
            $merged[$parameter['in'].':'.$parameter['name']] = $parameter;
        }

        return array_values($merged);
    }

    /** The path and query parameters, sorted so a reordering alone doesn't change the hash. @return list<array> */
    private function contractParameters(array $parameters): array
    {
        $contract = array_values(array_filter($parameters, fn (array $parameter) => in_array($parameter['in'], ['path', 'query'], true)));
        usort($contract, fn (array $a, array $b) => [$a['in'], $a['name']] <=> [$b['in'], $b['name']]);

        return $contract;
    }

    /** The first of `200`, `201`, then any other 2xx; its JSON schema, if it has one. */
    private function successSchema(array $operation): ?array
    {
        $response = $this->successResponse($operation);

        return $response === null ? null : $this->mediaSchema($response['content'] ?? null, fn (string $mediaType) => $this->isJson($mediaType));
    }

    /** The success response's code (`2XX` reads as 200); 200 when the operation documents none. */
    private function successStatus(array $operation): int
    {
        $code = $this->successCode($operation);

        return $code !== null && ctype_digit($code) ? (int) $code : 200;
    }

    /** The success response's own JSON `example`, or the value of its first `examples` entry. */
    private function successExample(array $operation): mixed
    {
        return $this->mediaExample($this->successResponse($operation)['content'] ?? null);
    }

    /**
     * The documented 401, 403, 404 and 422 responses that have a JSON body, by status: the body's own
     * `example` (or first `examples` entry), else one built from its schema. A response without
     * JSON content is left out, as there is nothing to show beyond its status.
     *
     * @return array<int, array{body: mixed, given: bool}>
     */
    private function errorResponses(array $operation): array
    {
        $responses = is_array($operation['responses'] ?? null) ? $operation['responses'] : [];
        $errors = [];
        foreach (self::ERROR_STATUSES as $status) {
            $content = $this->resolver->deref($responses[$status] ?? null)['content'] ?? null;
            $example = $this->mediaExample($content);
            if ($example !== null) {
                $errors[$status] = ['body' => $example, 'given' => true];

                continue;
            }
            $schema = $this->mediaSchema($content, fn (string $mediaType) => $this->isJson($mediaType));
            if ($schema !== null) {
                $errors[$status] = ['body' => $this->schemaSample($schema, 0), 'given' => false];
            }
        }

        return $errors;
    }

    /** A value built from a schema alone: its `example`, else its first `examples` entry, else its
     *  `default`, else its type's placeholder; `allOf` parts are merged and the first non-null
     *  `oneOf`/`anyOf` choice is taken. */
    private function schemaSample(mixed $schema, int $depth): mixed
    {
        $schema = $this->resolver->deref($schema);
        if ($schema === null || $depth > self::MAX_SAMPLE_DEPTH) {
            return null;
        }
        if (array_key_exists('example', $schema)) {
            return $schema['example'];
        }
        $examples = $this->list($schema['examples'] ?? null);
        if ($examples !== []) {
            return $examples[0];
        }
        if (array_key_exists('default', $schema)) {
            return $schema['default'];
        }
        if ($this->list($schema['allOf'] ?? null) !== []) {
            $merged = new stdClass;
            foreach ($schema['allOf'] as $part) {
                $value = $this->schemaSample($part, $depth + 1);
                foreach ($value instanceof stdClass ? get_object_vars($value) : [] as $key => $item) {
                    $merged->{$key} = $item;
                }
            }

            return $merged;
        }
        $choices = array_values(array_filter(
            $this->list($schema['oneOf'] ?? $schema['anyOf'] ?? null),
            fn (mixed $choice) => ! $this->isNullSchema($this->resolver->deref($choice)),
        ));
        if ($choices !== []) {
            return $this->schemaSample($choices[0], $depth + 1);
        }
        $enum = $this->list($schema['enum'] ?? null);
        if ($enum !== []) {
            return $enum[0];
        }

        $type = $schema['type'] ?? null;
        if (is_array($type)) {
            $type = array_values(array_filter($type, fn (mixed $one) => $one !== 'null'))[0] ?? null;
        }
        if ($type === 'object' || ($type === null && $this->hasProperties($schema))) {
            $object = new stdClass;
            foreach ($this->properties($schema) as $name => $property) {
                $object->{$name} = $this->schemaSample($property, $depth + 1);
            }

            return $object;
        }

        return match ($type) {
            'array' => is_array($schema['items'] ?? null) ? [$this->schemaSample($schema['items'], $depth + 1)] : [],
            'integer', 'number' => 0,
            'boolean' => false,
            'string' => '',
            default => null,
        };
    }

    private function successResponse(array $operation): ?array
    {
        $code = $this->successCode($operation);

        return $code === null ? null : $this->resolver->deref($operation['responses'][$code]);
    }

    private function successCode(array $operation): ?string
    {
        $responses = is_array($operation['responses'] ?? null) ? $operation['responses'] : [];
        $codes = array_map('strval', array_keys($responses));

        return match (true) {
            in_array('200', $codes, true) => '200',
            in_array('201', $codes, true) => '201',
            default => array_values(array_filter($codes, fn (string $code) => preg_match('/^2(\d\d|XX)$/i', $code) === 1))[0] ?? null,
        };
    }

    /** A JSON media type's own `example`, else the `value` of its first `examples` entry; null when
     *  the document gives neither (a generated sample is used instead). */
    private function mediaExample(mixed $content): mixed
    {
        if (! is_array($content)) {
            return null;
        }
        foreach ($content as $mediaType => $media) {
            if ($this->isJson(strtolower(trim(explode(';', (string) $mediaType)[0]))) && is_array($media)) {
                if (array_key_exists('example', $media)) {
                    return $media['example'];
                }
                $first = is_array($media['examples'] ?? null) ? reset($media['examples']) : null;
                $first = $this->resolver->deref($first);

                return is_array($first) && array_key_exists('value', $first) ? $first['value'] : null;
            }
        }

        return null;
    }

    /**
     * The body mode, the request schema and whether the body keeps its field types. A JSON
     * body opens in Form like a multipart one, so nothing is shown as JSON by default; Form
     * rows carry the typed values (numbers, booleans, lists), while multipart rows are text.
     *
     * @return array{0: ?string, 1: ?array, 2: bool}
     */
    private function requestBody(array $operation): array
    {
        $content = $this->resolver->deref($operation['requestBody'] ?? null)['content'] ?? null;

        $json = $this->mediaSchema($content, fn (string $mediaType) => $this->isJson($mediaType));
        if ($json !== null) {
            return ['form', $json, true];
        }
        $form = $this->mediaSchema($content, fn (string $mediaType) => $mediaType === 'multipart/form-data');

        return $form !== null ? ['form', $form, false] : [null, null, false];
    }

    private function mediaSchema(mixed $content, callable $accepts): ?array
    {
        if (! is_array($content)) {
            return null;
        }
        foreach ($content as $mediaType => $media) {
            if ($accepts(strtolower(trim(explode(';', (string) $mediaType)[0]))) && is_array($media)) {
                return is_array($media['schema'] ?? null) ? $media['schema'] : null;
            }
        }

        return null;
    }

    private function isJson(string $mediaType): bool
    {
        return $mediaType === 'application/json' || str_ends_with($mediaType, '+json');
    }

    /** The Form editor's `{ key: value }` rows on create only: typed values for a JSON body, text for
     *  multipart; null without fields. @param list<PlannedField> $fields */
    private function body(bool $typed, array $fields): ?string
    {
        if ($fields === []) {
            return null;
        }
        $values = [];
        foreach ($fields as $field) {
            $values[$field->name] = $typed
                ? $field->sample
                : (self::stringify($field->sample instanceof stdClass ? null : $field->sample) ?? '');
        }

        $json = json_encode($values, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

        // Two-space indentation, as the editor writes it.
        return preg_replace_callback('/^(?: {4})+/m', fn (array $indent) => str_repeat('  ', intdiv(strlen($indent[0]), 4)), $json);
    }

    private function placeholder(string $type, ?array $enumValues): mixed
    {
        return match ($type) {
            FieldType::Integer->value, FieldType::Number->value => 0,
            FieldType::Boolean->value => false,
            FieldType::ArrayType->value => [],
            FieldType::ObjectType->value => new stdClass,
            FieldType::Enum->value => $enumValues[0] ?? '',
            default => '',
        };
    }

    /**
     * The name comes from the method and the path alone, so it reads the same however the sender
     * documents its routes (Scramble's `summary` is often the controller's boilerplate or a copy of
     * the route). The scope prefix (`splitScope`) is the folder's job, so it isn't repeated:
     *
     * - a path ending in a parameter is one item: `GET /customers/{id}` → "Show customer"
     * - a plural last segment is a collection: `GET /customers` → "List customers", `POST` → "Create customer"
     * - any other last segment is named as written, led by its parent when it is a single word:
     *   `POST /trips/{trip}/start` → "Trip start", `POST /not-production/update-statement` → "Update statement"
     *
     * A PATCH next to a PUT on the same path gets " (partial)" so the two stay apart.
     */
    private function endpointName(string $method, string $path, string $key): string
    {
        [, $rest] = $this->splitScope($path);
        $tailIsParam = $rest !== [] && str_contains((string) end($rest), '{');
        // A segment with no ASCII letter or digit (`-`, `الدفع`) has no words to name an endpoint from.
        $literals = array_values(array_filter($rest, fn (string $segment) => ! str_contains($segment, '{') && $this->words($segment) !== []));
        if ($literals === []) {
            return $this->limit($method.' '.$path);
        }

        $words = $this->words($literals[count($literals) - 1]);
        $last = $words[count($words) - 1];
        $verb = match ($method) {
            'GET' => 'Show',
            'PUT', 'PATCH' => 'Update',
            'DELETE' => 'Delete',
            default => 'Create',
        };
        $context = count($literals) > 1 ? $this->words($literals[count($literals) - 2]) : [];
        // A single word (or "…-all") says nothing alone, so its parent leads: "Trip start".
        $ledByContext = $context !== [] && (count($words) === 1 || in_array($last, ['all', 'now'], true));
        $asWritten = implode(' ', $ledByContext ? [...$this->singularized($context), ...$words] : $words);

        if ($tailIsParam && $method !== 'POST') {
            $name = $verb.' '.implode(' ', $this->singularized($words));
        } elseif (in_array($words[0], self::ACTION_VERBS, true)) {
            $name = $asWritten;
        } elseif ($this->isPlural($last) && ! $tailIsParam) {
            $name = $method === 'GET' ? 'List '.implode(' ', $words) : $verb.' '.implode(' ', $this->singularized($words));
        } elseif ($ledByContext || $method === 'GET') {
            $name = $asWritten;
        } else {
            $name = $verb.' '.implode(' ', $this->singularized($words));
        }

        if ($method === 'PATCH' && isset($this->keys['PUT '.substr($key, 6)])) {
            $name .= ' (partial)';
        }

        return $this->limit(ucfirst($name));
    }

    /**
     * Splits a path into its scope (the folder prefix) and the segments after it. The scope is the
     * leading server variables (`{tenant}` → "tenant"), a literal `api` (dropped) and a version
     * (`v1`), so a tenant API and a landlord API of one controller land in different folders. It ends
     * at the first other segment, and a path parameter that isn't a server variable ends it too.
     *
     * @return array{0: list<string>, 1: list<string>} scope names, the remaining segments
     */
    private function splitScope(string $path): array
    {
        $segments = array_values(array_filter(explode('/', $path), fn (string $segment) => $segment !== ''));
        $scope = [];
        foreach ($segments as $i => $segment) {
            if (preg_match('/^\{([^{}\/]+?)\??\}$/', $segment, $match) === 1 && array_key_exists($match[1], $this->serverVariables)) {
                $scope[] = $match[1];
            } elseif (preg_match('/^v\d+$/i', $segment) === 1) {
                $scope[] = strtolower($segment);
            } elseif (strtolower($segment) !== 'api') {
                return [$scope, array_slice($segments, $i)];
            }
        }

        return [$scope, []];
    }

    /** `invoice-returns` / `cashRegister` → ["invoice", "returns"] / ["cash", "register"]. @return list<string> */
    private function words(string $segment): array
    {
        $spaced = (string) preg_replace('/(?<=[a-z0-9])(?=[A-Z])/', ' ', $segment);

        return array_values(array_filter(
            preg_split('/[^a-z0-9]+/', strtolower($spaced)) ?: [],
            fn (string $word) => $word !== '',
        ));
    }

    private function isPlural(string $word): bool
    {
        if (in_array($word, self::UNCOUNTABLE, true)) {
            return true;
        }
        $singular = Str::singular($word);

        return $singular !== $word && Str::plural($singular) === $word;
    }

    /** Singularizes the last word. @param list<string> $words @return list<string> */
    private function singularized(array $words): array
    {
        $last = array_pop($words);
        // Three letters or fewer ("pos", "bus") are abbreviations or irregulars, not plurals to cut.
        $words[] = in_array($last, self::UNCOUNTABLE, true) || strlen($last) <= 3 ? $last : Str::singular($last);

        return $words;
    }

    /** PosCart → "Pos Cart", NotProduction → "Not Production". */
    private function humanizeTag(string $segment): string
    {
        $words = preg_replace('/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/', ' ', trim($segment));

        return ucfirst(trim((string) preg_replace('/[_\-\s]+/', ' ', (string) $words)));
    }

    /** @return array<string, string> */
    private function readServerVariables(array $server): array
    {
        $variables = [];
        foreach (is_array($server['variables'] ?? null) ? $server['variables'] : [] as $name => $variable) {
            if (strlen((string) $name) > self::MAX_VARIABLE_LENGTH) {
                continue;
            }
            $variables[(string) $name] = self::stringify(is_array($variable) ? ($variable['default'] ?? null) : null) ?? '';
        }

        return $variables;
    }

    /** Only an absolute server URL seeds the base URL; a relative one (`/`) leaves it to the user. */
    private function baseUrl(array $server): ?string
    {
        $url = $server['url'] ?? null;
        if (! is_string($url) || preg_match('#^[a-z][a-z0-9+.\-]*://#i', $url) !== 1) {
            return null;
        }

        return rtrim((string) preg_replace('/\{([^{}\/]+)\}/', '{{$1}}', $url), '/');
    }

    private function limit(string $value): string
    {
        return mb_substr($value, 0, self::MAX_NAME_LENGTH);
    }

    /** @return list<mixed> */
    private function list(mixed $value): array
    {
        return is_array($value) && array_is_list($value) ? $value : [];
    }

    private static function stringify(mixed $value): ?string
    {
        return match (true) {
            $value === null => null,
            is_bool($value) => $value ? 'true' : 'false',
            is_scalar($value) => (string) $value,
            default => json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?: null,
        };
    }
}
