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

    public function test_keys_normalize_parameters_and_server_variables_become_project_variables(): void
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

        $this->assertSame([
            ['Pos', 'Cart Item'],
            ['Not Production'],
            [],
            ['Tenant', 'V1', 'Not Production'],
            ['V1', 'Not Production'],
            ['Tenant', 'V1', 'Media'],
            ['Tenant'],
            [],
            ['Tenant', 'Reports'],
            ['Teams'],
        ], array_map(fn (PlannedEndpoint $e) => $e->folderPath, $plan->endpoints));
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

        $inline = $plan->endpoints[0]->inlineResponse;
        $this->assertNotNull($inline);
        $this->assertSame('response:GET /cart', $inline->sourceKey);
        $this->assertSame('Cart Response', $inline->name);
        $this->assertSame('schema:Cart', $this->field($inline->fields, 'data')->resourceKey);
        $meta = $this->field($inline->fields, 'meta');
        $this->assertSame('schema:Meta', $meta->resourceKey);
        $this->assertTrue($meta->nullable);
        $code = $this->field($inline->fields, 'code');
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

        $this->assertSame('raw', $plan->endpoints[0]->bodyMode);
        $this->assertSame(
            ['email' => 'a@b.test', 'born_on' => '', 'role' => 'admin', 'age' => 18, 'mixed' => 0, 'anything' => ''],
            json_decode((string) $plan->endpoints[0]->body, true),
        );
        $this->assertStringContainsString("\n  \"email\"", (string) $plan->endpoints[0]->body, 'two-space indentation');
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
}
