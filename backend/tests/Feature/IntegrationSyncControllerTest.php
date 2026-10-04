<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Field;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectVariable;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

// PUT /api/integrations/{key}/sync — the Source Sync push (ADR 027 §3–§5, ADR 028). It has no
// Sanctum user: the 401 tier is a missing/wrong token, and "cross-tenant" is a valid token for one
// integration sent with another's key, which gets the same 401 (ADR 027 §5), not a 404.
class IntegrationSyncControllerTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'pbi_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private Project $project;

    private ProjectIntegration $integration;

    protected function setUp(): void
    {
        parent::setUp();

        $owner = User::factory()->create();
        $this->project = $this->createOwnedProject($owner);
        $this->integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', self::TOKEN),
            'created_by' => $owner->id,
        ]);
    }

    private function push(array $body, string $key = 'rx', ?string $token = self::TOKEN): TestResponse
    {
        $headers = $token === null ? [] : ['Authorization' => 'Bearer '.$token];

        return $this->putJson("/api/integrations/{$key}/sync", $body, $headers);
    }

    private function spec(array $paths = [], array $schemas = [], array $extra = []): array
    {
        return [
            'openapi' => '3.1.0',
            'info' => ['title' => 'RX', 'version' => '1.0.0'],
            'servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => 'acme']]]],
            'paths' => $paths ?: $this->paths(),
            'components' => ['schemas' => $schemas ?: $this->schemas()],
            ...$extra,
        ];
    }

    private function paths(): array
    {
        return [
            '/{tenant}/api/v1/customers/{customer}' => [
                'get' => [
                    'operationId' => 'customers.show',
                    'tags' => ['Pos/Customers'],
                    'parameters' => [
                        ['name' => 'customer', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']],
                        ['name' => 'include', 'in' => 'query', 'schema' => ['type' => 'string', 'default' => 'wallet']],
                    ],
                    'responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
                        'type' => 'object',
                        'properties' => ['data' => ['allOf' => [['$ref' => '#/components/schemas/CustomerResource'], ['required' => ['id']]]]],
                        'required' => ['data'],
                    ]]]]],
                ],
            ],
            '/{tenant}/api/v1/customers' => [
                'post' => [
                    'summary' => 'Create customer',
                    'description' => 'Creates a customer.',
                    'tags' => ['Pos/Customers'],
                    'requestBody' => ['content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/CreateCustomerRequest']]]],
                    'responses' => ['201' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/CustomerResource']]]]],
                ],
            ],
            '/api/health' => [
                'get' => ['summary' => 'Health', 'security' => [], 'responses' => ['204' => ['description' => '']]],
            ],
        ];
    }

    private function schemas(): array
    {
        return [
            'CustomerResource' => [
                'type' => 'object',
                'properties' => [
                    'id' => ['type' => 'integer'],
                    'name' => ['type' => 'string', 'maxLength' => 255, 'description' => 'Full name'],
                    'born_on' => ['type' => ['string', 'null'], 'format' => 'date'],
                    'address' => ['anyOf' => [['type' => 'object'], ['$ref' => '#/components/schemas/AddressResource']]],
                    'referrer' => ['$ref' => '#/components/schemas/CustomerResource'],
                ],
                'required' => ['id', 'name'],
            ],
            'AddressResource' => ['type' => 'object', 'properties' => ['city' => ['type' => 'string']]],
            'CreateCustomerRequest' => [
                'type' => 'object',
                'properties' => ['name' => ['type' => 'string', 'example' => 'Jane'], 'age' => ['type' => 'integer']],
                'required' => ['name'],
            ],
            'UnusedResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
        ];
    }

    private function endpoint(string $key): Endpoint
    {
        return Endpoint::where('project_id', $this->project->id)->where('source_key', $key)->firstOrFail();
    }

    private function resource(string $sourceKey): Resource
    {
        return Resource::where('project_id', $this->project->id)->where('source_key', $sourceKey)->firstOrFail();
    }

    private function fieldOf(Resource|RequestDTO $owner, string $name): Field
    {
        return $owner->fields()->where('name', $name)->firstOrFail();
    }

    // -------------------------------------------------------------------------
    // 2xx
    // -------------------------------------------------------------------------

    public function test_a_push_imports_endpoints_folders_resources_and_request_dtos(): void
    {
        $response = $this->push(['source' => ['sha' => 'abc123', 'generator' => 'dedoc/scramble'], 'spec' => $this->spec()]);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.environment', null)
            ->assertJsonPath('data.summary', ['added' => 3, 'changed' => 0, 'removed' => 0, 'unchanged' => 0])
            ->assertJsonPath('data.changes.0', ['key' => 'GET /{}/api/v1/customers/{}', 'change' => 'added', 'name' => 'Show customer'])
            ->assertJsonPath('data.warnings', []);

        $tenant = Folder::where('project_id', $this->project->id)->where('name', 'Tenant')->whereNull('parent_id')->firstOrFail();
        $v1 = Folder::where('parent_id', $tenant->id)->where('name', 'V1')->firstOrFail();
        $pos = Folder::where('parent_id', $v1->id)->where('name', 'Pos')->firstOrFail();
        $customers = Folder::where('parent_id', $pos->id)->where('name', 'Customers')->firstOrFail();

        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $this->assertSame('/{{tenant}}/api/v1/customers/:customer', $show->path);
        $this->assertSame(['customer' => ''], $show->path_params);
        $this->assertSame([['key' => 'include', 'value' => 'wallet', 'enabled' => false]], $show->query_params);
        $this->assertSame($customers->id, $show->folder_id);
        $this->assertSame('inherit', $show->auth_type->value);
        $this->assertSame(0, $show->order);

        // A `{data: Resource}` envelope links the bare Resource and says so on the endpoint (ADR 030).
        $customerResource = $this->resource('schema:CustomerResource');
        $this->assertSame($customerResource->id, $show->resource_id);
        $this->assertSame(['single', true], [$show->response_shape->value, $show->response_wrapped]);
        $this->assertFalse(Resource::where('source_key', 'like', 'response:%')->exists());
        $this->assertSame(0, $show->responseFields()->count());

        $store = $this->endpoint('POST /{}/api/v1/customers');
        $this->assertSame(['Create customer', 'Creates a customer.', 1], [$store->name, $store->description, $store->order]);
        $this->assertSame($customerResource->id, $store->resource_id);
        $this->assertSame(['single', false], [$store->response_shape->value, $store->response_wrapped]);
        $this->assertSame('raw', $store->body_mode);
        $this->assertSame(['name' => 'Jane', 'age' => 0], json_decode((string) $store->body, true));
        $dto = RequestDTO::where('endpoint_id', $store->id)->firstOrFail();
        $this->assertTrue($this->fieldOf($dto, 'name')->required);
        $this->assertSame('Jane', $this->fieldOf($dto, 'name')->example);
        $this->assertSame('integer', $this->fieldOf($dto, 'age')->type->value);

        $health = $this->endpoint('GET /api/health');
        $this->assertSame(['none', null, null], [$health->auth_type->value, $health->folder_id, $health->resource_id]);
        $this->assertFalse(RequestDTO::where('endpoint_id', $health->id)->exists());

        // Resource fields: constraints in the description, anyOf filler skipped, no self link.
        $this->assertSame('Full name · max 255', $this->fieldOf($customerResource, 'name')->description);
        $bornOn = $this->fieldOf($customerResource, 'born_on');
        $this->assertSame([true, 'format: date'], [$bornOn->nullable, $bornOn->description]);
        $this->assertSame($this->resource('schema:AddressResource')->id, $this->fieldOf($customerResource, 'address')->resource_id);
        $referrer = $this->fieldOf($customerResource, 'referrer');
        $this->assertSame([null, 'self-reference'], [$referrer->resource_id, $referrer->description]);

        // Request-only and unreachable components are not Resources.
        $this->assertFalse(Resource::where('source_key', 'schema:CreateCustomerRequest')->exists());
        $this->assertFalse(Resource::where('source_key', 'schema:UnusedResource')->exists());

        $this->assertSame('acme', ProjectVariable::where('project_id', $this->project->id)->where('key', 'tenant')->value('value'));

        $integration = $this->integration->fresh();
        $this->assertSame('applied', $integration->last_status);
        $this->assertSame(['added' => 3, 'changed' => 0, 'removed' => 0, 'unchanged' => 0], $integration->last_summary);
        $this->assertSame(['sha' => 'abc123', 'generator' => 'dedoc/scramble'], $integration->last_source);
        $this->assertNull($integration->last_error);
        $this->assertNotNull($integration->last_synced_at);
    }

    public function test_pushing_the_same_document_again_is_unchanged_and_writes_nothing(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $before = $this->endpoint('POST /{}/api/v1/customers')->updated_at;
        $fieldIds = Field::orderBy('id')->pluck('id')->all();

        $this->travel(5)->minutes();
        $this->push(['spec' => $this->spec(extra: ['info' => ['title' => 'RX', 'version' => '9.9.9']])])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 3])
            ->assertJsonPath('data.changes', []);

        $this->assertEquals($before, $this->endpoint('POST /{}/api/v1/customers')->updated_at);
        $this->assertSame($fieldIds, Field::orderBy('id')->pluck('id')->all());
        $this->assertSame(3, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertSame('unchanged', $this->integration->fresh()->last_status);
    }

    public function test_a_changed_contract_is_rewritten_and_what_people_own_is_kept(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $mine = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Mine']);
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $show->update([
            'name' => 'My customer lookup',
            'folder_id' => $mine->id,
            'body' => '{"mine":true}',
            'path_params' => ['customer' => '42'],
            'query_params' => [['key' => 'include', 'value' => 'orders', 'enabled' => true], ['key' => 'debug', 'value' => '1', 'enabled' => true]],
            'headers' => [['key' => 'X-Mine', 'value' => '1', 'enabled' => true]],
            'request_schema_id' => RequestDTO::where('endpoint_id', $this->endpoint('POST /{}/api/v1/customers')->id)->value('id'),
        ]);
        $nameFieldId = $this->fieldOf($this->resource('schema:CustomerResource'), 'name')->id;

        $paths = $this->paths();
        $paths['/{tenant}/api/v1/customers/{customer}']['get']['parameters'][] = ['name' => 'page', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer', 'default' => 1]];
        $schemas = $this->schemas();
        $schemas['CustomerResource']['properties']['email'] = ['type' => 'string', 'format' => 'email'];
        unset($schemas['CustomerResource']['properties']['born_on']);

        $this->push(['spec' => $this->spec($paths, $schemas)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            // Both customer endpoints use the changed component; the health check doesn't.
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 2, 'removed' => 0, 'unchanged' => 1])
            ->assertJsonPath('data.changes.0', ['key' => 'GET /{}/api/v1/customers/{}', 'change' => 'changed', 'name' => 'My customer lookup']);

        $show->refresh();
        $this->assertSame(['My customer lookup', $mine->id, '{"mine":true}'], [$show->name, $show->folder_id, $show->body]);
        $this->assertSame(['customer' => '42'], $show->path_params);
        $this->assertSame([
            ['key' => 'include', 'value' => 'orders', 'enabled' => true],
            ['key' => 'debug', 'value' => '1', 'enabled' => true],
            ['key' => 'page', 'value' => '1', 'enabled' => true],
        ], $show->query_params);
        $this->assertSame([['key' => 'X-Mine', 'value' => '1', 'enabled' => true]], $show->headers);
        $this->assertNull($show->request_schema_id);

        $customerResource = $this->resource('schema:CustomerResource');
        $this->assertSame($nameFieldId, $this->fieldOf($customerResource, 'name')->id, 'a matched field keeps its id');
        $this->assertSame('format: email', $this->fieldOf($customerResource, 'email')->description);
        $this->assertFalse($customerResource->fields()->where('name', 'born_on')->exists());
    }

    public function test_an_endpoint_whose_folder_was_deleted_goes_back_into_its_folder(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $show->update(['name' => 'My lookup', 'body' => '{"mine":true}']);
        // Deleting a folder re-homes its endpoints to the project root (docs/handbook folders).
        Folder::where('project_id', $this->project->id)->where('name', 'Tenant')->firstOrFail()->delete();
        $this->assertNull($show->fresh()->folder_id);

        $this->push(['spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 2, 'removed' => 0, 'unchanged' => 1])
            ->assertJsonPath('data.changes.0', ['key' => 'GET /{}/api/v1/customers/{}', 'change' => 'changed', 'name' => 'My lookup']);

        $customers = Folder::where('project_id', $this->project->id)->where('name', 'Customers')->firstOrFail();
        $this->assertSame($customers->id, $show->fresh()->folder_id);
        $this->assertSame($customers->id, $store->fresh()->folder_id);
        $this->assertSame(['Tenant', 'V1', 'Pos', 'Customers'], $this->folderChain($customers));
        // Only the folder comes back; what people typed stays, and the siblings keep a clean order.
        $this->assertSame(['My lookup', '{"mine":true}'], [$show->fresh()->name, $show->fresh()->body]);
        $this->assertSame([0, 1], [$show->fresh()->order, $store->fresh()->order]);

        // Placed again, the next push has nothing to do.
        $this->push(['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');
    }

    public function test_an_endpoint_a_person_moved_into_another_folder_stays_there(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $mine = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Mine']);
        $this->endpoint('GET /{}/api/v1/customers/{}')->update(['folder_id' => $mine->id]);

        $this->push(['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');

        $this->assertSame($mine->id, $this->endpoint('GET /{}/api/v1/customers/{}')->folder_id);
    }

    public function test_an_endpoint_the_document_gives_no_folder_stays_at_the_root(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);

        $this->push(['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');

        $this->assertNull($this->endpoint('GET /api/health')->folder_id);
    }

    /** @return list<string> folder names from the root down */
    private function folderChain(Folder $folder): array
    {
        $names = [];
        for ($current = $folder; $current !== null; $current = $current->parent_id !== null ? Folder::find($current->parent_id) : null) {
            array_unshift($names, $current->name);
        }

        return $names;
    }

    public function test_a_paginated_envelope_and_the_keys_beside_data_are_stored_on_the_endpoint_not_as_a_resource(): void
    {
        $paths = fn (array $extra) => ['/api/v1/customers' => ['get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
            'type' => 'object',
            'required' => ['data', 'links', 'meta', ...array_keys($extra)],
            'properties' => [
                'data' => ['type' => 'array', 'items' => ['$ref' => '#/components/schemas/CustomerResource']],
                'links' => ['type' => 'object', 'properties' => ['first' => ['type' => 'string']]],
                'meta' => ['type' => 'object', 'properties' => ['current_page' => ['type' => 'integer']]],
                ...$extra,
            ],
        ]]]]]]]];
        $withTotal = ['cashier_total_sales' => ['type' => 'number', 'description' => 'Total sales']];

        $this->push(['spec' => $this->spec($paths($withTotal))])
            ->assertStatus(200)->assertJsonPath('data.summary.added', 1);

        $customers = $this->endpoint('GET /api/v1/customers');
        $this->assertSame($this->resource('schema:CustomerResource')->id, $customers->resource_id);
        $this->assertSame(['paginated', true], [$customers->response_shape->value, $customers->response_wrapped]);
        $this->assertFalse(Resource::where('source_key', 'like', 'response:%')->exists());
        $extra = $customers->responseFields()->firstOrFail();
        $this->assertSame(['cashier_total_sales', 'number', true, 'Total sales'], [$extra->name, $extra->type->value, $extra->required, $extra->description]);
        $this->assertSame($customers->id, $extra->fieldable_id);

        // The extras are contract: the next change drops them with the document, a person's own extra
        // field included.
        $customers->responseFields()->create(['name' => 'mine', 'type' => 'string']);
        $this->push(['spec' => $this->spec($paths([]))])
            ->assertStatus(200)->assertJsonPath('data.summary.changed', 1);
        $this->assertSame(0, $customers->fresh()->responseFields()->count());
        $this->assertSame('paginated', $customers->fresh()->response_shape->value);
    }

    public function test_removed_operations_are_marked_once_and_cleared_when_they_return(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $paths = $this->paths();
        unset($paths['/api/health']);

        $this->push(['spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 1, 'unchanged' => 2])
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'removed', 'name' => 'Health']]);
        $this->assertNotNull($this->endpoint('GET /api/health')->source_removed_at, 'marked, never deleted');

        $this->push(['spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged')
            ->assertJsonPath('data.summary.removed', 0);

        $this->push(['spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'changed', 'name' => 'Health']]);
        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at);
    }

    public function test_hand_made_rows_are_left_alone(): void
    {
        $manual = Endpoint::factory()->create(['project_id' => $this->project->id, 'method' => 'GET', 'path' => '/api/health', 'name' => 'Mine']);
        $manualResource = Resource::factory()->create(['project_id' => $this->project->id, 'name' => 'AddressResource']);

        $this->push(['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.summary.added', 3);

        $this->assertSame(['Mine', null, null], [$manual->fresh()->name, $manual->fresh()->source_key, $manual->fresh()->source_removed_at]);
        $this->assertNull($manualResource->fresh()->source_key, 'a same-named Resource is not adopted');
        $this->assertSame(2, Resource::where('project_id', $this->project->id)->where('name', 'AddressResource')->count());
    }

    public function test_a_dotted_component_uses_its_short_name_unless_the_project_has_it(): void
    {
        Resource::factory()->create(['project_id' => $this->project->id, 'name' => 'Taken']);
        $paths = ['/a' => ['get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
            'type' => 'object',
            'properties' => [
                'free' => ['$ref' => '#/components/schemas/App.Http.Resources.Free'],
                'taken' => ['$ref' => '#/components/schemas/App.Http.Resources.Taken'],
            ],
        ]]]]]]]];
        $schemas = [
            'App.Http.Resources.Free' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
            'App.Http.Resources.Taken' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
        ];

        $this->push(['spec' => $this->spec($paths, $schemas)])->assertStatus(200);

        $this->assertSame('Free', $this->resource('schema:App.Http.Resources.Free')->name);
        $this->assertSame('App.Http.Resources.Taken', $this->resource('schema:App.Http.Resources.Taken')->name);
    }

    public function test_a_dry_run_reports_the_import_and_keeps_nothing(): void
    {
        $this->push(['dry_run' => true, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.summary', ['added' => 3, 'changed' => 0, 'removed' => 0, 'unchanged' => 0])
            ->assertJsonCount(3, 'data.changes');

        $this->assertSame(0, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertSame(0, Resource::where('project_id', $this->project->id)->count());
        $this->assertSame(0, Folder::where('project_id', $this->project->id)->count());
        $this->assertSame(0, ProjectVariable::where('project_id', $this->project->id)->count());
        $integration = $this->integration->fresh();
        $this->assertNull($integration->last_status);
        $this->assertNull($integration->last_synced_at);
    }

    public function test_a_dry_run_on_an_imported_project_rolls_back_updates_and_removals(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $nameFieldIds = Field::where('name', 'name')->orderBy('id')->pluck('id')->all();
        $paths = $this->paths();
        unset($paths['/api/health']);
        $paths['/{tenant}/api/v1/customers/{customer}']['get']['parameters'][] = ['name' => 'page', 'in' => 'query', 'schema' => ['type' => 'integer']];
        $schemas = $this->schemas();
        unset($schemas['CustomerResource']['properties']['name']);

        $this->push(['dry_run' => true, 'spec' => $this->spec($paths, $schemas)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 2, 'removed' => 1, 'unchanged' => 0]);

        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at);
        $this->assertSame([['key' => 'include', 'value' => 'wallet', 'enabled' => false]], $this->endpoint('GET /{}/api/v1/customers/{}')->query_params);
        $this->assertSame($nameFieldIds, Field::where('name', 'name')->orderBy('id')->pluck('id')->all());
        $this->assertSame('applied', $this->integration->fresh()->last_status, 'a dry run keeps nothing, not even the last push');
    }

    public function test_a_multipart_body_imports_as_form_rows(): void
    {
        $paths = ['/api/media' => ['post' => [
            'summary' => 'Upload media',
            'requestBody' => ['content' => ['multipart/form-data' => ['schema' => ['type' => 'object', 'properties' => [
                'file' => ['type' => 'string', 'format' => 'binary'],
                'caption' => ['type' => 'string', 'example' => 'Receipt'],
            ], 'required' => ['file']]]]],
            'responses' => ['204' => ['description' => '']],
        ]]];

        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);

        $media = $this->endpoint('POST /api/media');
        $this->assertSame('form', $media->body_mode);
        $this->assertSame(['file' => '', 'caption' => 'Receipt'], json_decode((string) $media->body, true));
        $file = $this->fieldOf(RequestDTO::where('endpoint_id', $media->id)->firstOrFail(), 'file');
        $this->assertSame(['string', 'file', true], [$file->type->value, $file->description, $file->required]);
    }

    public function test_the_document_reaches_the_importer_untrimmed(): void
    {
        $schemas = $this->schemas();
        $schemas['CustomerResource']['properties']['status'] = ['type' => 'string', 'enum' => ['', 'active'], 'example' => ''];

        $this->push(['spec' => $this->spec(schemas: $schemas)])->assertStatus(200);

        $status = $this->fieldOf($this->resource('schema:CustomerResource'), 'status');
        $this->assertSame([['', 'active'], false, ''], [$status->enum_values, $status->nullable, $status->example]);
    }

    public function test_an_absolute_server_url_seeds_an_empty_base_url_only(): void
    {
        $servers = ['servers' => [['url' => 'https://{tenant}.example.com/api/', 'variables' => ['tenant' => ['default' => 'acme']]]]];
        ProjectVariable::factory()->create(['project_id' => $this->project->id, 'key' => 'tenant', 'value' => 'mine']);

        $this->push(['spec' => $this->spec(extra: $servers)])->assertStatus(200);
        $this->assertSame('https://{{tenant}}.example.com/api', $this->project->fresh()->base_url);
        $this->assertSame('mine', ProjectVariable::where('project_id', $this->project->id)->where('key', 'tenant')->value('value'), 'never overwritten');

        $this->project->update(['base_url' => 'https://staging.example.com']);
        $this->push(['spec' => $this->spec(extra: $servers)])->assertStatus(200);
        $this->assertSame('https://staging.example.com', $this->project->fresh()->base_url);
    }

    public function test_the_push_only_touches_its_own_project(): void
    {
        $other = Project::factory()->create();
        $otherEndpoint = Endpoint::factory()->create(['project_id' => $other->id, 'method' => 'GET', 'path' => '/api/health']);
        $otherEndpoint->forceFill(['source_key' => 'GET /api/health'])->save();

        $this->push(['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.summary.added', 3);

        $this->assertSame(1, $other->endpoints()->count());
        $this->assertNull($otherEndpoint->fresh()->source_removed_at);
    }

    // -------------------------------------------------------------------------
    // Failure (500)
    // -------------------------------------------------------------------------

    public function test_a_failed_import_rolls_back_and_is_recorded(): void
    {
        // 21 nested tag segments exceed the folder depth limit mid-import.
        $paths = $this->paths();
        $paths['/api/health']['get']['tags'] = [implode('/', array_map(fn (int $i) => "Level{$i}", range(1, 21)))];

        $this->push(['source' => ['sha' => 'bad'], 'spec' => $this->spec($paths)])
            ->assertStatus(500)
            ->assertJsonPath('message', 'The import could not be applied.');

        $this->assertSame(0, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertSame(0, Folder::where('project_id', $this->project->id)->count());
        $integration = $this->integration->fresh();
        $this->assertSame('failed', $integration->last_status);
        $this->assertSame(['sha' => 'bad'], $integration->last_source);
        $this->assertNull($integration->last_summary);
        $this->assertStringStartsWith('ValidationException: ', (string) $integration->last_error);
    }

    // -------------------------------------------------------------------------
    // 401 — unauthenticated, and the cross-tenant tier
    // -------------------------------------------------------------------------

    public function test_a_missing_token_is_rejected(): void
    {
        $this->push(['spec' => $this->spec()], token: null)
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unknown integration or invalid token.');
    }

    public function test_a_wrong_token_is_rejected(): void
    {
        $this->push(['spec' => $this->spec()], token: 'pbi_wrong')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unknown integration or invalid token.');
    }

    public function test_an_unknown_key_gets_the_same_401(): void
    {
        $this->push(['spec' => $this->spec()], key: 'nope')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unknown integration or invalid token.');
    }

    public function test_a_token_for_another_integration_is_rejected_and_writes_nothing(): void
    {
        $otherToken = 'pbi_'.str_repeat('z', 40);
        $other = ProjectIntegration::factory()->create(['key' => 'wms', 'token_hash' => hash('sha256', $otherToken)]);

        $this->push(['spec' => $this->spec()], key: 'rx', token: $otherToken)->assertStatus(401);

        $this->assertSame(0, Endpoint::count());
        $this->assertNull($other->fresh()->last_status);
        $this->assertNull($this->integration->fresh()->last_status);
    }

    public function test_a_sanctum_user_token_is_not_an_integration_token(): void
    {
        $user = User::factory()->create();
        $plain = $user->createToken('device', ['*'], now()->addDay())->plainTextToken;

        $this->push(['spec' => $this->spec()], token: $plain)->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // 422 / 413 / 429
    // -------------------------------------------------------------------------

    public function test_the_body_is_validated(): void
    {
        $this->push([])->assertStatus(422)->assertJsonValidationErrors(['spec']);
        $this->push(['spec' => ['swagger' => '2.0', 'paths' => []]])
            ->assertStatus(422)
            ->assertJsonPath('errors.spec.0', 'The spec must be an OpenAPI 3.x document.');
        $this->push(['spec' => ['openapi' => '3.0.3']])
            ->assertStatus(422)
            ->assertJsonPath('errors.spec.0', 'The spec must have a paths object.');
        $this->push(['spec' => $this->spec(extra: ['x-postboy' => ['schema_version' => 2]])])
            ->assertStatus(422)
            ->assertJsonPath('errors.spec.0', 'Unsupported x-postboy.schema_version; only 1 is supported.');
        $this->push(['environment' => 'production', 'spec' => $this->spec()])
            ->assertStatus(422)
            ->assertJsonPath('errors.environment.0', 'Per-environment sync is not available yet.');
        $this->push(['dry_run' => 'maybe', 'spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors(['dry_run']);
        $this->push(['source' => ['abc123'], 'spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors(['source']);
        $this->push(['source' => ['sha' => ['nested']], 'spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors(['source.sha']);
        $this->push(['spec' => ['openapi' => '3.1.0', 'paths' => ['/a']]])
            ->assertStatus(422)
            ->assertJsonPath('errors.spec.0', 'The spec must have a paths object.');

        $this->assertSame(0, Endpoint::count());
        $this->assertNull($this->integration->fresh()->last_status, 'a rejected body is not a push');
    }

    public function test_a_schema_version_1_marker_and_a_null_environment_are_accepted(): void
    {
        $this->push(['environment' => null, 'spec' => $this->spec(extra: ['x-postboy' => ['schema_version' => 1]])])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied');
    }

    public function test_a_body_over_10_mb_is_rejected(): void
    {
        $spec = $this->spec();
        $spec['info']['description'] = str_repeat('a', 10 * 1024 * 1024);

        $this->push(['spec' => $spec])->assertStatus(413);
        $this->assertSame(0, Endpoint::count());
    }

    public function test_pushes_are_throttled_per_key_and_client(): void
    {
        for ($i = 0; $i < 30; $i++) {
            $this->push([], token: 'pbi_wrong')->assertStatus(401);
        }

        $this->push(['spec' => $this->spec()])->assertStatus(429);
        $this->push(['spec' => $this->spec()], key: 'other', token: 'pbi_wrong')->assertStatus(401);
    }

    public function test_one_client_cannot_get_around_the_throttle_by_varying_the_key(): void
    {
        for ($i = 0; $i < 120; $i++) {
            $this->push([], key: "probe-{$i}", token: 'pbi_wrong')->assertStatus(401);
        }

        $this->push([], key: 'probe-new', token: 'pbi_wrong')->assertStatus(429);
    }
}
