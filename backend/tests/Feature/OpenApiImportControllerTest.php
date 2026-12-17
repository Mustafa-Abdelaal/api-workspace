<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Folder;
use App\Models\IntegrationContract;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\ProjectVariable;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// The OpenAPI file import (ADR 028 §1): POST /api/projects/{project}/openapi-import and
// POST /api/openapi-import (into a new project). The mapping itself is covered by
// IntegrationSyncControllerTest and OpenApiMapperTest; this covers the user path around it.
class OpenApiImportControllerTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create();
        $this->project = $this->createOwnedProject($this->owner);
    }

    private function spec(array $paths = []): array
    {
        return [
            'openapi' => '3.1.0',
            'info' => ['title' => 'RX', 'version' => '1.0.0'],
            'servers' => [['url' => '/', 'variables' => ['tenant' => ['default' => 'acme']]]],
            'paths' => $paths ?: [
                '/{tenant}/api/v1/customers' => [
                    'get' => [
                        'operationId' => 'customers.index',
                        'tags' => ['Customers'],
                        'responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
                            'type' => 'array', 'items' => ['$ref' => '#/components/schemas/CustomerResource'],
                        ]]]]],
                    ],
                ],
                '/api/health' => [
                    'get' => ['summary' => 'Health', 'security' => [], 'responses' => ['204' => ['description' => '']]],
                ],
            ],
            'components' => ['schemas' => [
                'CustomerResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer'], 'name' => ['type' => 'string']]],
            ]],
        ];
    }

    private function member(string $state, array $attributes = []): User
    {
        $user = User::factory()->create();
        ProjectMember::factory()->{$state}()->create(['project_id' => $this->project->id, 'user_id' => $user->id, ...$attributes]);

        return $user;
    }

    private function sourcedEndpoints(string $projectId): array
    {
        return Endpoint::where('project_id', $projectId)->orderBy('source_key')->pluck('source_key')->all();
    }

    // -------------------------------------------------------------------------
    // 2xx
    // -------------------------------------------------------------------------

    public function test_the_owner_imports_a_file_into_an_existing_project(): void
    {
        $response = $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec()]);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.project_id', $this->project->id)
            ->assertJsonPath('data.summary', ['added' => 2, 'changed' => 0, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes.0', ['key' => 'GET /{}/api/v1/customers', 'change' => 'added', 'name' => 'List customers'])
            ->assertJsonPath('data.warnings', []);

        $this->assertSame(['GET /api/health', 'GET /{}/api/v1/customers'], $this->sourcedEndpoints($this->project->id));
        $index = Endpoint::where('source_key', 'GET /{}/api/v1/customers')->firstOrFail();
        $this->assertSame('/{{tenant}}/api/v1/customers', $index->path);
        $this->assertSame(Resource::where('source_key', 'schema:CustomerResource')->value('id'), $index->resource_id);
        $this->assertSame('acme', ProjectVariable::where('project_id', $this->project->id)->where('key', 'tenant')->value('value'));
    }

    public function test_a_file_import_makes_no_folder_for_a_tag_with_one_endpoint_and_removes_the_one_it_empties(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $ok = ['responses' => ['204' => ['description' => '']]];
        $both = ['/api/a' => ['get' => ['tags' => ['Orders'], ...$ok]], '/api/b' => ['get' => ['tags' => ['Orders'], ...$ok]]];
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec($both)])->assertStatus(200);
        $folder = Folder::where('project_id', $this->project->id)->where('name', 'Orders')->firstOrFail();
        $a = Endpoint::where('source_key', 'GET /api/a')->firstOrFail();
        $this->assertSame($folder->id, $a->folder_id);

        $one = ['/api/a' => ['get' => ['tags' => ['Orders'], ...$ok]], '/api/b' => ['get' => ['tags' => ['Invoices'], ...$ok]]];
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec($one)])->assertStatus(200);

        $this->assertModelMissing($folder);
        $this->assertSame(0, Folder::where('project_id', $this->project->id)->count());
        $this->assertSame([$a->id, null], [Endpoint::where('source_key', 'GET /api/a')->value('id'), Endpoint::where('source_key', 'GET /api/a')->value('folder_id')]);
        $this->assertNull(Endpoint::where('source_key', 'GET /api/b')->value('folder_id'));
    }

    public function test_every_placeholder_becomes_a_variable_in_every_environment(): void
    {
        $development = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'development']);
        $production = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'production']);
        EnvironmentVariable::factory()->create(['environment_id' => $development->id, 'key' => 'token', 'value' => 'mine']);
        ProjectVariable::factory()->create(['project_id' => $this->project->id, 'key' => 'region', 'value' => 'eu']);

        $paths = $this->spec()['paths'];
        $paths['/{tenant}/api/v1/customers']['get']['parameters'] = [
            ['name' => 'token', 'in' => 'query', 'example' => '{{Token}}'],
            ['name' => 'region', 'in' => 'query', 'example' => '{{ region }}'],
            ['name' => 'base', 'in' => 'query', 'example' => '{{baseUrl}}'],
        ];
        $paths['/{tenant}/api/v1/customers']['post'] = [
            'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'properties' => [
                'api_key' => ['type' => 'string', 'example' => '{{api_key}}'],
                'token' => ['type' => 'string', 'example' => '{{token}}'],
            ]]]]],
            'responses' => ['204' => ['description' => '']],
        ];

        $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied');

        $variables = fn (Environment $environment) => EnvironmentVariable::where('environment_id', $environment->id)->orderBy('key')->pluck('value', 'key')->all();
        // A server variable gets its default; any other placeholder an empty value. `{{Token}}` is the
        // `token` the development environment already has (the key collation is case-insensitive), and
        // its value stays. `region` is a project variable already and `baseUrl` is reserved.
        $this->assertSame(['api_key' => null, 'tenant' => 'acme', 'token' => 'mine'], $variables($development));
        $this->assertSame(['api_key' => null, 'tenant' => 'acme', 'token' => null], $variables($production), 'added as the `token` development has');
        $this->assertSame(['region' => 'eu'], ProjectVariable::where('project_id', $this->project->id)->pluck('value', 'key')->all());
    }

    public function test_a_project_without_environments_gets_project_variables_instead(): void
    {
        $paths = $this->spec()['paths'];
        $paths['/api/health']['get']['parameters'] = [['name' => 'token', 'in' => 'query', 'example' => '{{token}}']];

        $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec($paths)])
            ->assertStatus(200);

        $this->assertSame(['tenant' => 'acme', 'token' => null], ProjectVariable::where('project_id', $this->project->id)->orderBy('key')->pluck('value', 'key')->all());
    }

    public function test_a_member_who_may_edit_can_import(): void
    {
        $backend = $this->member('backend');

        $this->actingAs($backend)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied');
    }

    public function test_a_file_import_stores_query_param_docs_and_fills_them_in_on_an_unchanged_import(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $paths = $this->spec()['paths'];
        $paths['/{tenant}/api/v1/customers']['get']['parameters'] = [
            ['name' => 'status', 'in' => 'query', 'description' => 'Customer status', 'schema' => ['type' => 'string', 'enum' => ['active', 'blocked']]],
        ];
        // Add a second endpoint under the same tag so the folder is kept (UX-sync-folder-fragmentation).
        $paths['/{tenant}/api/v1/customers/{id}'] = [
            'get' => [
                'tags' => ['Customers'],
                'responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/CustomerResource']]]]],
            ],
        ];
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec($paths)])->assertStatus(200);

        $index = Endpoint::where('source_key', 'GET /{}/api/v1/customers')->firstOrFail();
        // MySQL's JSON re-sorts the stored keys; the Resource rebuilds them in contract order.
        $this->assertEquals(
            [['key' => 'status', 'description' => 'Customer status', 'type' => 'enum', 'required' => false, 'enum_values' => ['active', 'blocked'], 'enum_labels' => null, 'example' => null, 'default_value' => null, 'sample' => null]],
            $index->query_param_docs,
        );

        // A row imported before the docs were stored, which was also moved to the root: an unchanged
        // import without override fills the docs in and still puts the endpoint back in its folder.
        $folderId = $index->folder_id;
        $index->update(['query_param_docs' => null, 'folder_id' => null]);
        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.summary.changed', 1);

        $index->refresh();
        $this->assertSame('Customer status', $index->query_param_docs[0]['description']);
        $this->assertSame($folderId, $index->folder_id);
    }

    public function test_a_file_import_stores_path_param_docs_and_fills_them_in_without_touching_typed_values(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $paths = [
            '/{tenant}/api/orders/{status}' => ['get' => [
                'parameters' => [
                    ['name' => 'tenant', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'string']],
                    ['name' => 'status', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer', 'enum' => [1, 2], 'x-enum-descriptions' => ['Pending', 'Paid']]],
                ],
                'responses' => ['204' => ['description' => '']],
            ]],
        ];
        $docs = [['key' => 'status', 'description' => null, 'type' => 'enum', 'required' => true, 'enum_values' => ['1', '2'], 'enum_labels' => ['Pending', 'Paid'], 'example' => null, 'default_value' => null, 'sample' => null]];

        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec($paths)])->assertStatus(200);

        // `tenant` is a server variable, so it is no path param and gets no doc.
        $order = Endpoint::where('source_key', 'GET /{}/api/orders/{}')->firstOrFail();
        $this->assertEquals($docs, $order->path_param_docs);
        $this->actingAs($this->owner)->getJson("/api/endpoints/{$order->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.path_param_docs', $docs)
            ->assertJsonPath('data.query_param_docs', null);

        // A row imported before the docs were stored, with a value someone typed since.
        $order->update(['path_param_docs' => null, 'path_params' => ['status' => '2']]);
        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200);

        $order->refresh();
        $this->assertEquals($docs, $order->path_param_docs);
        $this->assertSame(['status' => '2'], $order->path_params);
    }

    public function test_an_unchanged_import_without_override_fills_in_samples_and_keeps_every_edit(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $paths = $this->spec()['paths'];
        $paths['/api/customers']['post'] = [
            'requestBody' => ['content' => ['application/json' => ['schema' => ['type' => 'object', 'required' => ['age'], 'properties' => ['age' => ['type' => 'integer']]]]]],
            'responses' => ['201' => ['description' => '']],
        ];
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec($paths)])->assertStatus(200);

        // A row imported before samples existed, then edited by hand: a field added, another made optional,
        // and a Resource field renamed.
        $store = Endpoint::where('source_key', 'POST /api/customers')->firstOrFail();
        $dto = RequestDTO::where('endpoint_id', $store->id)->firstOrFail();
        $age = $dto->fields()->where('name', 'age')->firstOrFail();
        $age->update(['sample_value' => null, 'required' => false]);
        $dto->fields()->create(['name' => 'coupon', 'type' => 'string', 'required' => false, 'nullable' => false]);
        $resourceField = Resource::where('source_key', 'schema:CustomerResource')->firstOrFail()->fields()->where('name', 'name')->firstOrFail();
        $resourceField->update(['description' => 'Our wording']);

        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged');

        $this->assertSame(['30', false], [$age->fresh()->sample_value, $age->fresh()->required]);
        $this->assertTrue($dto->fields()->where('name', 'coupon')->exists());
        $this->assertSame('Our wording', $resourceField->fresh()->description);
    }

    public function test_importing_again_updates_instead_of_duplicating_and_never_marks_removals(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);

        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 2, 'deleted' => 0, 'detached_steps' => 0])
            ->assertJsonPath('data.changes', []);

        // A file with only one of the two operations, the other one changed: the missing one is
        // left alone (a file import never marks removals), the changed one is updated in place.
        $paths = $this->spec()['paths'];
        unset($paths['/api/health']);
        $paths['/{tenant}/api/v1/customers']['get']['parameters'] = [['name' => 'page', 'in' => 'query', 'schema' => ['type' => 'integer']]];
        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 1, 'removed' => 0, 'unchanged' => 0, 'deleted' => 0, 'detached_steps' => 0]);

        $this->assertSame(2, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertNull(Endpoint::where('source_key', 'GET /api/health')->value('source_removed_at'));
        $this->assertSame('page', Endpoint::where('source_key', 'GET /{}/api/v1/customers')->firstOrFail()->query_params[0]['key']);
    }

    public function test_a_file_import_resets_edits_unless_override_is_off(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);
        $health = Endpoint::where('source_key', 'GET /api/health')->firstOrFail();

        $health->update(['name' => 'My health check', 'headers' => [['key' => 'X-Mine', 'value' => '1', 'enabled' => true]]]);
        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'unchanged');
        $this->assertSame('My health check', $health->fresh()->name);

        // Override is the default: the same file puts the endpoint back the way it imported it.
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary', ['added' => 0, 'changed' => 0, 'removed' => 0, 'unchanged' => 2, 'deleted' => 0, 'detached_steps' => 0]);
        $this->assertSame(['Health', null], [$health->fresh()->name, $health->fresh()->headers]);
    }

    public function test_a_file_import_into_a_project_with_an_integration_never_writes_the_team_layer(): void
    {
        // ADR 038: with an integration, imported rows are source-managed, override or not.
        ProjectIntegration::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);
        $health = Endpoint::where('source_key', 'GET /api/health')->firstOrFail();
        $headers = [['key' => 'X-Mine', 'value' => '1', 'enabled' => true]];
        $health->update(['name' => 'My health check', 'auth_type' => 'bearer', 'headers' => $headers]);

        // Without override the name still follows the file; the headers and auth people set stay.
        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'applied');
        $this->assertSame(['Health', 'bearer', $headers], [$health->fresh()->name, $health->fresh()->auth_type->value, $health->fresh()->headers]);

        // An override (the default) doesn't reach them either.
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);
        $this->assertSame(['Health', 'bearer', $headers], [$health->fresh()->name, $health->fresh()->auth_type->value, $health->fresh()->headers]);
    }

    public function test_a_file_import_generates_examples_only_in_a_project_with_an_integration(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);
        $this->assertSame(0, EndpointExample::count(), 'a project without an integration stays fully hand-made');

        // ADR 038 §2: generated examples are source layer, which every import writes.
        ProjectIntegration::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->owner->id]);
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);
        $index = EndpointExample::where('generated', true)
            ->where('endpoint_id', Endpoint::where('source_key', 'GET /{}/api/v1/customers')->value('id'))
            ->sole();
        $this->assertSame(['From contract', 200], [$index->name, $index->response_status_code]);
        $this->assertEquals([['id' => 1, 'name' => 'Sample name']], json_decode((string) json_encode($index->response_body), true));
    }

    public function test_a_file_import_never_touches_an_endpoints_saved_extraction_rules(): void
    {
        // ADR 034: extractions exist only in Postboy, so an import keeps them with or without override.
        $rules = [['json_path' => '$.status', 'variable_key' => 'health', 'scope' => 'env']];
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200);
        $health = Endpoint::where('source_key', 'GET /api/health')->firstOrFail();
        $health->update(['chain_rules' => $rules]);

        $this->actingAs($this->owner)->postJson($url, ['spec' => $this->spec()])->assertStatus(200)->assertJsonPath('data.status', 'applied');
        $this->assertEquals($rules, $health->fresh()->chain_rules, 'override (the default) keeps them');
        $this->actingAs($this->owner)->postJson($url, ['override' => false, 'spec' => $this->spec()])->assertStatus(200);
        $this->assertEquals($rules, $health->fresh()->chain_rules, 'override off keeps them');
    }

    public function test_a_file_import_updates_the_endpoints_a_push_created(): void
    {
        ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', 'pbi_test'),
            'created_by' => $this->owner->id,
        ]);
        $this->putJson('/api/integrations/rx/sync', ['spec' => $this->spec()], ['Authorization' => 'Bearer pbi_test'])->assertStatus(200);
        $ids = Endpoint::where('project_id', $this->project->id)->orderBy('source_key')->pluck('id')->all();

        $paths = $this->spec()['paths'];
        $paths['/api/health']['get']['parameters'] = [['name' => 'verbose', 'in' => 'query', 'schema' => ['type' => 'boolean']]];
        $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['dry_run' => false, 'source' => ['generator' => 'dedoc/scramble'], 'spec' => $this->spec($paths)])
            ->assertStatus(200)
            ->assertJsonPath('data.changes.0', ['key' => 'GET /api/health', 'change' => 'changed', 'name' => 'Health']);

        $this->assertSame($ids, Endpoint::where('project_id', $this->project->id)->orderBy('source_key')->pluck('id')->all());
        $manualPush = IntegrationContract::sole();
        $this->assertArrayNotHasKey('verbose', array_flip(array_column($manualPush->contract['endpoints']['GET /api/health']['query_params'], 'key')), 'a file import stores no contract (ADR 031 §1)');
    }

    public function test_a_dry_run_into_an_existing_project_reports_the_changes_and_keeps_nothing(): void
    {
        $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['dry_run' => true, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.project_id', $this->project->id)
            ->assertJsonPath('data.summary.added', 2)
            ->assertJsonCount(2, 'data.changes');

        $this->assertSame(0, Endpoint::where('project_id', $this->project->id)->count());
        $this->assertSame(0, Resource::where('project_id', $this->project->id)->count());
        $this->assertFalse(ProjectVariable::where('project_id', $this->project->id)->where('key', 'tenant')->exists());
    }

    public function test_an_import_into_a_new_project_creates_the_project_with_the_user_as_owner(): void
    {
        $response = $this->actingAs($this->owner)->postJson('/api/openapi-import', ['name' => 'ISupply RX', 'spec' => $this->spec()]);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', 'applied')
            ->assertJsonPath('data.summary.added', 2);

        $project = Project::where('name', 'ISupply RX')->firstOrFail();
        $response->assertJsonPath('data.project_id', $project->id);
        $this->assertSame($this->owner->id, $project->created_by);
        $this->assertSame('owner', ProjectMember::where('project_id', $project->id)->where('user_id', $this->owner->id)->value('role')?->value);
        $this->assertSame(['GET /api/health', 'GET /{}/api/v1/customers'], $this->sourcedEndpoints($project->id));
    }

    public function test_a_dry_run_into_a_new_project_keeps_no_project(): void
    {
        $this->actingAs($this->owner)
            ->postJson('/api/openapi-import', ['name' => 'ISupply RX', 'dry_run' => true, 'spec' => $this->spec()])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run')
            ->assertJsonPath('data.project_id', null)
            ->assertJsonPath('data.summary.added', 2);

        $this->assertFalse(Project::where('name', 'ISupply RX')->exists());
        $this->assertSame(0, Endpoint::count());
    }

    public function test_a_failed_import_into_a_new_project_leaves_no_project(): void
    {
        // A tag nested deeper than the folder limit makes the folder write fail after the project
        // was created, inside the same transaction. Two endpoints share the tag so it isn't collapsed.
        $paths = $this->spec()['paths'];
        $deepTag = implode('/', array_map(fn (int $i) => "L{$i}", range(1, 25)));
        $paths['/api/health']['get']['tags'] = [$deepTag];
        $paths['/api/other'] = ['get' => ['tags' => [$deepTag], 'responses' => ['204' => ['description' => '']]]];

        $this->actingAs($this->owner)
            ->postJson('/api/openapi-import', ['name' => 'ISupply RX', 'spec' => $this->spec($paths)])
            ->assertStatus(500)
            ->assertJsonPath('message', 'The import could not be applied.');

        $this->assertFalse(Project::where('name', 'ISupply RX')->exists());
    }

    // -------------------------------------------------------------------------
    // 401
    // -------------------------------------------------------------------------

    public function test_an_unauthenticated_import_is_rejected(): void
    {
        $this->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec()])->assertStatus(401);
        $this->postJson('/api/openapi-import', ['name' => 'RX', 'spec' => $this->spec()])->assertStatus(401);

        $this->assertSame(0, Endpoint::count());
    }

    // -------------------------------------------------------------------------
    // 404
    // -------------------------------------------------------------------------

    public function test_a_non_member_gets_404(): void
    {
        $this->actingAs(User::factory()->create())
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec()])
            ->assertStatus(404);

        $this->assertSame(0, Endpoint::count());
    }

    public function test_a_member_without_edit_rights_gets_404(): void
    {
        $viewer = $this->member('backend', ['edit_override' => false]);

        $this->actingAs($viewer)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $this->spec()])
            ->assertStatus(404);

        $this->assertSame(0, Endpoint::count());
    }

    // -------------------------------------------------------------------------
    // 413 / 422
    // -------------------------------------------------------------------------

    public function test_a_body_over_10_mb_is_rejected(): void
    {
        $spec = $this->spec();
        $spec['info']['description'] = str_repeat('a', 10 * 1024 * 1024);

        $this->actingAs($this->owner)
            ->postJson("/api/projects/{$this->project->id}/openapi-import", ['spec' => $spec])
            ->assertStatus(413);
    }

    public function test_the_body_is_validated(): void
    {
        $url = "/api/projects/{$this->project->id}/openapi-import";
        $this->actingAs($this->owner);

        $this->postJson($url, [])->assertStatus(422)->assertJsonValidationErrors('spec');
        $this->postJson($url, ['spec' => ['openapi' => '2.0', 'paths' => []]])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['spec' => 'The spec must be an OpenAPI 3.x document.']);
        $this->postJson($url, ['environment' => 'staging', 'spec' => $this->spec()])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['environment' => 'Only the integration push takes an environment.']);
        $this->postJson($url, ['override' => 'maybe', 'spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors('override');
        $this->postJson('/api/openapi-import', ['spec' => $this->spec()])->assertStatus(422)->assertJsonValidationErrors('name');

        $this->assertSame(0, Endpoint::count());
        $this->assertSame(1, Project::count());
    }
}
