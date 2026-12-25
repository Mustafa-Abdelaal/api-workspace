<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Field;
use App\Models\Folder;
use App\Models\IntegrationContract;
use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\ProjectVariable;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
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

    // REQUEST-WAIT-TIME: the wait belongs to the team, so a push that rewrites the row leaves it alone.
    public function test_a_second_push_keeps_the_wait_time_set_on_an_endpoint(): void
    {
        $paths = $this->paths();
        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);
        $endpoint = Endpoint::where('project_id', $this->project->id)->where('method', 'POST')->sole();
        $endpoint->update(['wait_seconds' => 90]);

        $paths['/{tenant}/api/v1/customers']['post']['description'] = 'Creates one customer.';
        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);

        $endpoint->refresh();
        $this->assertSame('Creates one customer.', $endpoint->description);
        $this->assertSame(90, $endpoint->getAttribute('wait_seconds'));
    }

    public function test_a_push_imports_endpoints_folders_resources_and_request_dtos(): void
    {
        $response = $this->push(['source' => ['sha' => 'abc123', 'generator' => 'dedoc/scramble'], 'spec' => $this->spec()]);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.environment', null)
            ->assertJsonPath('data.summary', ['added' => 3, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0])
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
        $this->assertSame('form', $store->body_mode);
        // Only values the spec gives are seeded (ADR 038 §3): `age` has no example or default, so it
        // isn't written as a `0` placeholder; the Run view shows it as a sample.
        $this->assertSame(['name' => 'Jane'], json_decode((string) $store->body, true));
        $dto = RequestDTO::where('endpoint_id', $store->id)->firstOrFail();
        $this->assertTrue($this->fieldOf($dto, 'name')->required);
        $this->assertSame('Jane', $this->fieldOf($dto, 'name')->example);
        $this->assertSame('integer', $this->fieldOf($dto, 'age')->type->value);
        // The generated sample is kept on the field (UX-sync-sample-values): none where the spec has an example.
        $this->assertSame([null, '30'], [$this->fieldOf($dto, 'name')->sample_value, $this->fieldOf($dto, 'age')->sample_value]);
        $owner = User::findOrFail($this->project->created_by);
        $this->actingAs($owner)->getJson("/api/dtos/{$dto->id}/fields")->assertStatus(200)->assertJsonFragment(['name' => 'age', 'sample_value' => '30']);
        // The field API never sets it.
        $this->actingAs($owner)->putJson('/api/fields/'.$this->fieldOf($dto, 'age')->id, ['sample_value' => 'x', 'example' => '7'])->assertStatus(200);
        $this->assertSame('30', $this->fieldOf($dto, 'age')->sample_value);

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
        $this->assertEquals(['added' => 3, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0], $integration->last_summary, 'MySQL stores JSON keys in its own order');
        $this->assertSame(['sha' => 'abc123', 'generator' => 'dedoc/scramble'], $integration->last_source);
        $this->assertNull($integration->last_error);
        $this->assertNotNull($integration->last_synced_at);
    }

    public function test_pushing_the_same_document_again_is_unchanged_and_writes_nothing(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $before = $this->endpoint('POST /{}/api/v1/customers')->updated_at;
        $fieldIds = Field::orderBy('id')->pluck('id')->all();

        $this->travel(5)->minutes();
        $this->push(['override' => false, 'spec' => $this->spec(extra: ['info' => ['title' => 'RX', 'version' => '9.9.9']])])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 3, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', []);

        $this->assertEquals($before, $this->endpoint('POST /{}/api/v1/customers')->updated_at);
        $this->assertSame($fieldIds, Field::orderBy('id')->pluck('id')->all());
        $this->assertSame(3, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertSame('unchanged', $this->integration->fresh()->last_status);
    }

    public function test_a_changed_contract_is_rewritten_and_what_people_own_is_kept(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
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

        $this->push(['override' => false, 'spec' => $this->spec($paths, $schemas)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            // Both customer endpoints use the changed component; the health check doesn't.
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 2, 'removed' => 0, 'unchanged' => 1, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes.0', ['key' => 'GET /{}/api/v1/customers/{}', 'change' => 'changed', 'name' => 'My customer lookup']);

        $show->refresh();
        // Name and folder are the source layer in a project with an integration (ADR 038 §2): every
        // push writes them, override or not. The body is the team layer and stays.
        $customers = Folder::where('project_id', $this->project->id)->where('name', 'Customers')->firstOrFail();
        $this->assertSame(['Show customer', $customers->id, '{"mine":true}'], [$show->name, $show->folder_id, $show->body]);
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

    public function test_by_default_a_push_resets_the_source_layer_and_keeps_the_team_layer(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        // Not `order`: an endpoint filed back into its folder goes last among its siblings.
        $source = ['name', 'description', 'folder_id', 'request_schema_id'];
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $imported = [$show->only($source), $store->only($source)];
        $resourceName = $this->resource('schema:CustomerResource')->name;

        $mine = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Mine']);
        $show->update([
            'name' => 'My customer lookup',
            'description' => 'Mine',
            'folder_id' => $mine->id,
            'auth_type' => 'bearer',
            'auth_config' => ['token' => '{{token}}'],
            'path_params' => ['customer' => '42'],
            'query_params' => [['key' => 'debug', 'value' => '1', 'enabled' => true]],
            'headers' => [['key' => 'X-Mine', 'value' => '1', 'enabled' => true]],
            'request_schema_id' => RequestDTO::where('endpoint_id', $store->id)->value('id'),
        ]);
        $store->update(['body' => '{"mine":true}', 'body_mode' => 'raw']);
        $store->requestDTO->update(['description' => 'Mine']);
        $this->fieldOf($store->requestDTO, 'age')->update(['description' => 'Mine']);
        $store->requestDTO->fields()->create(['name' => 'mine', 'type' => 'string', 'required' => false, 'nullable' => false]);
        $this->resource('schema:CustomerResource')->update(['name' => 'My customers', 'description' => 'Mine']);
        $this->resource('schema:CustomerResource')->fields()->create(['name' => 'note', 'type' => 'string', 'required' => false, 'nullable' => false]);
        $handMade = Endpoint::factory()->create(['project_id' => $this->project->id, 'name' => 'Hand made']);

        // The same document: nothing changed in it, but the source layer of every endpoint it has is
        // reset (ADR 038 §5), and the team layer people wrote is kept (§3).
        $this->push(['spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 3, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', []);

        $this->assertSame($imported, [$show->fresh()->only($source), $store->fresh()->only($source)]);
        $show->refresh();
        $this->assertSame(['bearer', ['token' => '{{token}}']], [$show->auth_type->value, $show->auth_config]);
        $this->assertSame(['customer' => '42'], $show->path_params);
        // The row a person added stays; the documented key they removed comes back with its seeded value.
        $this->assertSame([
            ['key' => 'debug', 'value' => '1', 'enabled' => true],
            ['key' => 'include', 'value' => 'wallet', 'enabled' => false],
        ], $show->query_params);
        $this->assertSame([['key' => 'X-Mine', 'value' => '1', 'enabled' => true]], $show->headers);
        $this->assertSame(['{"mine":true}', 'raw'], [$store->fresh()->body, $store->fresh()->body_mode]);
        $this->assertNull($store->fresh()->requestDTO->description);
        $this->assertNull($this->fieldOf($store->fresh()->requestDTO, 'age')->description);
        $this->assertFalse($store->fresh()->requestDTO->fields()->where('name', 'mine')->exists());
        $customerResource = $this->resource('schema:CustomerResource');
        $this->assertSame([$resourceName, null], [$customerResource->name, $customerResource->description]);
        $this->assertFalse($customerResource->fields()->where('name', 'note')->exists());
        $this->assertSame('Hand made', $handMade->fresh()->name, 'an endpoint the import did not make is left alone');
        $this->assertSame('applied', $this->integration->fresh()->last_status);
    }

    public function test_an_endpoint_whose_folder_was_deleted_goes_back_into_its_folder(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $show->update(['name' => 'My lookup', 'body' => '{"mine":true}']);
        // Deleting a folder re-homes its endpoints to the project root (docs/handbook folders).
        Folder::where('project_id', $this->project->id)->where('name', 'Tenant')->firstOrFail()->delete();
        $this->assertNull($show->fresh()->folder_id);

        $this->push(['override' => false, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            // Folder and name are the source layer (ADR 038 §2): putting them back is written, not a change.
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 3, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', []);

        $customers = Folder::where('project_id', $this->project->id)->where('name', 'Customers')->firstOrFail();
        $this->assertSame($customers->id, $show->fresh()->folder_id);
        $this->assertSame($customers->id, $store->fresh()->folder_id);
        $this->assertSame(['Tenant', 'V1', 'Pos', 'Customers'], $this->folderChain($customers));
        // The folder and the name come back from the document (ADR 038 §2); the body people typed
        // stays, and the siblings keep a clean order.
        $this->assertSame(['Show customer', '{"mine":true}'], [$show->fresh()->name, $show->fresh()->body]);
        $this->assertSame([0, 1], [$show->fresh()->order, $store->fresh()->order]);

        // Placed again, the next push has nothing to do.
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');
    }

    public function test_without_override_a_push_still_puts_back_the_name_description_and_folder(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $mine = Folder::factory()->create(['project_id' => $this->project->id, 'name' => 'Mine']);
        $this->endpoint('GET /{}/api/v1/customers/{}')->update(['folder_id' => $mine->id, 'body' => '{"mine":true}']);
        $this->endpoint('POST /{}/api/v1/customers')->update(['name' => 'My create', 'description' => 'Mine']);

        // The contract hash leaves the description out, so a reworded one is no change in the summary,
        // but it is still written (ADR 038 §2).
        $paths = $this->paths();
        $paths['/{tenant}/api/v1/customers']['post']['description'] = 'Creates a customer and its wallet.';
        $this->push(['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 3, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', []);

        $customers = Folder::where('project_id', $this->project->id)->where('name', 'Customers')->firstOrFail();
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $this->assertSame([$customers->id, '{"mine":true}'], [$show->folder_id, $show->body]);
        $this->assertSame(['Create customer', 'Creates a customer and its wallet.'], [$store->name, $store->description]);

        // Back in line with the document, the next push has nothing to do.
        $this->push(['override' => false, 'spec' => $this->spec($paths)])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');
    }

    public function test_a_query_key_one_environment_dropped_stays_while_another_documents_it(): void
    {
        $this->push(['override' => false, 'environment' => 'staging', 'spec' => $this->spec()])->assertStatus(200);
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])->assertStatus(200);
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $team = [['key' => 'include', 'value' => 'orders', 'enabled' => true]];
        $show->update(['query_params' => $team]);

        // Staging drops `include`; production still documents it, so the team's row and value stay.
        $paths = $this->paths();
        $paths['/{tenant}/api/v1/customers/{customer}']['get']['parameters'] = [
            ['name' => 'customer', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']],
        ];
        $this->push(['override' => false, 'environment' => 'staging', 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.summary.changed', 1);
        $this->assertSame($team, $show->fresh()->query_params);

        // Once production drops it too, the row goes.
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($paths)])->assertStatus(200);
        $this->assertNull($show->fresh()->query_params);
    }

    public function test_a_query_key_the_source_dropped_goes_and_a_row_a_person_added_stays(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $show = $this->endpoint('GET /{}/api/v1/customers/{}');
        $show->update(['query_params' => [
            ['key' => 'include', 'value' => 'orders', 'enabled' => true],
            ['key' => 'debug', 'value' => '1', 'enabled' => true],
        ]]);

        $paths = $this->paths();
        $paths['/{tenant}/api/v1/customers/{customer}']['get']['parameters'] = [
            ['name' => 'customer', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']],
            ['name' => 'fields', 'in' => 'query', 'schema' => ['type' => 'string']],
        ];
        $this->push(['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.summary.changed', 1);

        $this->assertSame([
            ['key' => 'debug', 'value' => '1', 'enabled' => true],
            ['key' => 'fields', 'value' => '', 'enabled' => false],
        ], $show->fresh()->query_params);
    }

    public function test_an_endpoint_the_document_gives_no_folder_stays_at_the_root(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);

        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');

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

    public function test_a_removed_operation_is_deleted_and_comes_back_as_new(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $paths = $this->paths();
        unset($paths['/api/health']);

        // ADR 037 §5: `removed` keeps its meaning, and the deletion is reported on its own.
        $this->push(['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 1, 'unchanged' => 2, 'deleted' => 1, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'removed', 'name' => 'Health']])
            ->assertJsonPath('data.deleted', [['key' => 'GET /api/health', 'name' => 'Health']])
            ->assertJsonPath('data.detached_steps', [])
            ->assertJsonPath('data.refused', null);
        $this->assertFalse(Endpoint::where('project_id', $this->project->id)->where('source_key', 'GET /api/health')->exists());

        $this->push(['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged')
            ->assertJsonPath('data.summary.removed', 0)
            ->assertJsonPath('data.summary.deleted', 0);

        $this->push(['override' => false, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'added', 'name' => 'Health']]);
        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at);
    }

    public function test_rows_still_marked_removed_are_deleted_on_the_next_project_code_push(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        // Marked "Removed from source" by a push before sync deleted (ADR 037 §5); no contract has it.
        $stale = Endpoint::factory()->create([
            'project_id' => $this->project->id, 'method' => 'GET', 'path' => '/api/old', 'name' => 'Old',
            'source_key' => 'GET /api/old', 'source_hash' => str_repeat('0', 64), 'source_removed_at' => now(),
        ]);

        $this->push(['spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.summary.removed', 0)
            ->assertJsonPath('data.deleted', [['key' => 'GET /api/old', 'name' => 'Old']]);
        $this->assertNull($stale->fresh());
    }

    public function test_a_push_never_touches_an_endpoints_saved_extraction_rules(): void
    {
        // ADR 034: extractions exist only in Postboy, so no push resets them, with or without override.
        // assertEquals: a raw model read has MySQL's JSON key order; the API restores contract order.
        $rules = [['json_path' => '$.status', 'variable_key' => 'health', 'scope' => 'env']];
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $this->endpoint('GET /api/health')->update(['chain_rules' => $rules]);

        $this->push(['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'applied');
        $this->assertEquals($rules, $this->endpoint('GET /api/health')->chain_rules, 'override (the default) keeps them');
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $this->assertEquals($rules, $this->endpoint('GET /api/health')->chain_rules, 'override off keeps them');

        // Removed from the document: deleted with its rules (ADR 037 §5); back again, a new row without them.
        $paths = $this->paths();
        unset($paths['/api/health']);
        $this->push(['spec' => $this->spec($paths)])->assertStatus(200)->assertJsonPath('data.summary.deleted', 1);
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $this->assertNull($this->endpoint('GET /api/health')->chain_rules);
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
            ->assertJsonPath('data.summary', ['added' => 3, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0])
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
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 2, 'removed' => 1, 'unchanged' => 0, 'deleted' => 1, 'detached_steps' => 0])
            ->assertJsonPath('data.deleted', [['key' => 'GET /api/health', 'name' => 'Health']]);

        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at, 'the deletion was rolled back');
        $this->assertSame([['key' => 'include', 'value' => 'wallet', 'enabled' => false]], $this->endpoint('GET /{}/api/v1/customers/{}')->query_params);
        $this->assertSame($nameFieldIds, Field::where('name', 'name')->orderBy('id')->pluck('id')->all());
        $this->assertSame('applied', $this->integration->fresh()->last_status, 'a dry run keeps nothing, not even the last push');
    }

    public function test_a_body_without_any_example_or_default_is_created_empty(): void
    {
        $schemas = $this->schemas();
        unset($schemas['CreateCustomerRequest']['properties']['name']['example']);

        $this->push(['spec' => $this->spec([], $schemas)])->assertStatus(200);

        // The fields are still the request DTO; the team layer just has no value yet (ADR 038 §3).
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $this->assertSame(['form', null], [$store->body_mode, $store->body]);
        $this->assertSame(['name', 'age'], $store->requestDTO->fields()->orderBy('created_at')->pluck('name')->all());
    }

    public function test_the_notes_the_team_wrote_survive_every_push(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $fieldNotes = ['body:name' => 'Legal name', 'header:X-Mine' => 'Ours'];
        $store->update(['notes' => 'Call after onboarding.', 'field_notes' => $fieldNotes]);

        // A changed contract, an override (the default) and a push without one never write notes.
        $schemas = $this->schemas();
        $schemas['CreateCustomerRequest']['properties']['email'] = ['type' => 'string'];
        $this->push(['spec' => $this->spec([], $schemas)])->assertStatus(200)->assertJsonPath('data.summary.changed', 1);
        $this->push(['spec' => $this->spec([], $schemas)])->assertStatus(200);
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200);

        $store->refresh();
        $this->assertEquals(['Call after onboarding.', $fieldNotes], [$store->notes, $store->field_notes]);
        // The body people had is the team layer: the field the contract added isn't written into it.
        $this->assertSame(['name' => 'Jane'], json_decode((string) $store->body, true));
    }

    /** @return array<string, EndpointExample> the endpoint's generated examples by name */
    private function generatedExamples(Endpoint $endpoint): array
    {
        return EndpointExample::where('endpoint_id', $endpoint->id)->where('generated', true)->get()->keyBy('name')->all();
    }

    /** A JSON value as plain arrays, so a stored body compares whatever order MySQL keeps its keys in. */
    private function plain(mixed $value): mixed
    {
        return json_decode((string) json_encode($value), true);
    }

    public function test_an_unchanged_push_fills_in_the_samples_an_older_sync_lacks_without_touching_the_team_layer(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $dto = RequestDTO::where('endpoint_id', $store->id)->firstOrFail();
        $dto->fields()->update(['sample_value' => null]);
        $store->update(['body' => '{"name":"Ours","age":7}']);

        // The hash covers only the document, so this push finds the endpoint unchanged and still repairs the samples.
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.summary.changed', 0);

        $this->assertSame('30', $this->fieldOf($dto, 'age')->sample_value);
        $this->assertSame('{"name":"Ours","age":7}', $store->fresh()->body);
    }

    public function test_a_push_generates_from_contract_examples_on_every_endpoint(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);

        // POST: the sample body (example → default → generated sample) and the Resource as it is returned,
        // its links expanded and a self-reference left as its placeholder; plus Laravel's 422.
        $store = $this->generatedExamples($this->endpoint('POST /{}/api/v1/customers'));
        $this->assertSame(['From contract', 'From contract · validation error'], array_keys($store));
        $success = $store['From contract'];
        $this->assertSame(['POST', '/{{tenant}}/api/v1/customers', null, null, 201, 0], [
            $success->request_method, $success->request_url, $success->request_headers, $success->request_query_params, $success->response_status_code, $success->order,
        ]);
        $this->assertEquals(['name' => 'Jane', 'age' => 30], $this->plain($success->request_body));
        $this->assertEquals(['id' => 1, 'name' => 'Sample name', 'born_on' => '2026-01-15', 'address' => ['city' => 'London'], 'referrer' => []], $this->plain($success->response_body));
        $this->assertNull($success->contract_snapshot);
        $validation = $store['From contract · validation error'];
        $this->assertSame([422, 1, '{}'], [$validation->response_status_code, $validation->order, json_encode($validation->request_body)]);
        $this->assertEquals(['message' => 'The name field is required.', 'errors' => ['name' => ['The name field is required.']]], $this->plain($validation->response_body));

        // GET: the Resource under `data`; no request body and no 422 without a request DTO.
        $show = $this->generatedExamples($this->endpoint('GET /{}/api/v1/customers/{}'));
        $this->assertSame(['From contract'], array_keys($show));
        $this->assertSame([200, null], [$show['From contract']->response_status_code, $show['From contract']->request_body]);
        $this->assertSame(['data'], array_keys($this->plain($show['From contract']->response_body)));

        // A response without a body still documents its status.
        $health = $this->generatedExamples($this->endpoint('GET /api/health'))['From contract'];
        $this->assertSame([204, null], [$health->response_status_code, $health->response_body]);

        $owner = User::findOrFail($this->project->created_by);
        $this->actingAs($owner)->getJson("/api/endpoints/{$success->endpoint_id}/examples")
            ->assertStatus(200)
            ->assertJsonPath('data.0.generated', true);
    }

    public function test_generated_examples_follow_the_contract_in_place_and_leave_saved_ones_alone(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $saved = EndpointExample::factory()->create(['endpoint_id' => $store->id, 'name' => 'From contract', 'response_status_code' => 500]);
        $before = $this->generatedExamples($store);

        // An unchanged push, with or without override, rewrites none of them.
        $this->travel(5)->minutes();
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');
        foreach ($this->generatedExamples($store) as $name => $example) {
            $this->assertEquals($before[$name]->updated_at, $example->updated_at, $name);
        }

        // Two more required fields: the same rows are rewritten, so an open example keeps its id.
        $schemas = $this->schemas();
        $schemas['CreateCustomerRequest']['properties']['email'] = ['type' => 'string', 'format' => 'email'];
        $schemas['CreateCustomerRequest']['properties']['phoneNumber'] = ['type' => 'string'];
        $schemas['CreateCustomerRequest']['required'] = ['name', 'email', 'phoneNumber'];
        $this->push(['override' => false, 'spec' => $this->spec([], $schemas)])->assertStatus(200)->assertJsonPath('data.summary.changed', 1);
        $after = $this->generatedExamples($store);
        $this->assertSame([$before['From contract']->id, $before['From contract · validation error']->id], [$after['From contract']->id, $after['From contract · validation error']->id]);
        $this->assertEquals(['name' => 'Jane', 'age' => 30, 'email' => 'user@example.com', 'phoneNumber' => '+15551234567'], $this->plain($after['From contract']->request_body));
        $this->assertSame('The name field is required. (and 2 more errors)', $after['From contract · validation error']->response_body->message);
        $this->assertEquals(['The phone number field is required.'], $after['From contract · validation error']->response_body->errors->phoneNumber);

        // No required field left: the 422 example goes. The saved one with the same name stays as it was.
        $schemas['CreateCustomerRequest']['required'] = [];
        $this->push(['spec' => $this->spec([], $schemas)])->assertStatus(200);
        $this->assertSame(['From contract'], array_keys($this->generatedExamples($store)));
        $this->assertSame([false, 500], [$saved->fresh()->generated, $saved->fresh()->response_status_code]);
    }

    public function test_a_generated_example_someone_edited_is_theirs_and_survives_the_next_push(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $generated = $this->generatedExamples($store)['From contract'];

        // Without the integration it is an ordinary example, so it can be edited, and the edit makes it theirs.
        $this->integration->delete();
        $owner = User::findOrFail($this->project->created_by);
        $this->actingAs($owner)->putJson("/api/examples/{$generated->id}", ['name' => 'Our happy path', 'response_status_code' => 200])
            ->assertStatus(200)
            ->assertJsonPath('data.generated', false);

        ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', self::TOKEN),
            'created_by' => $owner->id,
        ]);
        $this->push(['spec' => $this->spec()])->assertStatus(200);

        $edited = $generated->fresh();
        $this->assertNotNull($edited);
        $this->assertSame(['Our happy path', 200, false], [$edited->name, $edited->response_status_code, $edited->generated]);
        // The push generates a new one beside it.
        $this->assertNotSame($generated->id, $this->generatedExamples($store)['From contract']->id);
    }

    public function test_generated_examples_follow_the_contract_the_row_holds_not_another_environments(): void
    {
        $withEmail = $this->schemas();
        $withEmail['CreateCustomerRequest']['properties']['email'] = ['type' => 'string'];
        $this->push(['override' => false, 'environment' => 'staging', 'spec' => $this->spec()])->assertStatus(200);
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec(schemas: $withEmail)])->assertStatus(200);
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $this->assertEquals(['name' => 'Jane', 'age' => 30, 'email' => 'user@example.com'], $this->plain($this->generatedExamples($store)['From contract']->request_body));

        // Staging's contract is unchanged, so the row keeps development's and so do its examples.
        $this->push(['override' => false, 'environment' => 'staging', 'spec' => $this->spec()])->assertJsonPath('data.status', 'unchanged');
        $this->assertEquals(['name' => 'Jane', 'age' => 30, 'email' => 'user@example.com'], $this->plain($this->generatedExamples($store)['From contract']->request_body));
    }

    public function test_documented_401_403_404_and_422_responses_become_from_contract_examples(): void
    {
        $paths = $this->paths();
        $paths['/{tenant}/api/v1/customers/{customer}']['get']['responses'] += [
            '401' => ['$ref' => '#/components/responses/Unauthenticated'],
            '403' => ['description' => '', 'content' => ['application/json' => ['example' => ['message' => 'Forbidden.']]]],
            '404' => ['description' => '', 'content' => ['application/json' => ['schema' => [
                'allOf' => [['type' => 'object', 'properties' => ['message' => ['type' => 'string']]], ['properties' => ['code' => ['type' => 'integer', 'default' => 44]]]],
            ]]]],
            '500' => ['description' => '', 'content' => ['application/json' => ['example' => ['message' => 'Server Error']]]],
        ];
        $paths['/{tenant}/api/v1/customers']['post']['responses'] += [
            '401' => ['description' => 'No body'],
            '403' => ['description' => 'No body'],
            '422' => ['description' => '', 'content' => ['application/json' => ['examples' => ['taken' => ['value' => [
                'message' => 'The name has already been taken.',
                'errors' => ['name' => ['The name has already been taken.']],
            ]]]]]],
        ];
        $components = ['schemas' => $this->schemas(), 'responses' => ['Unauthenticated' => ['description' => '', 'content' => ['application/json' => ['schema' => [
            'type' => 'object',
            'properties' => ['message' => ['type' => 'string', 'example' => 'Unauthenticated.']],
        ]]]]]];

        $this->push(['spec' => $this->spec($paths, extra: ['components' => $components])])->assertStatus(200)->assertJsonPath('data.summary.added', 3);

        // GET: the 401 from a shared response, the 403 from its own example and the 404 built from its schema,
        // after the success one, sent as it is; only 500 is not read, and there is no request body to fail validation.
        $show = $this->generatedExamples($this->endpoint('GET /{}/api/v1/customers/{}'));
        $this->assertSame(
            ['From contract' => [200, 0], 'From contract · unauthenticated' => [401, 1], 'From contract · forbidden' => [403, 2], 'From contract · not found' => [404, 3]],
            array_map(fn (EndpointExample $example) => [$example->response_status_code, $example->order], $show),
        );
        $unauthenticated = $show['From contract · unauthenticated'];
        $this->assertSame(['GET', '/{{tenant}}/api/v1/customers/:customer', null], [$unauthenticated->request_method, $unauthenticated->request_url, $unauthenticated->request_body]);
        $this->assertEquals(['message' => 'Unauthenticated.'], $this->plain($unauthenticated->response_body));
        $forbidden = $show['From contract · forbidden'];
        $this->assertSame(['GET', '/{{tenant}}/api/v1/customers/:customer', null], [$forbidden->request_method, $forbidden->request_url, $forbidden->request_body]);
        $this->assertEquals(['message' => 'Forbidden.'], $this->plain($forbidden->response_body));
        $this->assertEquals(['message' => '', 'code' => 44], $this->plain($show['From contract · not found']->response_body));

        // POST: the document's own 422 wins over the generated one; a 401 or 403 without a body adds nothing.
        $store = $this->generatedExamples($this->endpoint('POST /{}/api/v1/customers'));
        $this->assertSame(['From contract', 'From contract · validation error'], array_keys($store));
        $this->assertEquals([
            'message' => 'The name has already been taken.',
            'errors' => ['name' => ['The name has already been taken.']],
        ], $this->plain($store['From contract · validation error']->response_body));

        // The error responses are not contract: dropping them changes no endpoint, only takes their examples away.
        $this->push(['override' => false, 'spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.summary.changed', 0);
        $this->assertSame(['From contract'], array_keys($this->generatedExamples($this->endpoint('GET /{}/api/v1/customers/{}'))));
        $this->assertSame('The name field is required.', $this->generatedExamples($this->endpoint('POST /{}/api/v1/customers'))['From contract · validation error']->response_body->message);
    }

    public function test_a_spec_example_wins_and_a_paginated_response_gets_its_envelope(): void
    {
        $paths = ['/api/v1/customers' => [
            'get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
                'type' => 'object',
                'required' => ['data', 'links', 'meta', 'total_sales'],
                'properties' => [
                    'data' => ['type' => 'array', 'items' => ['$ref' => '#/components/schemas/AddressResource']],
                    'links' => ['type' => 'object', 'properties' => ['first' => ['type' => 'string']]],
                    'meta' => ['type' => 'object', 'properties' => ['current_page' => ['type' => 'integer']]],
                    'total_sales' => ['type' => 'number', 'example' => 10.5],
                ],
            ]]]]]],
            'post' => [
                'requestBody' => ['content' => ['application/json' => [
                    'schema' => ['$ref' => '#/components/schemas/CreateCustomerRequest'],
                    'examples' => ['jane' => ['value' => ['name' => 'Jane Doe', 'age' => 41]]],
                ]]],
                'responses' => ['201' => ['description' => '', 'content' => ['application/json' => [
                    'schema' => ['$ref' => '#/components/schemas/AddressResource'],
                    'example' => ['city' => 'Cairo'],
                ]]]],
            ],
        ]];

        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);

        $index = $this->generatedExamples($this->endpoint('GET /api/v1/customers'))['From contract'];
        $this->assertEquals([
            'data' => [['city' => 'London']],
            'links' => ['first' => null, 'last' => null, 'prev' => null, 'next' => null],
            'meta' => ['current_page' => 1, 'from' => 1, 'last_page' => 1, 'links' => [], 'path' => '/api/v1/customers', 'per_page' => 15, 'to' => 1, 'total' => 1],
            'total_sales' => 10.5,
        ], $this->plain($index->response_body));

        $store = $this->generatedExamples($this->endpoint('POST /api/v1/customers'))['From contract'];
        $this->assertEquals(['name' => 'Jane Doe', 'age' => 41], $this->plain($store->request_body));
        $this->assertEquals(['city' => 'Cairo'], $this->plain($store->response_body));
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
        $this->assertSame(['caption' => 'Receipt'], json_decode((string) $media->body, true));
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

    public function test_enum_labels_come_from_the_enum_extensions(): void
    {
        $schemas = $this->schemas();
        $schemas['PaymentStatus'] = [
            'type' => 'integer',
            'enum' => [1, 2, null, 3],
            'x-enum-varnames' => ['Unpaid', 'Paid', 'None', 'Refunded'],
            'x-enum-descriptions' => ['', 'Paid in full', '', null],
        ];
        $schemas['CustomerResource']['properties']['payment'] = ['$ref' => '#/components/schemas/PaymentStatus'];
        $schemas['CustomerResource']['properties']['kind'] = ['type' => 'string', 'enum' => ['a', 'b']];

        $this->push(['spec' => $this->spec(schemas: $schemas)])->assertStatus(200);

        $resource = $this->resource('schema:CustomerResource');
        $payment = $this->fieldOf($resource, 'payment');
        // A description wins over the case name; the `null` entry is dropped with its label.
        $this->assertSame([['1', '2', '3'], ['Unpaid', 'Paid in full', 'Refunded'], true], [$payment->enum_values, $payment->enum_labels, $payment->nullable]);
        $this->assertNull($this->fieldOf($resource, 'kind')->enum_labels);

        // The labels are source layer: a push without them clears them.
        unset($schemas['PaymentStatus']['x-enum-varnames'], $schemas['PaymentStatus']['x-enum-descriptions']);
        $this->push(['spec' => $this->spec(schemas: $schemas)])->assertStatus(200);
        $this->assertNull($payment->fresh()->enum_labels);
    }

    public function test_enum_labels_reach_request_fields_when_only_the_labels_change(): void
    {
        $schemas = $this->schemas();
        $schemas['CreateCustomerRequest']['properties']['payment'] = ['type' => 'integer', 'enum' => [1, 2]];
        $this->push(['spec' => $this->spec([], $schemas)])->assertStatus(200);
        $payment = fn () => $this->fieldOf(RequestDTO::where('endpoint_id', $this->endpoint('POST /{}/api/v1/customers')->id)->firstOrFail(), 'payment');
        $this->assertNull($payment()->enum_labels);

        // Without override an unchanged endpoint is skipped (ADR 031 §4), so labels must count as a change.
        $schemas['CreateCustomerRequest']['properties']['payment']['x-enum-varnames'] = ['Unpaid', 'Paid'];
        $this->push(['override' => false, 'spec' => $this->spec([], $schemas)])->assertStatus(200);
        $this->assertSame(['Unpaid', 'Paid'], $payment()->enum_labels);

        unset($schemas['CreateCustomerRequest']['properties']['payment']['x-enum-varnames']);
        $this->push(['override' => false, 'spec' => $this->spec([], $schemas)])->assertStatus(200);
        $this->assertNull($payment()->enum_labels);
    }

    private function filteredListPaths(): array
    {
        return ['/api/orders' => ['get' => [
            'parameters' => [
                ['name' => 'status', 'in' => 'query', 'required' => true, 'description' => 'Order status', 'schema' => [
                    'type' => 'string', 'enum' => ['pending', 'paid', 'cancelled'], 'x-enum-varnames' => ['Pending', 'Paid', 'Cancelled'],
                ]],
                ['name' => 'item_types[]', 'in' => 'query', 'schema' => ['type' => 'array', 'items' => ['type' => 'integer', 'enum' => [1, 2]]]],
                ['name' => 'per_page', 'in' => 'query', 'schema' => ['type' => 'integer', 'default' => 15]],
            ],
            'responses' => ['204' => ['description' => '']],
        ]]];
    }

    public function test_query_params_carry_what_the_document_says_about_them(): void
    {
        $this->push(['spec' => $this->spec($this->filteredListPaths())])->assertStatus(200);

        $orders = $this->endpoint('GET /api/orders');
        $docs = [
            ['key' => 'status', 'description' => 'Order status', 'type' => 'enum', 'required' => true, 'enum_values' => ['pending', 'paid', 'cancelled'], 'enum_labels' => ['Pending', 'Paid', 'Cancelled'], 'example' => null, 'default_value' => null, 'sample' => null],
            ['key' => 'item_types[]', 'description' => null, 'type' => 'array', 'required' => false, 'enum_values' => ['1', '2'], 'enum_labels' => null, 'example' => null, 'default_value' => null, 'sample' => null],
            ['key' => 'per_page', 'description' => null, 'type' => 'integer', 'required' => false, 'enum_values' => null, 'enum_labels' => null, 'example' => null, 'default_value' => '15', 'sample' => null],
        ];
        $owner = User::findOrFail($this->project->created_by);
        $this->actingAs($owner)->getJson("/api/endpoints/{$orders->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.query_param_docs', $docs)
            // The rows themselves are unchanged: the team layer keeps only key, value and on/off.
            ->assertJsonPath('data.query_params', [
                ['key' => 'status', 'value' => '', 'enabled' => true],
                ['key' => 'item_types[]', 'value' => '', 'enabled' => false],
                ['key' => 'per_page', 'value' => '15', 'enabled' => false],
            ]);

        // Source layer: the endpoint API never sets them, and a hand-made endpoint has none.
        $this->actingAs($owner)->putJson("/api/endpoints/{$orders->id}", ['query_param_docs' => [['key' => 'hacked']]])
            ->assertStatus(200)
            ->assertJsonPath('data.query_param_docs', $docs);
        $handMade = Endpoint::factory()->create(['project_id' => $this->project->id]);
        $this->actingAs($owner)->getJson("/api/endpoints/{$handMade->id}")->assertJsonPath('data.query_param_docs', null);

        // A push that drops a description clears it.
        $paths = $this->filteredListPaths();
        unset($paths['/api/orders']['get']['parameters'][0]['description']);
        $this->push(['override' => false, 'spec' => $this->spec($paths)])->assertStatus(200);
        $this->assertNull($orders->fresh()->query_param_docs[0]['description']);
    }

    public function test_a_query_param_without_an_example_or_default_exposes_its_generated_sample(): void
    {
        $paths = ['/api/orders' => ['get' => [
            'parameters' => [['name' => 'page_size', 'in' => 'query', 'required' => true, 'schema' => ['type' => 'integer']]],
            'responses' => ['204' => ['description' => '']],
        ]]];
        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);

        $orders = $this->endpoint('GET /api/orders');
        $owner = User::findOrFail($this->project->created_by);
        $this->actingAs($owner)->getJson("/api/endpoints/{$orders->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.query_param_docs.0.key', 'page_size')
            ->assertJsonPath('data.query_param_docs.0.sample', '15')
            // The row itself stays empty: the sample is only a placeholder.
            ->assertJsonPath('data.query_params', [['key' => 'page_size', 'value' => '', 'enabled' => true]]);
    }

    public function test_query_param_docs_fill_in_on_a_push_whose_contract_did_not_change(): void
    {
        $this->push(['spec' => $this->spec($this->filteredListPaths())])->assertStatus(200);
        $orders = $this->endpoint('GET /api/orders');
        // A row imported before the docs were stored.
        $orders->update(['query_param_docs' => null]);

        $this->push(['override' => false, 'spec' => $this->spec($this->filteredListPaths())])
            ->assertStatus(200)
            ->assertJsonPath('data.summary.unchanged', 1)
            ->assertJsonPath('data.changes', []);

        $this->assertSame(['status', 'item_types[]', 'per_page'], array_column($orders->fresh()->query_param_docs, 'key'));
        // Once they're current, the same document writes nothing again.
        $this->push(['override' => false, 'spec' => $this->spec($this->filteredListPaths())])->assertJsonPath('data.status', 'unchanged');
    }

    public function test_an_unchanged_push_leaves_a_row_another_environment_wrote_alone(): void
    {
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($this->filteredListPaths())])->assertStatus(200);
        // Staging's `status` has one more value, and staging pushes last, so the row holds staging's.
        $staging = $this->filteredListPaths();
        $staging['/api/orders']['get']['parameters'][0]['schema']['enum'][] = 'refunded';
        $staging['/api/orders']['get']['parameters'][0]['schema']['x-enum-varnames'][] = 'Refunded';
        $this->push(['override' => false, 'environment' => 'staging', 'spec' => $this->spec($staging)])->assertStatus(200);
        $orders = $this->endpoint('GET /api/orders');
        $this->assertContains('refunded', $orders->fresh()->query_param_docs[0]['enum_values']);

        // Production redeploys unchanged: its docs differ from the row's, but the row is staging's.
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($this->filteredListPaths())])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged');
        $this->assertContains('refunded', $orders->fresh()->query_param_docs[0]['enum_values']);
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
        // Two endpoints share the tag so it isn't collapsed (UX-sync-folder-fragmentation).
        $paths = $this->paths();
        $deepTag = implode('/', array_map(fn (int $i) => "Level{$i}", range(1, 21)));
        $paths['/api/health']['get']['tags'] = [$deepTag];
        $paths['/api/other'] = ['get' => ['tags' => [$deepTag], 'responses' => ['204' => ['description' => '']]]];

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
    // Environments (ADR 031)
    // -------------------------------------------------------------------------

    /** @return Collection<int, Environment> environments named exactly `$name` (the collation ignores case) */
    private function environmentsNamed(string $name): Collection
    {
        return Environment::where('project_id', $this->project->id)->get()->filter(fn (Environment $environment) => $environment->name === $name)->values();
    }

    private function contractOf(?string $environmentName): IntegrationContract
    {
        $environmentId = $environmentName === null ? null : $this->environmentsNamed($environmentName)->firstOrFail()->id;

        return IntegrationContract::where('project_integration_id', $this->integration->id)->where('environment_id', $environmentId)->firstOrFail();
    }

    /** The default paths without `GET /api/health`. */
    private function pathsWithoutHealth(): array
    {
        $paths = $this->paths();
        unset($paths['/api/health']);

        return $paths;
    }

    public function test_a_push_names_an_environment_exactly_and_creates_a_missing_one_with_its_siblings_keys(): void
    {
        $capitalized = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'Production']);
        EnvironmentVariable::create(['environment_id' => $capitalized->id, 'key' => 'token', 'value' => 'secret']);

        $this->push(['override' => false, 'environment' => 'production', 'source' => ['sha' => 'abc123', 'app_url' => 'https://rx.example.com'], 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.environment', 'production')
            ->assertJsonPath('data.summary.added', 3);

        $created = $this->environmentsNamed('production')->sole();
        $this->assertFalse($created->selections()->exists(), 'a created environment is selected by no one');
        // Its siblings' `token`, empty; then the server variable `tenant`, mirrored into every environment
        // (ADR 032); and `apiHost`, filled from the push's app URL in the pushed environment only.
        $this->assertSame([['apiHost', 'https://rx.example.com'], ['tenant', 'acme'], ['token', null]], $created->variables()->orderBy('key')->get()->map(fn ($variable) => [$variable->key, $variable->value])->all());
        $this->assertSame([['apiHost', null], ['tenant', 'acme'], ['token', 'secret']], $capitalized->variables()->orderBy('key')->get()->map(fn ($variable) => [$variable->key, $variable->value])->all());
        $this->assertSame(1, $this->environmentsNamed('Production')->count(), 'Production is a different environment');

        $contract = $this->contractOf('production');
        $this->assertSame(['sha' => 'abc123', 'app_url' => 'https://rx.example.com'], $contract->source);
        $this->assertEqualsCanonicalizing(['GET /{}/api/v1/customers/{}', 'POST /{}/api/v1/customers', 'GET /api/health'], array_keys($contract->contract['endpoints']));
        $this->assertSame(['customer'], $contract->contract['endpoints']['GET /{}/api/v1/customers/{}']['path_params']);
        $this->assertSame([['key' => 'include', 'required' => false]], $contract->contract['endpoints']['GET /{}/api/v1/customers/{}']['query_params']);
        $this->assertSame('schema:CustomerResource', $contract->contract['endpoints']['GET /{}/api/v1/customers/{}']['response']['resource']);
        $this->assertArrayHasKey('schema:CustomerResource', $contract->contract['resources']);

        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged');
        $this->assertSame(1, $this->environmentsNamed('production')->count(), 'the second push finds it');
        $this->assertSame(1, IntegrationContract::count());
        $this->assertNull($this->contractOf('production')->source, 'the contract keeps the last push\'s source');
    }

    public function test_a_push_does_not_seed_a_variable_for_a_generated_request_id_sample(): void
    {
        // A generated `{{customer_id}}` request-body sample is a placeholder, not a real variable
        // reference: the push must not create an empty `customer_id` variable that would shadow a
        // Global of the same name (UX-sample-id-from-variable).
        $paths = [
            '/customers' => [
                'post' => [
                    'requestBody' => [
                        'content' => [
                            'application/json' => [
                                'schema' => [
                                    'type' => 'object',
                                    'properties' => [
                                        'customer_id' => ['type' => 'integer'],
                                        'note' => ['type' => 'string'],
                                    ],
                                ],
                            ],
                        ],
                    ],
                    'responses' => [],
                ],
            ],
        ];

        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);

        $this->assertFalse(
            ProjectVariable::where('project_id', $this->project->id)->where('key', 'customer_id')->exists(),
            'a generated {{customer_id}} sample is not auto-created as an empty project variable'
        );
    }

    public function test_a_push_does_not_overwrite_an_existing_variable(): void
    {
        ProjectVariable::factory()->create(['project_id' => $this->project->id, 'key' => 'customer_id', 'value' => 'mine']);

        $paths = [
            '/customers' => [
                'post' => [
                    'requestBody' => [
                        'content' => [
                            'application/json' => [
                                'schema' => [
                                    'type' => 'object',
                                    'properties' => [
                                        'customer_id' => ['type' => 'integer'],
                                        'note' => ['type' => 'string'],
                                    ],
                                ],
                            ],
                        ],
                    ],
                    'responses' => [],
                ],
            ],
        ];

        $this->push(['spec' => $this->spec($paths)])->assertStatus(200);

        $this->assertSame('mine', ProjectVariable::where('project_id', $this->project->id)->where('key', 'customer_id')->value('value'));
    }

    public function test_a_dry_run_keeps_neither_a_new_environment_nor_a_contract(): void
    {
        $this->push(['dry_run' => true, 'environment' => 'staging', 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.environment', 'staging');

        $this->assertSame(0, Environment::count());
        $this->assertSame(0, IntegrationContract::count());
    }

    /** @return array<string, string|null> environment name => its `apiHost` */
    private function apiHosts(): array
    {
        return Environment::where('project_id', $this->project->id)->get()
            ->mapWithKeys(fn (Environment $environment) => [$environment->name => $environment->variables()->where('key', 'apiHost')->value('value')])
            ->all();
    }

    public function test_a_push_with_an_app_url_makes_it_its_environments_host_once(): void
    {
        $this->push(['environment' => 'staging', 'source' => ['app_url' => 'https://stg.example.com/'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertSame('{{apiHost}}', $this->project->fresh()->base_url);
        $this->assertSame(['staging' => 'https://stg.example.com'], $this->apiHosts());

        // Another environment gets its own host; the key is mirrored, so it exists everywhere.
        $this->push(['environment' => 'production', 'source' => ['app_url' => 'https://rx.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertSame(['staging' => 'https://stg.example.com', 'production' => 'https://rx.example.com'], $this->apiHosts());

        // A value someone set is never overwritten; one they emptied is filled again.
        EnvironmentVariable::whereIn('environment_id', $this->environmentsNamed('staging')->pluck('id'))->where('key', 'apiHost')->update(['value' => 'http://localhost:8000']);
        EnvironmentVariable::whereIn('environment_id', $this->environmentsNamed('production')->pluck('id'))->where('key', 'apiHost')->update(['value' => '']);
        $this->push(['environment' => 'staging', 'source' => ['app_url' => 'https://stg2.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->push(['environment' => 'production', 'source' => ['app_url' => 'https://rx2.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertSame(['staging' => 'http://localhost:8000', 'production' => 'https://rx2.example.com'], $this->apiHosts());
        $this->assertSame('{{apiHost}}', $this->project->fresh()->base_url);
    }

    public function test_the_api_host_seed_leaves_a_set_base_url_and_a_project_variable_alone(): void
    {
        $this->project->update(['base_url' => 'https://gateway.example.com']);
        $this->push(['environment' => 'staging', 'source' => ['app_url' => 'https://stg.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertSame('https://gateway.example.com', $this->project->fresh()->base_url);
        $this->assertSame(['staging' => 'https://stg.example.com'], $this->apiHosts());

        // A project variable `apiHost` would be shadowed by an environment value, so none is filled
        // (the new environment still has its siblings' keys, empty).
        ProjectVariable::factory()->create(['project_id' => $this->project->id, 'key' => 'apiHost', 'value' => 'https://mine.example.com']);
        $this->push(['environment' => 'production', 'source' => ['app_url' => 'https://rx.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertSame(['staging' => 'https://stg.example.com', 'production' => null], $this->apiHosts());
    }

    public function test_an_absolute_server_url_wins_and_a_push_without_an_app_url_or_environment_seeds_no_host(): void
    {
        $this->push(['environment' => 'staging', 'source' => ['sha' => 'abc123'], 'spec' => $this->spec()])->assertStatus(200);
        $this->push(['source' => ['app_url' => 'https://rx.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertNull($this->project->fresh()->base_url);
        $this->assertSame(['staging' => null], $this->apiHosts());

        $this->push(['environment' => 'staging', 'source' => ['app_url' => ' / '], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertNull($this->project->fresh()->base_url, 'a blank app URL seeds nothing');
        $this->assertSame(['staging' => null], $this->apiHosts());

        $servers = ['servers' => [['url' => 'https://api.example.com']]];
        $this->push(['environment' => 'staging', 'source' => ['app_url' => 'https://stg.example.com'], 'spec' => $this->spec(extra: $servers)])->assertStatus(200);
        $this->assertSame('https://api.example.com', $this->project->fresh()->base_url);
        $this->assertSame(['staging' => 'https://stg.example.com'], $this->apiHosts());
    }

    public function test_each_environment_compares_with_its_own_contract_and_removal_needs_every_source(): void
    {
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($this->pathsWithoutHealth())])
            ->assertJsonPath('data.summary', ['added' => 2, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0]);

        // Development's first push compares with the rows, so only health is new.
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec()])
            ->assertJsonPath('data.summary', ['added' => 1, 'changed' => 0, 'removed' => 0, 'unchanged' => 2, 'deleted' => 0, 'detached_steps' => 0]);

        // Production still lacks health; development has it, so it isn't removed.
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($this->pathsWithoutHealth())])
            ->assertJsonPath('data.status', 'unchanged');
        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at);

        // Development drops the show endpoint production still has: reported, not deleted.
        $paths = $this->paths();
        unset($paths['/{tenant}/api/v1/customers/{customer}']);
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec($paths)])
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 1, 'unchanged' => 2, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', [['key' => 'GET /{}/api/v1/customers/{}', 'change' => 'removed', 'name' => 'Show customer']]);
        $this->assertNull($this->endpoint('GET /{}/api/v1/customers/{}')->source_removed_at);

        // Development drops health, which no other source has: reported and deleted (ADR 037 §5).
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec($this->pathsWithoutHealth())])
            ->assertJsonPath('data.changes', [
                ['key' => 'GET /{}/api/v1/customers/{}', 'change' => 'added', 'name' => 'Show customer'],
                ['key' => 'GET /api/health', 'change' => 'removed', 'name' => 'Health'],
            ])
            ->assertJsonPath('data.deleted', [['key' => 'GET /api/health', 'name' => 'Health']]);
        $this->assertFalse(Endpoint::where('source_key', 'GET /api/health')->exists());

        // A key that comes back is a new row.
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'added', 'name' => 'Health']]);
        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at);
    }

    public function test_the_manual_push_is_a_source_and_a_first_push_reports_only_what_it_marks(): void
    {
        $this->push(['override' => false, 'spec' => $this->spec()])->assertJsonPath('data.summary.added', 3);

        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec($this->pathsWithoutHealth())])
            ->assertJsonPath('data.status', 'unchanged')
            ->assertJsonPath('data.summary.removed', 0);
        $this->assertNull($this->endpoint('GET /api/health')->source_removed_at, 'the Manual push still has it');
        $this->assertSame(2, IntegrationContract::count());
    }

    public function test_environments_that_disagree_do_not_rewrite_each_other(): void
    {
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])->assertStatus(200);
        $withWallet = $this->schemas();
        $withWallet['CustomerResource']['properties']['wallet'] = ['type' => 'number'];

        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec(schemas: $withWallet)])
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 2, 'removed' => 0, 'unchanged' => 1, 'deleted' => 0, 'detached_steps' => 0]);
        $developmentHash = $this->endpoint('GET /{}/api/v1/customers/{}')->source_hash;
        $this->fieldOf($this->resource('schema:CustomerResource'), 'wallet');

        // Production's contract hasn't changed: nothing is reported and nothing is rewritten back.
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])
            ->assertJsonPath('data.status', 'unchanged');
        $this->assertSame($developmentHash, $this->endpoint('GET /{}/api/v1/customers/{}')->source_hash);
        $this->fieldOf($this->resource('schema:CustomerResource'), 'wallet');

        // The comparison hash sees the extra field; a changed description alone it doesn't.
        $show = 'GET /{}/api/v1/customers/{}';
        $this->assertNotSame(
            $this->contractOf('production')->contract['endpoints'][$show]['compare_hash'],
            $this->contractOf('development')->contract['endpoints'][$show]['compare_hash'],
        );
        $reworded = $this->schemas();
        $reworded['CustomerResource']['properties']['name']['description'] = 'The full legal name';
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec(schemas: $reworded)])->assertStatus(200);
        $this->assertSame(
            $this->contractOf('production')->contract['endpoints'][$show]['compare_hash'],
            $this->contractOf('development')->contract['endpoints'][$show]['compare_hash'],
        );
        $this->assertNotSame(
            $this->contractOf('production')->contract['endpoints'][$show]['hash'],
            $this->contractOf('development')->contract['endpoints'][$show]['hash'],
        );
    }

    public function test_a_resource_is_rewritten_only_when_it_changed_in_the_sources_contract(): void
    {
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])->assertStatus(200);
        $this->resource('schema:CustomerResource')->fields()->create(['name' => 'note', 'type' => 'string', 'required' => false, 'nullable' => false]);

        // Only health changes: CustomerResource is the same in production's contract, so it is left alone.
        $paths = $this->paths();
        $paths['/api/health']['get']['parameters'] = [['name' => 'verbose', 'in' => 'query', 'schema' => ['type' => 'boolean']]];
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($paths)])
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'changed', 'name' => 'Health']]);
        $this->fieldOf($this->resource('schema:CustomerResource'), 'note');

        // CustomerResource changes: its fields follow the contract again.
        $schemas = $this->schemas();
        $schemas['CustomerResource']['properties']['wallet'] = ['type' => 'number'];
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($paths, $schemas)])->assertStatus(200);
        $this->fieldOf($this->resource('schema:CustomerResource'), 'wallet');
        $this->assertFalse($this->resource('schema:CustomerResource')->fields()->where('name', 'note')->exists());
    }

    public function test_an_endpoint_new_to_a_source_but_current_on_its_row_keeps_what_people_changed(): void
    {
        $paths = $this->paths();
        unset($paths['/{tenant}/api/v1/customers']);
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec($paths)])->assertJsonPath('data.summary.added', 2);
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec()])->assertJsonPath('data.summary.added', 1);
        $age = $this->fieldOf($this->endpoint('POST /{}/api/v1/customers')->requestDTO, 'age');
        $age->update(['description' => 'Mine']);

        // New to production, but development already wrote this very contract: only reported.
        $this->push(['override' => false, 'environment' => 'production', 'spec' => $this->spec()])
            ->assertJsonPath('data.changes', [['key' => 'POST /{}/api/v1/customers', 'change' => 'added', 'name' => 'Create customer']]);
        $this->assertSame('Mine', $age->fresh()->description);
    }

    public function test_a_returning_key_whose_row_is_current_only_loses_its_mark(): void
    {
        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec()])->assertStatus(200);
        // Marked "Removed from source" by a push before sync deleted (ADR 037 §5).
        $endpoint = $this->endpoint('POST /{}/api/v1/customers');
        $endpoint->update(['source_removed_at' => now()]);
        $age = $this->fieldOf($endpoint->requestDTO, 'age');
        $age->update(['description' => 'Mine']);

        $this->push(['override' => false, 'environment' => 'development', 'spec' => $this->spec()])
            ->assertJsonPath('data.changes', [['key' => 'POST /{}/api/v1/customers', 'change' => 'changed', 'name' => 'Create customer']]);
        $this->assertNull($endpoint->fresh()->source_removed_at);
        $this->assertSame('Mine', $age->fresh()->description);
    }

    public function test_an_endpoint_a_person_deleted_is_added_again(): void
    {
        $this->push(['environment' => 'production', 'spec' => $this->spec()])->assertStatus(200);
        $this->endpoint('GET /api/health')->delete();

        $this->push(['environment' => 'production', 'spec' => $this->spec()])
            ->assertJsonPath('data.changes', [['key' => 'GET /api/health', 'change' => 'added', 'name' => 'Health']]);
        $this->endpoint('GET /api/health');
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
        foreach (['', ' production', "production\n", str_repeat('e', 256), ['production']] as $environment) {
            $this->push(['environment' => $environment, 'spec' => $this->spec()])
                ->assertStatus(422)
                ->assertJsonPath('errors.environment.0', 'The environment must be an environment name of 1–255 characters, with no leading or trailing whitespace.');
        }
        $this->assertSame(0, Environment::count(), 'a rejected environment is not created');
        $this->push(['dry_run' => 'maybe', 'spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors(['dry_run']);
        $this->push(['override' => 'maybe', 'spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors(['override']);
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

    // -------------------------------------------------------------------------
    // The two kinds of sync code (ADR 037 §2)
    // -------------------------------------------------------------------------

    private const PERSONAL = 'pbu_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private function personalCodeFor(string $role = 'backend'): User
    {
        $member = User::factory()->create();
        ProjectMember::factory()->{$role}()->create(['project_id' => $this->project->id, 'user_id' => $member->id]);
        IntegrationUserToken::factory()->create([
            'project_integration_id' => $this->integration->id,
            'user_id' => $member->id,
            'token_hash' => hash('sha256', self::PERSONAL),
        ]);

        return $member;
    }

    public function test_the_project_code_cannot_push_to_a_local_environment(): void
    {
        $this->push(['environment' => 'local', 'spec' => $this->spec()])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['environment']);

        $this->push(['environment' => 'local', 'dry_run' => true, 'spec' => $this->spec()])->assertStatus(422);
        $this->assertSame(0, Environment::where('project_id', $this->project->id)->count());
        $this->assertNull($this->integration->fresh()->last_status);
    }

    public function test_a_personal_code_previews_its_push_into_local_and_writes_nothing(): void
    {
        $this->personalCodeFor();
        IntegrationUserToken::query()->update(['updated_at' => '2026-01-01 00:00:00']);

        foreach ([[], ['environment' => 'local']] as $environment) {
            $this->push(['dry_run' => true, ...$environment, 'spec' => $this->spec()], token: self::PERSONAL)
                ->assertStatus(200)
                ->assertJsonPath('data.status', 'dry_run')
                ->assertJsonPath('data.environment', 'local')
                ->assertJsonPath('data.summary.added', 3);
        }

        $this->assertSame(0, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertSame(0, Environment::where('project_id', $this->project->id)->count());
        $this->assertSame(0, IntegrationContract::count());
        $this->assertNull($this->integration->fresh()->last_status);
        $code = IntegrationUserToken::firstOrFail();
        $this->assertNotNull($code->last_used_at);
        $this->assertSame('2026-01-01 00:00:00', $code->updated_at->toDateTimeString());
    }

    // -------------------------------------------------------------------------
    // Private local environments (ADR 037 §3)
    // -------------------------------------------------------------------------

    /** @return Collection<string, Endpoint> keyed by source_key */
    private function endpointsByKey(): Collection
    {
        return Endpoint::where('project_id', $this->project->id)->get()->keyBy('source_key');
    }

    public function test_a_personal_push_lands_in_the_members_private_local_environment(): void
    {
        $member = $this->personalCodeFor();

        $this->push(['spec' => $this->spec()], token: self::PERSONAL)
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.environment', 'local')
            ->assertJsonPath('data.summary.added', 3);

        $local = Environment::where('project_id', $this->project->id)->sole();
        $this->assertSame('local', $local->name);
        $this->assertSame($member->id, $local->owner_id);
        $endpoints = $this->endpointsByKey();
        $this->assertCount(3, $endpoints);
        $this->assertSame([$member->id], $endpoints->pluck('local_owner_id')->unique()->values()->all());
        $this->assertSame([$member->id], Resource::where('project_id', $this->project->id)->pluck('local_owner_id')->unique()->values()->all());
        $this->assertSame($local->id, IntegrationContract::sole()->environment_id);
        // The server variable lands in the member's local environment only, and nothing is
        // recorded on the integration every member sees.
        $this->assertSame(['tenant'], EnvironmentVariable::where('environment_id', $local->id)->pluck('key')->all());
        $this->assertSame(0, ProjectVariable::where('project_id', $this->project->id)->count());
        $this->assertNull($this->integration->fresh()->last_status);

        // The second push finds the same environment.
        $this->push(['spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);
        $this->assertSame(1, Environment::where('project_id', $this->project->id)->count());
    }

    public function test_a_personal_push_makes_its_app_url_the_members_local_host_only(): void
    {
        $this->push(['environment' => 'staging', 'spec' => $this->spec()])->assertStatus(200);
        $this->personalCodeFor();

        $this->push(['source' => ['app_url' => 'http://localhost:8000'], 'spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);
        $this->assertNull($this->project->fresh()->base_url, 'the shared base URL is never written by a personal push');
        $this->assertSame(['staging' => null, 'local' => 'http://localhost:8000'], $this->apiHosts());
        $this->assertFalse($this->environmentsNamed('staging')->sole()->variables()->where('key', 'apiHost')->exists(), 'a local key stays private');

        $this->push(['source' => ['app_url' => 'http://localhost:9000'], 'spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);
        $this->assertSame('http://localhost:8000', $this->apiHosts()['local'], 'never overwritten');
    }

    public function test_a_personal_push_fills_the_empty_api_host_a_shared_push_mirrored_into_local(): void
    {
        $this->personalCodeFor();
        $this->push(['spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);
        $this->push(['environment' => 'staging', 'source' => ['app_url' => 'https://stg.example.com'], 'spec' => $this->spec()])->assertStatus(200);
        $this->assertSame(['local' => null, 'staging' => 'https://stg.example.com'], $this->apiHosts());

        $this->push(['source' => ['app_url' => 'http://localhost:8000'], 'spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);
        $this->assertSame(['local' => 'http://localhost:8000', 'staging' => 'https://stg.example.com'], $this->apiHosts());
        $this->assertSame('{{apiHost}}', $this->project->fresh()->base_url);
    }

    public function test_a_personal_push_never_writes_a_shared_endpoints_generated_examples(): void
    {
        $this->push(['spec' => $this->spec()])->assertStatus(200);
        $store = $this->endpoint('POST /{}/api/v1/customers');
        $before = $this->plain($this->generatedExamples($store)['From contract']->request_body);
        $this->personalCodeFor();

        $schemas = $this->schemas();
        $schemas['CreateCustomerRequest']['properties']['email'] = ['type' => 'string'];
        $paths = $this->paths();
        $paths['/api/v1/branches'] = ['get' => ['responses' => ['204' => ['description' => '']]]];
        $this->push(['spec' => $this->spec($paths, $schemas)], token: self::PERSONAL)->assertStatus(200);

        $this->assertEquals($before, $this->plain($this->generatedExamples($store)['From contract']->request_body));
        // The member's own local-only endpoint gets its examples like any synced one.
        $this->assertSame(['From contract'], array_keys($this->generatedExamples($this->endpoint('GET /api/v1/branches'))));
    }

    public function test_a_personal_push_never_writes_shared_rows(): void
    {
        $this->push(['environment' => 'development', 'spec' => $this->spec()])->assertStatus(200);
        $before = $this->endpointsByKey()->map(fn (Endpoint $row) => [$row->source_hash, $row->name, $row->source_removed_at]);
        $customer = Resource::where('project_id', $this->project->id)->where('name', 'CustomerResource')->sole();
        $fieldsBefore = $customer->fields()->pluck('name')->sort()->values()->all();
        $member = $this->personalCodeFor();

        // The local branch changes a shared endpoint and its Resource, drops another and adds a new one.
        $paths = $this->paths();
        $paths['/{tenant}/api/v1/customers/{customer}']['get']['parameters'][] = ['name' => 'expand', 'in' => 'query', 'schema' => ['type' => 'string']];
        unset($paths['/api/health']);
        $paths['/api/v1/branches'] = ['get' => ['responses' => ['204' => ['description' => '']]]];
        $schemas = $this->schemas();
        $schemas['CustomerResource']['properties']['nickname'] = ['type' => 'string'];

        $this->push(['spec' => $this->spec($paths, $schemas)], token: self::PERSONAL)
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary.added', 1)
            ->assertJsonPath('data.summary.changed', 2);

        $after = $this->endpointsByKey();
        foreach ($before as $key => $state) {
            $this->assertSame($state, [$after[$key]->source_hash, $after[$key]->name, $after[$key]->source_removed_at], "shared row {$key} was written");
            $this->assertNull($after[$key]->local_owner_id);
        }
        $this->assertSame($member->id, $after['GET /api/v1/branches']->local_owner_id);
        $this->assertSame($fieldsBefore, $customer->fields()->pluck('name')->sort()->values()->all());
        // The difference lives in the member's local contract, where their overlay reads it.
        $local = IntegrationContract::whereHas('environment', fn ($q) => $q->where('owner_id', $member->id))->sole();
        $this->assertArrayHasKey('GET /api/v1/branches', $local->contract['endpoints']);
        $this->assertArrayNotHasKey('GET /api/health', $local->contract['endpoints']);
    }

    public function test_a_shared_push_makes_local_only_rows_shared(): void
    {
        $this->personalCodeFor();
        $this->push(['spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);
        $ids = $this->endpointsByKey()->map->id->all();

        $this->push(['environment' => 'development', 'spec' => $this->spec()])->assertStatus(200);

        $endpoints = $this->endpointsByKey();
        $this->assertSame($ids, $endpoints->map->id->all());
        $this->assertSame([null], $endpoints->pluck('local_owner_id')->unique()->values()->all());
        $this->assertSame([null], Resource::where('project_id', $this->project->id)->pluck('local_owner_id')->unique()->values()->all());
    }

    public function test_removals_never_cross_between_local_and_shared_rows(): void
    {
        $member = $this->personalCodeFor();
        $this->push(['environment' => 'development', 'spec' => $this->spec()])->assertStatus(200);
        $paths = [...$this->paths(), '/api/v1/branches' => ['get' => ['responses' => ['204' => ['description' => '']]]]];
        $this->push(['spec' => $this->spec($paths)], token: self::PERSONAL)->assertStatus(200);

        // A shared push that lacks the local-only endpoint leaves it alone (ADR 037 §3).
        $this->push(['environment' => 'development', 'spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.deleted', []);
        $this->assertSame($member->id, $this->endpointsByKey()['GET /api/v1/branches']->local_owner_id);

        // A personal push that drops a shared endpoint doesn't delete it; one that drops its own
        // local-only endpoint does, and never trips the safety net.
        $paths = $this->paths();
        unset($paths['/api/health']);
        $this->push(['spec' => $this->spec($paths)], token: self::PERSONAL)
            ->assertStatus(200)
            ->assertJsonPath('data.deleted', [['key' => 'GET /api/v1/branches', 'name' => 'List branches']])
            ->assertJsonPath('data.refused', null);
        $endpoints = $this->endpointsByKey();
        $this->assertNull($endpoints['GET /api/health']->source_removed_at);
        $this->assertArrayNotHasKey('GET /api/v1/branches', $endpoints->all());
    }

    public function test_a_personal_push_cannot_reach_another_members_local_only_rows(): void
    {
        $other = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $other->id]);
        $theirs = Endpoint::factory()->create([
            'project_id' => $this->project->id,
            'name' => 'Their health',
            'source_key' => 'GET /api/health',
            'source_hash' => str_repeat('a', 64),
            'local_owner_id' => $other->id,
        ]);
        $this->personalCodeFor();

        $response = $this->push(['spec' => $this->spec()], token: self::PERSONAL)->assertStatus(200);

        $this->assertSame(1, Endpoint::where('project_id', $this->project->id)->where('source_key', 'GET /api/health')->count());
        $theirs->refresh();
        $this->assertSame([$other->id, 'Their health', str_repeat('a', 64)], [$theirs->local_owner_id, $theirs->name, $theirs->source_hash]);
        $this->assertNotContains('Their health', array_column($response->json('data.changes'), 'name'));
    }

    public function test_an_identical_personal_push_is_unchanged(): void
    {
        $this->personalCodeFor();
        $this->push(['override' => false, 'spec' => $this->spec()], token: self::PERSONAL)->assertJsonPath('data.status', 'applied');

        $this->push(['override' => false, 'spec' => $this->spec()], token: self::PERSONAL)
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged');
    }

    public function test_a_personal_code_pushes_only_to_local(): void
    {
        $this->personalCodeFor();

        $this->push(['dry_run' => true, 'environment' => 'staging', 'spec' => $this->spec()], token: self::PERSONAL)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['environment']);
        $this->assertSame(0, Environment::where('project_id', $this->project->id)->count());
    }

    public function test_a_personal_code_is_refused_once_its_member_may_no_longer_edit(): void
    {
        $member = $this->personalCodeFor();
        ProjectMember::where('user_id', $member->id)->update(['role' => 'qa']);

        $this->push(['dry_run' => true, 'spec' => $this->spec()], token: self::PERSONAL)
            ->assertStatus(403)
            ->assertJsonPath('message', 'This personal code belongs to an account that can no longer edit the project.');
    }

    public function test_a_wrong_personal_code_is_rejected(): void
    {
        $this->personalCodeFor();

        $this->push(['dry_run' => true, 'spec' => $this->spec()], token: 'pbu_wrong')
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unknown integration or invalid token.');
    }

    public function test_a_personal_code_for_another_integration_gets_the_same_401(): void
    {
        $this->personalCodeFor();
        $otherOwner = User::factory()->create();
        ProjectIntegration::factory()->create([
            'project_id' => $this->createOwnedProject($otherOwner)->id,
            'key' => 'wms',
            'created_by' => $otherOwner->id,
        ]);

        $this->push(['dry_run' => true, 'spec' => $this->spec()], key: 'wms', token: self::PERSONAL)
            ->assertStatus(401)
            ->assertJsonPath('message', 'Unknown integration or invalid token.');
        $this->assertNull(IntegrationUserToken::firstOrFail()->last_used_at);
    }

    /** `GET /payments`: a field that is a card or a wallet, and an endpoint-owned `code` beside `data`. */
    private function eitherShapeSpec(): array
    {
        return $this->spec(['/payments' => ['get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
            'type' => 'object',
            'properties' => [
                'data' => ['$ref' => '#/components/schemas/PaymentResource'],
                'code' => ['type' => ['integer', 'string']],
            ],
        ]]]]]]]], [
            'PaymentResource' => ['type' => 'object', 'properties' => [
                'method' => ['oneOf' => [['$ref' => '#/components/schemas/CardResource'], ['$ref' => '#/components/schemas/WalletResource']]],
            ]],
            'CardResource' => ['type' => 'object', 'properties' => ['brand' => ['type' => 'string']], 'required' => ['brand']],
            'WalletResource' => ['type' => 'object', 'properties' => ['wallet_id' => ['type' => 'string']], 'required' => ['wallet_id']],
        ]);
    }

    public function test_a_push_stores_the_other_shapes_and_the_api_returns_them(): void
    {
        $this->push(['spec' => $this->eitherShapeSpec()])->assertStatus(200);

        $wallet = ['type' => 'object', 'nullable' => false, 'enum_values' => null, 'fields' => [
            ['name' => 'wallet_id', 'required' => true, 'type' => 'string', 'nullable' => false, 'enum_values' => null, 'fields' => null],
        ]];
        $payment = $this->resource('schema:PaymentResource');
        $this->assertSame($this->resource('schema:CardResource')->id, $this->fieldOf($payment, 'method')->resource_id);
        $response = $this->actingAs(User::findOrFail($this->project->created_by))->getJson("/api/resources/{$payment->id}/fields")->assertStatus(200);
        $this->assertEquals([$wallet], $response->json('data.0.alternatives'));
        $code = $this->endpoint('GET /payments')->responseFields()->sole();
        $this->assertSame(['string'], array_column($code->alternatives, 'type'));

        // The document drops the second shape.
        $spec = $this->eitherShapeSpec();
        $spec['components']['schemas']['PaymentResource']['properties']['method'] = ['$ref' => '#/components/schemas/CardResource'];
        $this->push(['spec' => $spec])->assertStatus(200);
        $this->assertNull($this->fieldOf($payment, 'method')->alternatives);
    }

    public function test_an_unchanged_push_fills_in_the_other_shapes_an_older_sync_lacks_and_keeps_hand_edits(): void
    {
        $spec = $this->eitherShapeSpec();
        $spec['components']['schemas']['PaymentResource']['properties']['ref'] = ['type' => ['integer', 'string']];
        $this->push(['spec' => $spec])->assertStatus(200);
        $payment = $this->resource('schema:PaymentResource');
        $endpoint = $this->endpoint('GET /payments');

        // As an importer without the column left it: no alternatives, and other Resource hashes.
        Field::query()->update(['alternatives' => null]);
        $this->fieldOf($payment, 'method')->update(['description' => 'Ours']);
        $this->fieldOf($payment, 'ref')->update(['type' => 'boolean']);
        $stored = IntegrationContract::where('project_integration_id', $this->integration->id)->sole();
        $contract = $stored->contract;
        $contract['resources']['schema:PaymentResource']['hash'] = 'before';
        $stored->update(['contract' => $contract]);

        $this->push(['override' => false, 'spec' => $spec])->assertStatus(200)->assertJsonPath('data.status', 'unchanged');

        $method = $this->fieldOf($payment, 'method');
        $this->assertSame(['object'], array_column($method->alternatives ?? [], 'type'));
        $this->assertSame('Ours', $method->description);
        $this->assertNull($this->fieldOf($payment, 'ref')->alternatives, 'a field someone retyped keeps their type alone');
        $this->assertSame(['string'], array_column($endpoint->responseFields()->sole()->alternatives ?? [], 'type'));
    }

    public function test_a_personal_push_never_fills_the_other_shapes_into_shared_rows(): void
    {
        $this->push(['spec' => $this->eitherShapeSpec()])->assertStatus(200);
        Field::query()->update(['alternatives' => null]);
        $this->personalCodeFor();

        $this->push(['spec' => $this->eitherShapeSpec()], token: self::PERSONAL)->assertStatus(200);
        $this->push(['spec' => $this->eitherShapeSpec()], token: self::PERSONAL)->assertStatus(200);

        $this->assertSame(0, Field::whereNotNull('alternatives')->count());
    }
}
