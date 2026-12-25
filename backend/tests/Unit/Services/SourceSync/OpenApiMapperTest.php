<?php

namespace Tests\Unit\Services\SourceSync;

use App\DataTransferObjects\FieldDTO;
use App\Services\SourceSync\ImportPlan;
use App\Services\SourceSync\OpenApiMapper;
use App\Services\SourceSync\PlannedEndpoint;
use App\Services\SourceSync\PlannedField;
use App\Services\SourceSync\PlannedResource;
use PHPUnit\Framework\TestCase;

// The DB-free half of the OpenAPI importer (ADR 028 §2, §4); the feature tests cover what gets written.
class OpenApiMapperTest extends TestCase
{
    private function map(array $paths, array $schemas = [], array $extra = []): ImportPlan
    {
        return (new OpenApiMapper)->map([
            'openapi' => '3.1.0',
            'info' => ['title' => 'Test', 'version' => '1.0.0'],
            'paths' => $paths,
            'components' => ['schemas' => $schemas],
            ...$extra,
        ]);
    }

    private function ok(array $schema): array
    {
        return ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => $schema]]]];
    }

    private function endpoint(ImportPlan $plan, string $key): PlannedEndpoint
    {
        foreach ($plan->endpoints as $endpoint) {
            if ($endpoint->key === $key) {
                return $endpoint;
            }
        }
        $this->fail("No endpoint {$key}");
    }

    private function resource(ImportPlan $plan, string $sourceKey): PlannedResource
    {
        foreach ($plan->resources as $resource) {
            if ($resource->sourceKey === $sourceKey) {
                return $resource;
            }
        }
        $this->fail("No resource {$sourceKey}");
    }

    /** @param list<PlannedField> $fields */
    private function field(array $fields, string $name): PlannedField
    {
        foreach ($fields as $field) {
            if ($field->name === $name) {
                return $field;
            }
        }
        $this->fail("No field {$name}");
    }

    public function test_keys_normalize_parameters_and_server_variables_become_variables(): void
    {
        $plan = $this->map(
            ['/{tenant}/api/v1/customers/{customer}/notes/{note?}' => ['get' => ['responses' => []]]],
            extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => 'acme']]]]],
        );

        $endpoint = $plan->endpoints[0];
        $this->assertSame('GET /{}/api/v1/customers/{}/notes/{}', $endpoint->key);
        $this->assertSame('/{{tenant}}/api/v1/customers/:customer/notes/:note', $endpoint->path);
        $this->assertSame(['customer', 'note'], $endpoint->pathParamKeys);
        $this->assertSame(['tenant' => 'acme'], $plan->serverVariables);
        $this->assertNull($plan->baseUrl, 'a relative server URL seeds nothing');
    }

    public function test_every_placeholder_the_plan_writes_is_a_variable(): void
    {
        $long = str_repeat('x', 256);
        $plan = $this->map([
            '/{tenant}/api/v1/customers' => [
                'get' => ['parameters' => [
                    ['name' => 'token', 'in' => 'query', 'example' => '{{ token }}'],
                    ['name' => 'long', 'in' => 'query', 'example' => '{{'.$long.'}}'],
                    ['name' => 'blank', 'in' => 'query', 'example' => "{{ }} {{\t}}"],
                ], 'responses' => []],
                'post' => ['requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                    'api_key' => ['type' => 'string', 'example' => 'Key {{api_key}}'],
                    'base' => ['type' => 'string', 'example' => '{{baseUrl}}'],
                ]]]]], 'responses' => []],
            ],
        ], extra: ['servers' => [['url' => 'https://{host}/api', 'variables' => ['host' => ['default' => 'rx.test'], 'tenant' => ['default' => 'acme']]]]]);

        // Server variables first, with their defaults; then each other name once, empty. `baseUrl` is reserved;
        // a blank or over-long name is no variable.
        $this->assertSame(['host' => 'rx.test', 'tenant' => 'acme', 'token' => null, 'api_key' => null], $plan->variables());
    }

    public function test_a_generated_request_id_sample_is_not_seeded_as_a_variable(): void
    {
        // A generated `{{customer_id}}` sample is a placeholder, not a real variable reference:
        // the push must not create an empty `customer_id` variable in every environment.
        $plan = $this->map([
            '/customers' => [
                'post' => [
                    'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                        'customer_id' => ['type' => 'integer'],
                        'note' => ['type' => 'string'],
                    ]]]]],
                    'responses' => [],
                ],
            ],
        ]);

        $this->assertArrayNotHasKey('customer_id', $plan->variables(), 'a generated sample is not auto-created as a variable');
        $this->assertSame(['customer_id' => '{{customer_id}}', 'note' => 'Sample note'], json_decode((string) $plan->endpoints[0]->body, true), 'the sample is still rendered in the body');

        // The same name referenced as a server variable in the path stays a variable.
        $planWithServer = $this->map([
            '/{customer_id}/customers' => [
                'post' => [
                    'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                        'customer_id' => ['type' => 'integer'],
                    ]]]]],
                    'responses' => [],
                ],
            ],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['customer_id' => ['default' => 'acme']]]]]);

        $this->assertSame(['customer_id' => 'acme'], $planWithServer->variables());
    }

    public function test_an_absolute_server_url_becomes_the_base_url(): void
    {
        $plan = $this->map([], extra: ['servers' => [['url' => 'https://{region}.example.com/api/', 'variables' => ['region' => ['default' => 'eu']]]]]);

        $this->assertSame('https://{{region}}.example.com/api', $plan->baseUrl);
    }

    public function test_only_endpoint_methods_are_mapped_and_the_first_duplicate_key_wins(): void
    {
        $plan = $this->map([
            '/items/{id}' => ['head' => ['responses' => []], 'get' => ['summary' => 'First', 'responses' => []]],
            '/items/{item}' => ['get' => ['summary' => 'Second', 'responses' => []], 'post' => ['responses' => []]],
        ]);

        $this->assertSame(['GET /items/{}', 'POST /items/{}'], array_map(fn (PlannedEndpoint $e) => $e->key, $plan->endpoints));
        $this->assertSame('Show item', $plan->endpoints[0]->name);
    }

    public function test_names_come_from_the_method_and_path_never_from_summary_or_operation_id(): void
    {
        $plan = $this->map([
            '/api/v1/customers' => [
                'get' => ['summary' => 'Display a listing of the resource', 'operationId' => 'customers.index', 'responses' => []],
                'post' => ['summary' => 'Store a newly created resource in storage', 'responses' => []],
            ],
            '/api/v1/customers/{customer}' => [
                'get' => ['summary' => 'Display the specified resource', 'responses' => []],
                'put' => ['operationId' => 'v1.customers.update_32', 'responses' => []],
                'patch' => ['operationId' => 'v1.customers.update_33', 'responses' => []],
                'delete' => ['responses' => []],
            ],
            '/api/v1/customers/{customer}/addresses/{address}' => ['get' => ['responses' => []]],
            '/api/v1/media' => ['post' => ['responses' => []]],
            '/api/v1/not-production/update-statement' => ['post' => ['summary' => 'Not production update statement', 'responses' => []]],
            '/api/v1/not-production/run-payout-activation' => ['post' => ['summary' => 'POST /run-payout-activation', 'responses' => []]],
            '/api/v1/not-production/payout-activation-status' => ['get' => ['responses' => []]],
            '/api/v1/trips/{trip}/start' => ['post' => ['responses' => []]],
            '/api/v1/trips/{trip}/tasks/{task}/start' => ['post' => ['responses' => []]],
            '/api/v1/users/search' => ['get' => ['responses' => []]],
            '/api/v1/notifications/read-all' => ['post' => ['responses' => []]],
            '/api/v1/pos/invoice-returns' => ['get' => ['responses' => []]],
            '/api/user' => ['get' => ['responses' => []]],
            '/api/v1/pharmacy' => ['get' => ['responses' => []], 'post' => ['responses' => []]],
            '/api/v1/pos/invoices/{invoice}/assign-media' => ['post' => ['responses' => []]],
            '/api/v1/not-production/create-opening-stock-items' => ['post' => ['responses' => []]],
            '/api/v1/sync/purchase/{id}/status/{status}' => ['post' => ['responses' => []]],
            '/{tenant}/api/v1/pos/cart/{cart}/items' => ['post' => ['responses' => []]],
            '/{id}' => ['get' => ['responses' => []]],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => '']]]]]);

        $this->assertSame([
            'GET /api/v1/customers' => 'List customers',
            'POST /api/v1/customers' => 'Create customer',
            'GET /api/v1/customers/{}' => 'Show customer',
            'PUT /api/v1/customers/{}' => 'Update customer',
            'PATCH /api/v1/customers/{}' => 'Update customer (partial)',
            'DELETE /api/v1/customers/{}' => 'Delete customer',
            'GET /api/v1/customers/{}/addresses/{}' => 'Show address',
            'POST /api/v1/media' => 'Create media',
            'POST /api/v1/not-production/update-statement' => 'Update statement',
            'POST /api/v1/not-production/run-payout-activation' => 'Run payout activation',
            'GET /api/v1/not-production/payout-activation-status' => 'Payout activation status',
            'POST /api/v1/trips/{}/start' => 'Trip start',
            'POST /api/v1/trips/{}/tasks/{}/start' => 'Task start',
            'GET /api/v1/users/search' => 'User search',
            'POST /api/v1/notifications/read-all' => 'Notification read all',
            'GET /api/v1/pos/invoice-returns' => 'List invoice returns',
            'GET /api/user' => 'User',
            'GET /api/v1/pharmacy' => 'Pharmacy',
            'POST /api/v1/pharmacy' => 'Create pharmacy',
            'POST /api/v1/pos/invoices/{}/assign-media' => 'Assign media',
            'POST /api/v1/not-production/create-opening-stock-items' => 'Create opening stock items',
            'POST /api/v1/sync/purchase/{}/status/{}' => 'Purchase status',
            'POST /{}/api/v1/pos/cart/{}/items' => 'Create item',
            'GET /{}' => 'GET /{id}',
        ], array_column(array_map(fn (PlannedEndpoint $e) => [$e->key, $e->name], $plan->endpoints), 1, 0));
    }

    public function test_a_path_with_no_word_characters_falls_back_to_the_method_and_path(): void
    {
        $plan = $this->map([
            '/api/v1/-' => ['get' => ['responses' => []]],
            '/api/v1/الدفع' => ['post' => ['responses' => []]],
            '/api/v1/orders/الدفع' => ['post' => ['responses' => []]],
        ]);

        $this->assertSame(['GET /api/v1/-', 'POST /api/v1/الدفع', 'Create order'], array_map(fn (PlannedEndpoint $e) => $e->name, $plan->endpoints));
    }

    /** @return array<string, array> */
    private function userSchemas(): array
    {
        return [
            'UserResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'string'], 'name' => ['type' => 'string']], 'required' => ['id']],
        ];
    }

    private function paginator(array $data): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'data' => $data,
                'links' => ['type' => 'object', 'properties' => ['first' => ['type' => ['string', 'null']], 'last' => ['type' => ['string', 'null']]], 'required' => ['first', 'last']],
                'meta' => ['type' => 'object', 'properties' => ['current_page' => ['type' => 'integer'], 'total' => ['type' => 'integer']], 'required' => ['current_page', 'total']],
            ],
            'required' => ['data', 'links', 'meta'],
        ];
    }

    public function test_a_paginator_envelope_is_the_resource_with_the_paginated_shape(): void
    {
        $plan = $this->map(
            ['/users' => ['get' => ['responses' => $this->ok($this->paginator(['type' => 'array', 'items' => ['$ref' => '#/components/schemas/UserResource']]))]]],
            $this->userSchemas(),
        );

        $endpoint = $plan->endpoints[0];
        $this->assertSame(['schema:UserResource', 'paginated', true, [], null], [$endpoint->responseResourceKey, $endpoint->responseShape, $endpoint->responseWrapped, $endpoint->responseFields, $endpoint->inlineResponse]);
        $this->assertSame(['schema:UserResource'], array_map(fn (PlannedResource $r) => $r->sourceKey, $plan->resources), 'no "Response" Resource for the envelope');
    }

    public function test_data_envelopes_and_bare_resources_map_to_shape_and_wrapped(): void
    {
        $ref = ['$ref' => '#/components/schemas/UserResource'];
        $plan = $this->map([
            '/single-bare' => ['get' => ['responses' => $this->ok($ref)]],
            '/list-bare' => ['get' => ['responses' => $this->ok(['type' => 'array', 'items' => $ref])]],
            '/single-wrapped' => ['get' => ['responses' => $this->ok(['type' => 'object', 'properties' => ['data' => ['allOf' => [$ref, ['required' => ['id']]]]], 'required' => ['data']])]],
            '/list-wrapped' => ['get' => ['responses' => $this->ok(['type' => 'object', 'properties' => ['data' => ['type' => 'array', 'items' => $ref]]])]],
            '/untyped' => ['get' => ['responses' => $this->ok(['type' => 'object'])]],
        ], $this->userSchemas());

        $this->assertSame([
            ['schema:UserResource', 'single', false],
            ['schema:UserResource', 'list', false],
            ['schema:UserResource', 'single', true],
            ['schema:UserResource', 'list', true],
            [null, 'single', true],
        ], array_map(fn (PlannedEndpoint $e) => [$e->responseResourceKey, $e->responseShape, $e->responseWrapped], $plan->endpoints));
    }

    public function test_keys_beside_data_become_the_endpoints_response_fields(): void
    {
        $ref = ['$ref' => '#/components/schemas/UserResource'];
        $plan = $this->map([
            // Laravel's `->additional()`: a status pair beside `data`.
            '/stocks' => ['get' => ['responses' => $this->ok(['type' => 'object', 'required' => ['success', 'data'], 'properties' => [
                'success' => ['type' => 'boolean'], 'message' => ['type' => 'string', 'description' => 'Result'], 'data' => $ref,
            ]])]],
            // A paginator keeps its own `links` and `meta`; the rest is extra.
            '/users' => ['get' => ['responses' => $this->ok($this->withExtra($this->paginator(['type' => 'array', 'items' => $ref]), 'cashier_total_sales'))]],
            // Properties merged into an unwrapped Resource sit at the same root level.
            '/login' => ['post' => ['responses' => $this->ok(['allOf' => [$ref, ['type' => 'object', 'properties' => ['token' => ['type' => 'string']], 'required' => ['token']]]])]],
            // `links` and `meta` that aren't a paginator's are just more keys.
            '/not-a-paginator' => ['get' => ['responses' => $this->ok(['type' => 'object', 'properties' => [
                'data' => ['type' => 'array', 'items' => $ref], 'links' => ['type' => 'object', 'properties' => ['self' => ['type' => 'string']]], 'meta' => ['type' => 'object', 'properties' => ['note' => ['type' => 'string']]],
            ]])]],
        ], $this->userSchemas());

        $this->assertSame([
            ['single', true, ['success', 'message'], ['success' => true, 'message' => false]],
            ['paginated', true, ['cashier_total_sales'], ['cashier_total_sales' => false]],
            ['single', false, ['token'], ['token' => true]],
            ['list', true, ['links', 'meta'], ['links' => false, 'meta' => false]],
        ], array_map(fn (PlannedEndpoint $e) => [
            $e->responseShape,
            $e->responseWrapped,
            array_map(fn (PlannedField $f) => $f->name, $e->responseFields),
            array_column(array_map(fn (PlannedField $f) => [$f->name, $f->required], $e->responseFields), 1, 0),
        ], $plan->endpoints));
        foreach ($plan->endpoints as $endpoint) {
            $this->assertSame('schema:UserResource', $endpoint->responseResourceKey);
            $this->assertNull($endpoint->inlineResponse);
        }
        $this->assertSame(['schema:UserResource'], array_map(fn (PlannedResource $r) => $r->sourceKey, $plan->resources));
        $this->assertSame('Result', $plan->endpoints[0]->responseFields[1]->description);
    }

    public function test_an_envelope_that_is_not_a_resource_stays_an_inline_resource(): void
    {
        $ref = ['$ref' => '#/components/schemas/UserResource'];
        $plan = $this->map([
            // No `data`.
            '/permissions' => ['get' => ['responses' => $this->ok(['type' => 'object', 'properties' => ['role' => ['type' => 'string']]])]],
            // `data` that isn't a Resource or a list of one.
            '/stats' => ['get' => ['responses' => $this->ok(['type' => 'object', 'properties' => ['data' => ['type' => 'object', 'properties' => ['n' => ['type' => 'integer']]]]])]],
            // Keys inside `data` next to the Resource aren't root-level extras.
            '/nested-extras' => ['get' => ['responses' => $this->ok(['type' => 'object', 'properties' => ['data' => ['allOf' => [$ref, ['type' => 'object', 'properties' => ['token' => ['type' => 'string']]]]]]])]],
        ], $this->userSchemas());

        foreach ($plan->endpoints as $endpoint) {
            $this->assertNull($endpoint->responseResourceKey);
            $this->assertNotNull($endpoint->inlineResponse);
            $this->assertSame(['single', true, []], [$endpoint->responseShape, $endpoint->responseWrapped, $endpoint->responseFields]);
        }
    }

    public function test_keys_merged_into_an_unwrapped_resource_keep_their_own_links(): void
    {
        $ref = ['$ref' => '#/components/schemas/UserResource'];
        $extra = ['type' => 'object', 'properties' => ['token' => ['type' => 'string', 'description' => 'Bearer token'], 'abilities' => ['type' => 'array', 'items' => $ref]], 'required' => ['token']];
        $plan = $this->map(['/login' => ['post' => ['responses' => $this->ok(['allOf' => [$ref, $extra]])]]], $this->userSchemas());

        $endpoint = $plan->endpoints[0];
        $this->assertSame(['schema:UserResource', 'single', false], [$endpoint->responseResourceKey, $endpoint->responseShape, $endpoint->responseWrapped]);
        $this->assertSame(['token', 'abilities'], array_map(fn (PlannedField $f) => $f->name, $endpoint->responseFields));
        $this->assertSame(['Bearer token', true], [$endpoint->responseFields[0]->description, $endpoint->responseFields[0]->required]);
        // The extra field's own link to a Resource is kept, and the shared Resource is left alone.
        $this->assertSame('schema:UserResource', $endpoint->responseFields[1]->resourceKey);
        $this->assertSame(['id', 'name'], array_map(fn (PlannedField $f) => $f->name, $plan->resources[0]->fields));
    }

    private function withExtra(array $schema, string $name): array
    {
        $schema['properties'][$name] = ['type' => 'number'];

        return $schema;
    }

    public function test_a_patch_without_a_put_sibling_keeps_the_plain_update_name(): void
    {
        $plan = $this->map(['/api/v1/items/{item}' => ['patch' => ['responses' => []]]]);

        $this->assertSame('Update item', $plan->endpoints[0]->name);
    }

    public function test_folders_come_from_the_scope_prefix_then_the_first_tag_split_on_slashes_and_humanized(): void
    {
        $plan = $this->map([
            '/a' => ['get' => ['tags' => ['Pos/CartItem', 'Other'], 'responses' => []]],
            '/b' => ['get' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/c' => ['get' => ['responses' => []]],
            // The landlord and tenant APIs of one controller land in different folders.
            '/{tenant}/api/v1/not-production/update-barcode' => ['post' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/api/v1/not-production/update-statement' => ['post' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/{tenant}/api/v1/media/{media_id}' => ['delete' => ['tags' => ['Media'], 'responses' => []]],
            // A prefix alone is still a folder; a path without prefix words stays at the root.
            '/{tenant}/api/user' => ['get' => ['responses' => []]],
            '/api/health' => ['get' => ['responses' => []]],
            // The prefix stops at the first other segment, and a path parameter is not a server variable.
            '/{tenant}/api/admin/v2/reports' => ['get' => ['tags' => ['Reports'], 'responses' => []]],
            '/{org}/api/v1/teams' => ['get' => ['tags' => ['Teams'], 'responses' => []]],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => '']]]]]);

        // Single-endpoint folders collapse to the nearest parent with ≥2 endpoints (or root).
        $this->assertSame([
            [],
            [],
            [],
            ['Tenant', 'V1'],
            [],
            ['Tenant', 'V1'],
            ['Tenant'],
            [],
            ['Tenant'],
            [],
        ], array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints));
    }

    public function test_kept_folders_are_still_split_on_slashes_humanized_and_scoped_by_the_path_prefix(): void
    {
        $plan = $this->map([
            '/a' => ['get' => ['tags' => ['Pos/CartItem', 'Other'], 'responses' => []]],
            '/a2' => ['get' => ['tags' => ['Pos/CartItem'], 'responses' => []]],
            '/b' => ['get' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/b2' => ['get' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/{tenant}/api/v1/media/{media_id}' => ['delete' => ['tags' => ['Media'], 'responses' => []]],
            '/{tenant}/api/v1/media' => ['get' => ['tags' => ['Media'], 'responses' => []]],
            '/{tenant}/api/user' => ['get' => ['responses' => []]],
            '/{tenant}/api/me' => ['get' => ['responses' => []]],
            '/{org}/api/v1/teams' => ['get' => ['tags' => ['Teams'], 'responses' => []]],
            '/{org}/api/v1/teams/{id}' => ['get' => ['tags' => ['Teams'], 'responses' => []]],
            // The landlord and tenant APIs of one controller land in different folders.
            '/{tenant}/api/v1/not-production/update-barcode' => ['post' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/{tenant}/api/v1/not-production/update-code' => ['post' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/api/v1/not-production/update-statement' => ['post' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/api/v1/not-production/update-total' => ['post' => ['tags' => ['NotProduction'], 'responses' => []]],
            // The prefix stops at the first other segment.
            '/{tenant}/api/admin/v2/reports' => ['get' => ['tags' => ['Reports'], 'responses' => []]],
            '/{tenant}/api/admin/v2/reports/{id}' => ['get' => ['tags' => ['Reports'], 'responses' => []]],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => '']]]]]);

        $this->assertSame([
            ['Pos', 'Cart Item'],
            ['Pos', 'Cart Item'],
            ['Not Production'],
            ['Not Production'],
            ['Tenant', 'V1', 'Media'],
            ['Tenant', 'V1', 'Media'],
            ['Tenant'],
            ['Tenant'],
            ['Teams'],
            ['Teams'],
            ['Tenant', 'V1', 'Not Production'],
            ['Tenant', 'V1', 'Not Production'],
            ['V1', 'Not Production'],
            ['V1', 'Not Production'],
            ['Tenant', 'Reports'],
            ['Tenant', 'Reports'],
        ], array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints));
    }

    public function test_a_folder_a_login_area_targets_is_kept_with_one_endpoint(): void
    {
        $plan = (new OpenApiMapper)->map([
            'openapi' => '3.1.0',
            'info' => ['title' => 'T', 'version' => '1'],
            'paths' => [
                '/a' => ['get' => ['tags' => ['Shop/Orders'], 'responses' => []]],
                '/b' => ['get' => ['tags' => ['Shop/Carts'], 'responses' => []]],
            ],
        ], [['Shop', 'Orders']]);

        $this->assertSame([['Shop', 'Orders'], ['Shop']], array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints));
    }

    public function test_two_endpoints_with_same_tag_keep_the_full_path(): void
    {
        $plan = $this->map([
            '/{tenant}/api/v1/items' => ['get' => ['tags' => ['NotProduction'], 'responses' => []]],
            '/{tenant}/api/v1/items/{id}' => ['get' => ['tags' => ['NotProduction'], 'responses' => []]],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => '']]]]]);

        $this->assertSame(
            [['Tenant', 'V1', 'Not Production'], ['Tenant', 'V1', 'Not Production']],
            array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints)
        );
    }

    public function test_sibling_tags_with_one_endpoint_each_collapse_to_scope_folder(): void
    {
        $plan = $this->map([
            '/{tenant}/api/v1/items' => ['get' => ['tags' => ['Items'], 'responses' => []]],
            '/{tenant}/api/v1/orders' => ['get' => ['tags' => ['Orders'], 'responses' => []]],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => '']]]]]);

        $this->assertSame(
            [['Tenant', 'V1'], ['Tenant', 'V1']],
            array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints)
        );
    }

    public function test_lone_endpoint_in_document_lands_at_root(): void
    {
        $plan = $this->map([
            '/api/items' => ['get' => ['tags' => ['Items'], 'responses' => []]],
        ]);

        $this->assertSame([[]], array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints));
    }

    public function test_parent_with_one_endpoint_and_child_with_two_keeps_both_folders(): void
    {
        $plan = $this->map([
            '/{tenant}/api/v1/parent' => ['get' => ['tags' => ['Parent'], 'responses' => []]],
            '/{tenant}/api/v1/parent/child' => ['get' => ['tags' => ['Parent/Child'], 'responses' => []]],
            '/{tenant}/api/v1/parent/child/{id}' => ['get' => ['tags' => ['Parent/Child'], 'responses' => []]],
        ], extra: ['servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => '']]]]]);

        // Parent has 1 direct + 2 descendants = 3, Child has 2 = both kept
        $this->assertSame(
            [['Tenant', 'V1', 'Parent'], ['Tenant', 'V1', 'Parent', 'Child'], ['Tenant', 'V1', 'Parent', 'Child']],
            array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints)
        );
    }

    public function test_an_empty_security_list_means_no_auth(): void
    {
        $plan = $this->map([
            '/open' => ['get' => ['security' => [], 'responses' => []]],
            '/closed' => ['get' => ['responses' => []]],
        ]);

        $this->assertTrue($plan->endpoints[0]->authNone);
        $this->assertFalse($plan->endpoints[1]->authNone);
    }

    public function test_the_hash_covers_the_contract_only(): void
    {
        $operation = fn (array $overrides = []) => [...[
            'summary' => 'Show',
            'operationId' => 'show',
            'tags' => ['A'],
            'x-postboy' => ['order' => 1],
            'parameters' => [
                ['name' => 'id', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']],
                ['name' => 'page', 'in' => 'query', 'schema' => ['type' => 'integer']],
                ['name' => 'X-Trace', 'in' => 'header', 'schema' => ['type' => 'string']],
            ],
            'responses' => $this->ok(['$ref' => '#/components/schemas/Item']),
        ], ...$overrides];
        $item = ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]];
        $hash = fn (array $op, array $schema = []) => $this->map(['/items/{id}' => ['get' => $op]], ['Item' => $schema ?: $item])->endpoints[0]->hash;

        $base = $hash($operation());
        $this->assertSame($base, $hash($operation(['summary' => 'Renamed', 'tags' => ['B'], 'operationId' => 'other', 'x-postboy' => ['order' => 99]])));
        $this->assertSame($base, $hash($operation(['parameters' => array_reverse($operation()['parameters'])])), 'reordering parameters');
        $this->assertSame($base, $hash($operation(['parameters' => array_slice($operation()['parameters'], 0, 2)])), 'header parameters are ignored');
        $this->assertSame($base, $hash($operation(), [...$item, 'x-internal' => true]), 'x-* keys are stripped');
        $enum = ['type' => 'object', 'properties' => ['id' => ['type' => 'integer', 'enum' => [1, 2]]]];
        $this->assertNotSame($hash($operation(), $enum), $hash($operation(), ['type' => 'object', 'properties' => ['id' => [...$enum['properties']['id'], 'x-enum-varnames' => ['Unpaid', 'Paid']]]]), 'enum labels are contract');
        $this->assertNotSame($base, $hash($operation(), ['type' => 'object', 'properties' => ['id' => ['type' => 'string']]]), 'a changed component');
        $this->assertNotSame($base, $hash($operation(['parameters' => [['name' => 'id', 'in' => 'path', 'required' => true]]])), 'a removed query param');
    }

    public function test_hashing_stays_linear_for_components_that_reference_each_other(): void
    {
        // A diamond chain: each component references the next one twice, 2^22 paths to the last.
        $chain = [];
        for ($i = 0; $i < 22; $i++) {
            $next = ['$ref' => '#/components/schemas/C'.($i + 1)];
            $chain["C{$i}"] = ['type' => 'object', 'properties' => ['a' => $next, 'b' => $next]];
        }
        $chain['C22'] = ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]];
        // Ten Resources that all nest each other, as `whenLoaded` relations do.
        $mesh = [];
        foreach (range(0, 9) as $i) {
            $mesh["M{$i}"] = ['type' => 'object', 'properties' => array_combine(
                array_map(fn (int $j) => "m{$j}", range(0, 9)),
                array_map(fn (int $j) => ['$ref' => "#/components/schemas/M{$j}"], range(0, 9)),
            )];
        }
        $paths = [
            '/chain' => ['get' => ['responses' => $this->ok(['$ref' => '#/components/schemas/C0'])]],
            '/mesh' => ['get' => ['responses' => $this->ok(['$ref' => '#/components/schemas/M0'])]],
        ];

        $plan = $this->map($paths, [...$chain, ...$mesh]);
        $this->assertCount(33, $plan->resources);

        $changed = $chain;
        $changed['C22']['properties']['id']['type'] = 'string';
        $this->assertNotSame($plan->endpoints[0]->hash, $this->map($paths, [...$changed, ...$mesh])->endpoints[0]->hash, 'a change at the end of the chain');
        $this->assertSame($plan->endpoints[1]->hash, $this->map($paths, [...$changed, ...$mesh])->endpoints[1]->hash, 'an unrelated component');
    }

    public function test_a_recursive_schema_terminates_and_its_self_link_is_dropped(): void
    {
        $plan = $this->map(
            ['/categories' => ['get' => ['responses' => $this->ok(['type' => 'array', 'items' => ['$ref' => '#/components/schemas/Category']])]]],
            ['Category' => ['type' => 'object', 'properties' => [
                'name' => ['type' => 'string'],
                'children' => ['type' => 'array', 'items' => ['$ref' => '#/components/schemas/Category']],
            ]]],
        );

        $this->assertSame('schema:Category', $plan->endpoints[0]->responseResourceKey);
        $children = $this->field($this->resource($plan, 'schema:Category')->fields, 'children');
        $this->assertSame('array', $children->type);
        $this->assertNull($children->resourceKey);
        $this->assertSame('self-reference', $children->description);
    }

    public function test_a_description_longer_than_the_field_editors_accept_is_cut_to_fit(): void
    {
        $plan = $this->map(
            ['/notes' => ['get' => ['responses' => $this->ok(['$ref' => '#/components/schemas/Note'])]]],
            ['Note' => ['type' => 'object', 'properties' => [
                'body' => ['type' => 'string', 'format' => 'markdown', 'description' => str_repeat('é', 10010)],
                'title' => ['type' => 'string', 'description' => str_repeat('a', 9990), 'maxLength' => 255],
            ]]],
        );

        $fields = $this->resource($plan, 'schema:Note')->fields;
        $body = (string) $this->field($fields, 'body')->description;
        $this->assertSame(FieldDTO::DESCRIPTION_MAX, mb_strlen($body));
        $this->assertStringEndsWith('é…', $body, 'cut by characters, not bytes');
        $this->assertSame(str_repeat('a', 9990).' · max 255', $this->field($fields, 'title')->description, 'exactly at the cap is kept whole');
    }

    public function test_only_components_reachable_from_a_2xx_response_become_resources(): void
    {
        $plan = $this->map(
            ['/orders' => ['post' => [
                'requestBody' => ['content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/StoreOrderRequest']]]],
                'responses' => [
                    '201' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/Order']]]],
                    '422' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/Error']]]],
                ],
            ]]],
            [
                'Order' => ['type' => 'object', 'properties' => ['customer' => ['$ref' => '#/components/schemas/App.Http.Resources.Customer']]],
                'App.Http.Resources.Customer' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
                'StoreOrderRequest' => ['type' => 'object', 'properties' => [
                    'customer' => ['$ref' => '#/components/schemas/App.Http.Resources.Customer'],
                    'address' => ['$ref' => '#/components/schemas/AddressRequest'],
                ], 'required' => ['customer']],
                'AddressRequest' => ['type' => 'object', 'properties' => ['city' => ['type' => 'string']]],
                'Error' => ['type' => 'object', 'properties' => ['message' => ['type' => 'string']]],
            ],
        );

        $this->assertSame(['schema:Order', 'schema:App.Http.Resources.Customer'], array_map(fn (PlannedResource $r) => $r->sourceKey, $plan->resources));
        $customer = $this->resource($plan, 'schema:App.Http.Resources.Customer');
        $this->assertSame('Customer', $customer->name);
        $this->assertSame('App.Http.Resources.Customer', $customer->fallbackName);

        $endpoint = $plan->endpoints[0];
        $this->assertSame('schema:Order', $endpoint->responseResourceKey);
        $this->assertSame('schema:App.Http.Resources.Customer', $this->field($endpoint->requestFields, 'customer')->resourceKey, 'a request field links to a Resource');
        $address = $this->field($endpoint->requestFields, 'address');
        $this->assertSame('object', $address->type);
        $this->assertNull($address->resourceKey, 'a FormRequest component stays inline');
        $this->assertTrue($this->field($endpoint->requestFields, 'customer')->required);
    }

    public function test_scramble_data_wrappers_any_of_fillers_and_flattened_all_of(): void
    {
        $plan = $this->map(
            ['/cart' => ['get' => ['summary' => 'Show cart', 'responses' => $this->ok([
                'type' => 'object',
                'properties' => [
                    'data' => ['allOf' => [['$ref' => '#/components/schemas/Cart'], ['required' => ['id']]]],
                    'meta' => ['anyOf' => [['type' => 'object'], ['$ref' => '#/components/schemas/Meta'], ['type' => 'null']]],
                    'code' => ['oneOf' => [['type' => 'integer'], ['type' => 'string']]],
                ],
            ])]]],
            [
                'Cart' => ['allOf' => [
                    ['$ref' => '#/components/schemas/Base'],
                    ['type' => 'object', 'properties' => ['total' => ['type' => 'number', 'minimum' => 0]]],
                ]],
                'Base' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']], 'required' => ['id']],
                'Meta' => ['type' => 'object', 'properties' => ['page' => ['type' => 'integer']]],
            ],
        );

        // `data` is the Cart; `meta` and `code` sit beside it, so they are the endpoint's own fields.
        $endpoint = $plan->endpoints[0];
        $this->assertNull($endpoint->inlineResponse);
        $this->assertSame(['schema:Cart', 'single', true], [$endpoint->responseResourceKey, $endpoint->responseShape, $endpoint->responseWrapped]);
        $meta = $this->field($endpoint->responseFields, 'meta');
        $this->assertSame('schema:Meta', $meta->resourceKey);
        $this->assertTrue($meta->nullable);
        $code = $this->field($endpoint->responseFields, 'code');
        $this->assertSame('integer', $code->type);
        $this->assertSame('or: string', $code->description);

        $cart = $this->resource($plan, 'schema:Cart');
        $this->assertSame(['id', 'total'], array_map(fn (PlannedField $f) => $f->name, $cart->fields));
        $this->assertTrue($this->field($cart->fields, 'id')->required);
        $this->assertSame('min 0', $this->field($cart->fields, 'total')->description);
    }

    public function test_untyped_and_scalar_responses_link_no_resource(): void
    {
        $plan = $this->map([
            '/a' => ['get' => ['responses' => $this->ok(['type' => 'object'])]],
            '/b' => ['get' => ['responses' => $this->ok(['type' => 'array', 'items' => ['type' => 'string']])]],
            '/c' => ['delete' => ['responses' => ['204' => ['description' => '']]]],
        ]);

        foreach ($plan->endpoints as $endpoint) {
            $this->assertNull($endpoint->responseResourceKey);
            $this->assertNull($endpoint->inlineResponse);
        }
        $this->assertSame([], $plan->resources);
    }

    public function test_fields_carry_types_constraints_and_examples(): void
    {
        $plan = $this->map(['/users' => ['post' => [
            'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                'email' => ['type' => 'string', 'format' => 'email', 'maxLength' => 255, 'description' => 'Login email', 'example' => 'a@b.test'],
                'born_on' => ['type' => ['string', 'null'], 'format' => 'date'],
                'role' => ['type' => 'string', 'enum' => ['admin', 'staff', null]],
                'age' => ['type' => 'integer', 'default' => 18],
                'mixed' => ['type' => ['integer', 'string']],
                'anything' => [],
            ]]]]],
            'responses' => [],
        ]]]);

        $fields = $plan->endpoints[0]->requestFields;
        $email = $this->field($fields, 'email');
        $this->assertSame(['string', 'Login email · format: email · max 255', 'a@b.test'], [$email->type, $email->description, $email->example]);
        $this->assertTrue($this->field($fields, 'born_on')->nullable);
        $role = $this->field($fields, 'role');
        $this->assertSame(['enum', ['admin', 'staff'], true], [$role->type, $role->enumValues, $role->nullable]);
        $this->assertSame('18', $this->field($fields, 'age')->defaultValue);
        $this->assertSame(['integer', 'or: string'], [$this->field($fields, 'mixed')->type, $this->field($fields, 'mixed')->description]);
        $this->assertSame(['string', 'any type'], [$this->field($fields, 'anything')->type, $this->field($fields, 'anything')->description]);

        $this->assertSame('form', $plan->endpoints[0]->bodyMode);
        $this->assertSame(
            ['email' => 'a@b.test', 'born_on' => '2026-01-15', 'role' => 'admin', 'age' => 18, 'mixed' => 1, 'anything' => 'Sample text'],
            json_decode((string) $plan->endpoints[0]->body, true),
        );
        $this->assertStringContainsString("\n  \"email\"", (string) $plan->endpoints[0]->body, 'two-space indentation');
    }

    public function test_a_generated_sample_is_stored_only_where_the_document_gives_no_example_or_default(): void
    {
        $paths = ['/users' => ['post' => [
            'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                'email' => ['type' => 'string', 'format' => 'email'],
                'nickname' => ['type' => 'string', 'example' => 'jd'],
                'age' => ['type' => 'integer', 'default' => 18],
                'role' => ['type' => 'string', 'enum' => ['admin', 'staff']],
                'tags' => ['type' => 'array', 'items' => ['type' => 'string']],
                'amount' => ['type' => 'number', 'minimum' => 20],
            ]]]]],
            'responses' => [],
        ]]];
        $plan = $this->map($paths);

        $fields = $plan->endpoints[0]->requestFields;
        $this->assertSame(
            ['email' => 'user@example.com', 'nickname' => null, 'age' => null, 'role' => null, 'tags' => null, 'amount' => '20'],
            array_combine(array_map(fn (PlannedField $f) => $f->name, $fields), array_map(fn (PlannedField $f) => $f->sampleValue, $fields)),
        );
        // The body seeds the team layer on create from an example or default only; the sample feeds the plain body and the examples.
        $this->assertSame(['nickname' => 'jd', 'age' => 18], json_decode((string) $plan->endpoints[0]->seededBody, true));
        $this->assertSame('user@example.com', json_decode((string) $plan->endpoints[0]->body, true)['email']);

        $again = $this->map($paths);
        $samples = fn (ImportPlan $p) => array_map(fn (PlannedField $f) => [$f->name, $f->sampleValue, $f->sample], $p->endpoints[0]->requestFields);
        $this->assertSame($samples($plan), $samples($again), 'the same document gives the same sample');
        $this->assertSame($plan->endpoints[0]->body, $again->endpoints[0]->body);
    }

    public function test_a_request_id_sample_is_a_variable_and_a_resource_id_is_not(): void
    {
        $plan = $this->map(['/orders' => ['post' => [
            'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                'customer_id' => ['type' => 'integer'],
                'note' => ['type' => 'string'],
            ]]]]],
            'responses' => $this->ok(['$ref' => '#/components/schemas/OrderResource']),
        ]]], [
            'OrderResource' => ['type' => 'object', 'properties' => [
                'id' => ['type' => 'integer'],
                'customer_id' => ['type' => 'integer'],
            ], 'required' => ['id']],
        ]);

        $endpoint = $plan->endpoints[0];
        $request = array_combine(array_map(fn (PlannedField $f) => $f->name, $endpoint->requestFields), $endpoint->requestFields);
        $this->assertSame('{{customer_id}}', $request['customer_id']->sampleValue);
        // The plain body sends the variable as text, resolved on Send.
        $this->assertSame(['customer_id' => '{{customer_id}}', 'note' => 'Sample note'], json_decode((string) $endpoint->body, true));

        // The linked response Resource keeps `1`: a variable in a response example would be false.
        $resource = array_combine(array_map(fn (PlannedField $f) => $f->name, $plan->resources[0]->fields), $plan->resources[0]->fields);
        $this->assertSame('1', $resource['customer_id']->sampleValue);
        $this->assertSame('1', $resource['id']->sampleValue);
    }

    public function test_a_multipart_body_becomes_form_rows_and_file_fields_are_strings(): void
    {
        $plan = $this->map(['/media' => ['post' => [
            'requestBody' => ['content' => ['multipart/form-data' => ['schema' => ['type' => 'object', 'properties' => [
                'file' => ['type' => 'string', 'format' => 'binary'],
                'caption' => ['type' => 'string', 'example' => 'Receipt'],
            ]]]]],
            'responses' => [],
        ]]]);

        $endpoint = $plan->endpoints[0];
        $this->assertSame('form', $endpoint->bodyMode);
        $this->assertSame(['file' => '', 'caption' => 'Receipt'], json_decode((string) $endpoint->body, true));
        $file = $this->field($endpoint->requestFields, 'file');
        $this->assertSame(['string', 'file'], [$file->type, $file->description]);
    }

    public function test_query_params_take_example_then_default_and_are_enabled_when_required(): void
    {
        $plan = $this->map(['/items' => ['parameters' => [['name' => 'page', 'in' => 'query', 'schema' => ['type' => 'integer', 'default' => 1]]], 'get' => [
            'parameters' => [
                ['name' => 'status', 'in' => 'query', 'required' => true, 'example' => 'open', 'schema' => ['type' => 'string']],
                ['$ref' => '#/components/parameters/Search'],
            ],
            'responses' => [],
        ]]], extra: ['components' => ['schemas' => [], 'parameters' => ['Search' => ['name' => 'q', 'in' => 'query', 'schema' => ['type' => 'string']]]]]);

        $this->assertSame([
            ['key' => 'page', 'value' => '1', 'enabled' => false],
            ['key' => 'status', 'value' => 'open', 'enabled' => true],
            ['key' => 'q', 'value' => '', 'enabled' => false],
        ], $plan->endpoints[0]->queryParams);
    }

    public function test_query_params_keep_their_description_type_required_flag_and_allowed_values(): void
    {
        $plan = $this->map(['/items' => ['get' => [
            'parameters' => [
                ['name' => 'status', 'in' => 'query', 'required' => true, 'description' => 'Filter by status', 'example' => 'paid', 'schema' => [
                    'type' => 'string', 'enum' => ['pending', 'paid'], 'x-enum-descriptions' => ['Waiting', 'Paid in full'],
                ]],
                ['name' => 'types[]', 'in' => 'query', 'schema' => ['type' => 'array', 'items' => ['$ref' => '#/components/schemas/Kind']]],
                ['name' => 'since', 'in' => 'query', 'schema' => ['type' => 'string', 'format' => 'date']],
                ['name' => 'id', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']],
            ],
            'responses' => [],
        ]]], ['Kind' => ['type' => 'integer', 'enum' => [1, null, 2], 'x-enum-varnames' => ['Drug', 'None', 'Device']]]);

        $this->assertSame([
            ['key' => 'status', 'description' => 'Filter by status', 'type' => 'enum', 'required' => true, 'enum_values' => ['pending', 'paid'], 'enum_labels' => ['Waiting', 'Paid in full'], 'example' => 'paid', 'default_value' => null, 'sample' => null],
            // A list picks from its items' allowed values; a `null` entry is dropped with its label.
            ['key' => 'types[]', 'description' => null, 'type' => 'array', 'required' => false, 'enum_values' => ['1', '2'], 'enum_labels' => ['Drug', 'Device'], 'example' => null, 'default_value' => null, 'sample' => null],
            // Constraints with no column of their own read as the description, like a request field's.
            ['key' => 'since', 'description' => 'format: date', 'type' => 'string', 'required' => false, 'enum_values' => null, 'enum_labels' => null, 'example' => null, 'default_value' => null, 'sample' => '2026-01-15'],
        ], $plan->endpoints[0]->queryParamDocs);
    }

    public function test_a_one_of_of_const_and_title_branches_is_an_enum_labelled_by_the_titles(): void
    {
        $plan = $this->map(['/orders' => ['post' => [
            'parameters' => [['name' => 'status', 'in' => 'query', 'schema' => ['$ref' => '#/components/schemas/OrderStatus']]],
            'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                'status' => ['$ref' => '#/components/schemas/OrderStatus'],
                'priority' => ['oneOf' => [
                    ['const' => 1, 'title' => 'Low'],
                    ['const' => 2],
                    ['const' => 3, 'description' => 'Urgent'],
                    ['type' => 'null'],
                ]],
                'kind' => ['oneOf' => [['const' => 'a'], ['const' => 'b']]],
                'mixed' => ['oneOf' => [['const' => 'a', 'title' => 'A'], ['type' => 'string']]],
            ]]]]],
            'responses' => [],
        ]]], ['OrderStatus' => ['oneOf' => [
            ['const' => 1, 'title' => 'Pending'],
            ['const' => 2, 'title' => 'Confirmed'],
        ]]]);

        $fields = $plan->endpoints[0]->requestFields;
        $status = $this->field($fields, 'status');
        $this->assertSame(['enum', ['1', '2'], ['Pending', 'Confirmed'], false], [$status->type, $status->enumValues, $status->enumLabels, $status->nullable]);
        $this->assertNull($status->resourceKey, 'a labelled enum is not a link to a Resource');

        $priority = $this->field($fields, 'priority');
        $this->assertSame(['enum', ['1', '2', '3'], ['Low', null, 'Urgent'], true], [$priority->type, $priority->enumValues, $priority->enumLabels, $priority->nullable]);

        $kind = $this->field($fields, 'kind');
        $this->assertSame(['enum', ['a', 'b'], null], [$kind->type, $kind->enumValues, $kind->enumLabels], 'no titles means the bare values');

        $this->assertNotSame('enum', $this->field($fields, 'mixed')->type, 'a branch that is not a const keeps the first-branch resolution');

        $this->assertSame(
            ['enum', ['1', '2'], ['Pending', 'Confirmed']],
            [$plan->endpoints[0]->queryParamDocs[0]['type'], $plan->endpoints[0]->queryParamDocs[0]['enum_values'], $plan->endpoints[0]->queryParamDocs[0]['enum_labels']],
        );
    }

    /** The fields of `GET /payments/1`, whose body has these properties. */
    private function responseFieldsOf(array $properties, array $schemas = []): ImportPlan
    {
        return $this->map(['/payments' => ['get' => ['responses' => $this->ok(['$ref' => '#/components/schemas/Payment'])]]], [
            'Payment' => ['type' => 'object', 'properties' => $properties],
            'Card' => ['type' => 'object', 'properties' => ['brand' => ['type' => 'string']], 'required' => ['brand']],
            'Wallet' => ['type' => 'object', 'properties' => [
                'wallet_id' => ['type' => 'string'],
                'balance' => ['type' => ['number', 'string']],
                'owner' => ['$ref' => '#/components/schemas/Owner'],
            ], 'required' => ['wallet_id']],
            'Owner' => ['type' => 'object', 'properties' => ['wallet' => ['$ref' => '#/components/schemas/Wallet']]],
            ...$schemas,
        ]);
    }

    public function test_the_other_branches_of_a_response_field_are_kept_as_alternatives(): void
    {
        $plan = $this->responseFieldsOf([
            'method' => ['oneOf' => [['$ref' => '#/components/schemas/Card'], ['$ref' => '#/components/schemas/Wallet'], ['type' => 'null']]],
            'code' => ['type' => ['integer', 'string', 'null']],
            'limit' => ['anyOf' => [['type' => 'integer'], ['const' => 'unlimited'], ['type' => ['boolean', 'null']]]],
            'extra' => ['anyOf' => [['type' => 'string'], ['type' => 'object']]],
            'methods' => ['type' => 'array', 'items' => ['oneOf' => [['$ref' => '#/components/schemas/Card'], ['$ref' => '#/components/schemas/Wallet']]]],
        ]);
        $fields = $this->resource($plan, 'schema:Payment')->fields;
        $scalar = fn (string $type, array $more = []) => ['type' => $type, 'nullable' => false, 'enum_values' => null, 'fields' => null, ...$more];

        $wallet = $scalar('object', ['fields' => [
            ['name' => 'wallet_id', 'required' => true, ...$scalar('string')],
            ['name' => 'balance', 'required' => false, ...$scalar('number'), 'alternatives' => [$scalar('string')]],
            // Two levels are kept: the owner's own wallet is any object, so a cycle ends.
            ['name' => 'owner', 'required' => false, ...$scalar('object', ['fields' => [['name' => 'wallet', 'required' => false, ...$scalar('object')]]])],
        ]]);
        $method = $this->field($fields, 'method');
        $this->assertSame(['schema:Card', true, 'or: Wallet'], [$method->resourceKey, $method->nullable, $method->description]);
        $this->assertSame([$wallet], $method->alternatives);
        $this->assertSame([$scalar('string')], $this->field($fields, 'code')->alternatives);
        $this->assertSame([$scalar('enum', ['enum_values' => ['unlimited']]), $scalar('boolean', ['nullable' => true])], $this->field($fields, 'limit')->alternatives);
        $this->assertSame([$scalar('object')], $this->field($fields, 'extra')->alternatives);
        $this->assertSame([[...$wallet, 'items' => true]], $this->field($fields, 'methods')->alternatives);
    }

    public function test_a_list_alternative_keeps_what_its_items_may_be(): void
    {
        $list = fn (array $items) => ['oneOf' => [['type' => 'array', 'items' => ['$ref' => '#/components/schemas/Card']], ['type' => 'array', ...$items]]];
        $plan = $this->responseFieldsOf([
            'names' => $list(['items' => ['type' => 'string']]),
            'mixed' => $list(['items' => ['anyOf' => [['type' => ['integer', 'null']], ['enum' => ['all']], ['$ref' => '#/components/schemas/Card']]]]),
            'untyped' => $list(['items' => ['description' => 'Anything']]),
            'bare' => $list([]),
            'objects' => $list(['items' => ['$ref' => '#/components/schemas/Card']]),
            'tree' => $list(['items' => ['$ref' => '#/components/schemas/Tree']]),
        ], ['Tree' => ['type' => 'array', 'items' => ['$ref' => '#/components/schemas/Tree']]]);
        $fields = $this->resource($plan, 'schema:Payment')->fields;
        $shape = fn (string $type, array $more = []) => ['type' => $type, 'nullable' => false, 'enum_values' => null, 'fields' => null, ...$more];
        $alternatives = fn (string $name) => $this->field($fields, $name)->alternatives;

        $this->assertSame([$shape('array', ['item_shapes' => [$shape('string')]])], $alternatives('names'));
        $this->assertSame([$shape('array', ['item_shapes' => [
            $shape('integer', ['nullable' => true]), $shape('enum', ['enum_values' => ['all']]), $shape('object'),
        ]])], $alternatives('mixed'));
        $this->assertSame([$shape('array')], $alternatives('untyped'));
        $this->assertSame([$shape('array')], $alternatives('bare'));
        $this->assertSame([$shape('array', ['fields' => [['name' => 'brand', 'required' => true, ...$shape('string')]]])], $alternatives('objects'));
        $this->assertSame([$shape('array', ['item_shapes' => [$shape('array')]])], $alternatives('tree'));
    }

    public function test_a_field_with_one_shape_has_no_alternatives_and_keeps_its_stored_form(): void
    {
        $plan = $this->responseFieldsOf([
            'plain' => ['type' => 'string'],
            'maybe' => ['anyOf' => [['type' => 'object'], ['$ref' => '#/components/schemas/Card'], ['type' => 'null']]],
            'contact' => ['type' => 'string', 'anyOf' => [['format' => 'email'], ['format' => 'uri']]],
            'state' => ['oneOf' => [['const' => 'a'], ['const' => 'b']]],
        ]);

        foreach ($this->resource($plan, 'schema:Payment')->fields as $field) {
            $this->assertNull($field->alternatives, $field->name);
        }
        // Its key would change the hash of every Resource, so the next push would rewrite them all.
        foreach ($plan->contract()['resources']['schema:Payment']['fields'] as $stored) {
            $this->assertArrayNotHasKey('alternatives', $stored);
        }
    }

    public function test_a_component_that_is_a_branch_of_itself_ends(): void
    {
        $plan = $this->responseFieldsOf(
            ['node' => ['oneOf' => [['type' => 'string'], ['$ref' => '#/components/schemas/Node']]]],
            ['Node' => ['oneOf' => [['$ref' => '#/components/schemas/Card'], ['$ref' => '#/components/schemas/Node']]]],
        );

        $this->assertSame('object', $this->field($this->resource($plan, 'schema:Payment')->fields, 'node')->alternatives[0]['type'] ?? null);
    }
}
