<?php

namespace App\Services\SourceSync;

use Illuminate\Support\Str;
use stdClass;

/**
 * The read-only "From contract" examples of a synced endpoint (UX-sync-no-examples, ADR 038 §2),
 * built from the plan without touching the database or sending anything: the request with its
 * sample body, the success response with the linked Resource in its envelope (ADR 030 §1), and,
 * when the request has required fields, Laravel's 422 for a request that sends none of them.
 *
 * Each value is a field's example, then its default, then the generated sample (`SampleValue`), then its type's placeholder (`PlannedField::
 * $sample`), so a value the document gives always wins; a request body or success response the
 * document gives an `example` for is used as it is.
 */
final class ContractExamples
{
    public const NAME = 'From contract';

    public const VALIDATION_NAME = 'From contract · validation error';

    /** How many Resource links deep a response is expanded; deeper links keep their placeholder. */
    private const MAX_DEPTH = 3;

    /** @var array<string, PlannedResource> every Resource of the plan, inline responses included */
    private array $resources = [];

    public function __construct(ImportPlan $plan)
    {
        foreach ($plan->resources as $resource) {
            $this->resources[$resource->sourceKey] = $resource;
        }
    }

    /**
     * The endpoint's examples as `endpoint_examples` attributes, in the order they are listed.
     *
     * @return list<array<string, mixed>>
     */
    public function build(PlannedEndpoint $endpoint): array
    {
        $samples = [];
        foreach ($endpoint->queryParamDocs as $doc) {
            $samples[$doc['key']] = $doc['sample'] ?? null;
        }
        $queryParams = [];
        foreach ($endpoint->queryParams as $param) {
            if ($param['enabled']) {
                // The row's own value (example or default) wins; else the generated sample, which only this example uses.
                $queryParams[$param['key']] = $param['value'] !== '' ? $param['value'] : ($samples[$param['key']] ?? $param['value']);
            }
        }
        $request = [
            'request_method' => $endpoint->method,
            'request_url' => $endpoint->path,
            'request_headers' => null,
            'request_query_params' => $queryParams === [] ? null : $queryParams,
        ];

        $examples = [[
            'name' => self::NAME,
            ...$request,
            'request_body' => $endpoint->requestExample ?? ($endpoint->body === null ? null : json_decode($endpoint->body)),
            'response_status_code' => $endpoint->successStatus,
            'response_body' => $endpoint->responseExample ?? $this->responseBody($endpoint),
        ]];

        $required = array_values(array_filter($endpoint->requestFields, fn (PlannedField $field) => $field->required));
        if ($required !== []) {
            $errors = new stdClass;
            foreach ($required as $field) {
                $errors->{$field->name} = ['The '.str_replace('_', ' ', Str::snake($field->name)).' field is required.'];
            }
            $more = count($required) - 1;
            $examples[] = [
                'name' => self::VALIDATION_NAME,
                ...$request,
                'request_body' => new stdClass,
                'response_status_code' => 422,
                'response_body' => [
                    'message' => $errors->{$required[0]->name}[0].($more === 0 ? '' : " (and {$more} more ".($more === 1 ? 'error' : 'errors').')'),
                    'errors' => $errors,
                ],
            ];
        }

        return $examples;
    }

    /** The body the endpoint returns (ADR 030 §1), as `buildResponseRoot` reads it in the client:
     *  under `data` with a paginator's `links` and `meta` and the extra keys beside it, or the
     *  Resource itself with the extra keys merged in (a bare list has nowhere to put them). Null
     *  when the endpoint returns neither a Resource nor extra keys. */
    private function responseBody(PlannedEndpoint $endpoint): mixed
    {
        $resource = $endpoint->inlineResponse ?? ($endpoint->responseResourceKey === null ? null : ($this->resources[$endpoint->responseResourceKey] ?? null));
        $extras = $this->object($endpoint->responseFields, [], 0);
        if ($resource === null) {
            return $endpoint->responseFields === [] ? null : $extras;
        }

        $item = $this->object($resource->fields, [$resource->sourceKey => true], 1);
        $isList = $endpoint->responseShape !== 'single';
        if ($endpoint->responseShape !== 'paginated' && ! $endpoint->responseWrapped) {
            return $isList ? [$item] : (object) [...(array) $item, ...(array) $extras];
        }

        $root = ['data' => $isList ? [$item] : $item];
        if ($endpoint->responseShape === 'paginated') {
            $root['links'] = (object) ['first' => null, 'last' => null, 'prev' => null, 'next' => null];
            $root['meta'] = (object) [
                'current_page' => 1,
                'from' => 1,
                'last_page' => 1,
                'links' => [],
                'path' => $endpoint->path,
                'per_page' => 15,
                'to' => 1,
                'total' => 1,
            ];
        }

        return (object) [...$root, ...array_diff_key((array) $extras, $root)];
    }

    /**
     * @param  list<PlannedField>  $fields
     * @param  array<string, true>  $visiting  the Resources already open on this branch, so a cycle stops
     */
    private function object(array $fields, array $visiting, int $depth): stdClass
    {
        $object = new stdClass;
        foreach ($fields as $field) {
            $object->{$field->name} = $this->value($field, $visiting, $depth);
        }

        return $object;
    }

    /** @param array<string, true> $visiting */
    private function value(PlannedField $field, array $visiting, int $depth): mixed
    {
        $resource = $field->resourceKey === null ? null : ($this->resources[$field->resourceKey] ?? null);
        if ($resource === null || $field->example !== null || isset($visiting[$resource->sourceKey]) || $depth >= self::MAX_DEPTH) {
            return $field->sample;
        }
        $nested = $this->object($resource->fields, [...$visiting, $resource->sourceKey => true], $depth + 1);

        return $field->type === 'array' ? [$nested] : $nested;
    }
}
