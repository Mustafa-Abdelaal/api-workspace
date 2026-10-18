<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Environment;
use App\Models\EnvironmentSelection;
use App\Models\EnvironmentVariable;
use App\Models\Field;
use App\Models\IntegrationContract;
use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\RequestDTO;
use App\Models\Resource;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

// Private local environments (ADR 037 §3, F21): a member's `local` environment, its contract and the
// endpoints and Resources only it has are visible to that member alone. Another member who may edit
// (Backend) and a QA member get 404 for each of them and never see them in a list.
class LocalEnvironmentVisibilityTest extends TestCase
{
    use RefreshDatabase;

    private const PROJECT_CODE = 'pbi_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private const ALICE_CODE = 'pbu_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private User $owner;

    private User $alice;

    private User $bob;

    private User $qa;

    private Project $project;

    private ProjectIntegration $integration;

    private Environment $local;

    private Endpoint $localEndpoint;

    private Resource $localResource;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create();
        $this->project = $this->createOwnedProject($this->owner);
        $this->integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', self::PROJECT_CODE),
            'created_by' => $this->owner->id,
        ]);
        $this->alice = User::factory()->create(['name' => 'Alice']);
        $this->bob = User::factory()->create();
        $this->qa = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $this->alice->id]);
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $this->bob->id]);
        ProjectMember::factory()->qa()->create(['project_id' => $this->project->id, 'user_id' => $this->qa->id]);
        IntegrationUserToken::factory()->create([
            'project_integration_id' => $this->integration->id,
            'user_id' => $this->alice->id,
            'token_hash' => hash('sha256', self::ALICE_CODE),
        ]);

        // Shared: development has the health check. Alice's branch adds a branches endpoint
        // returning a BranchResource nobody else has.
        $this->push(self::PROJECT_CODE, ['environment' => 'development', 'spec' => $this->spec(false)]);
        $this->push(self::ALICE_CODE, ['spec' => $this->spec(true)]);

        $this->local = Environment::where('owner_id', $this->alice->id)->sole();
        $this->localEndpoint = Endpoint::where('source_key', 'GET /api/v1/branches')->sole();
        $this->localResource = Resource::where('name', 'BranchResource')->sole();
        $this->actingAs($this->alice)->postJson("/api/environments/{$this->local->id}/activate")->assertOk();
    }

    private function push(string $code, array $body): void
    {
        $this->putJson('/api/integrations/rx/sync', $body, ['Authorization' => 'Bearer '.$code])->assertOk();
    }

    private function spec(bool $withBranches): array
    {
        $paths = ['/api/health' => ['get' => ['responses' => ['204' => ['description' => '']]]]];
        if ($withBranches) {
            $paths['/api/v1/branches'] = ['get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
                'type' => 'object',
                'properties' => ['data' => ['$ref' => '#/components/schemas/BranchResource']],
            ]]]]]]];
        }

        return [
            'openapi' => '3.1.0',
            'info' => ['title' => 'RX', 'version' => '1.0.0'],
            'paths' => $paths,
            'components' => ['schemas' => ['BranchResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]]]],
        ];
    }

    /** @return list<User> */
    private function others(): array
    {
        return [$this->bob, $this->qa];
    }

    public function test_the_push_built_alices_private_rows(): void
    {
        $this->assertSame($this->alice->id, $this->localEndpoint->local_owner_id);
        $this->assertSame($this->alice->id, $this->localResource->local_owner_id);
        $this->assertNull(Endpoint::where('source_key', 'GET /api/health')->sole()->local_owner_id);
    }

    public function test_alice_sees_her_local_environment_and_rows(): void
    {
        $this->actingAs($this->alice)->getJson("/api/projects/{$this->project->id}/environments")
            ->assertOk()
            ->assertJsonFragment(['id' => $this->local->id, 'name' => 'local', 'is_local' => true, 'is_active' => true]);
        $this->actingAs($this->alice)->getJson("/api/projects/{$this->project->id}/endpoints")
            ->assertOk()
            ->assertJsonFragment(['id' => $this->localEndpoint->id]);
        $this->actingAs($this->alice)->getJson("/api/endpoints/{$this->localEndpoint->id}")->assertOk();
        $this->actingAs($this->alice)->getJson("/api/resources/{$this->localResource->id}")->assertOk();
        $this->assertCount(2, $this->actingAs($this->alice)->getJson("/api/projects/{$this->project->id}/source-environments")->json('data.contracts'));
    }

    public function test_other_members_do_not_see_the_local_environment(): void
    {
        foreach ($this->others() as $user) {
            $environments = $this->actingAs($user)->getJson("/api/projects/{$this->project->id}/environments")->assertOk()->json('data');
            $this->assertSame(['development'], array_column($environments, 'name'));
            $this->assertSame([false], array_unique(array_column($environments, 'is_local')));

            $this->actingAs($user)->getJson("/api/environments/{$this->local->id}")->assertNotFound();
            $this->actingAs($user)->getJson("/api/environments/{$this->local->id}/variables")->assertNotFound();
            $this->actingAs($user)->getJson("/api/environments/{$this->local->id}/auth-config")->assertNotFound();
            $this->actingAs($user)->postJson("/api/environments/{$this->local->id}/activate")->assertNotFound();
            $variable = EnvironmentVariable::factory()->create(['environment_id' => $this->local->id, 'key' => 'secret_'.$user->id]);
            $this->actingAs($user)->getJson("/api/environment-variables/{$variable->id}")->assertNotFound();
            $this->actingAs($user)->postJson("/api/projects/{$this->project->id}/variable-overrides", [
                'key' => 'token', 'value' => 'x', 'environment_id' => $this->local->id,
            ])->assertNotFound();
        }
        $this->assertSame(1, EnvironmentSelection::where('environment_id', $this->local->id)->count());
    }

    public function test_other_members_do_not_see_local_only_endpoints_or_resources(): void
    {
        foreach ($this->others() as $user) {
            $endpoints = $this->actingAs($user)->getJson("/api/projects/{$this->project->id}/endpoints")->assertOk()->json('data');
            $this->assertSame(['GET /api/health'], array_column(array_column($endpoints, 'source'), 'key'));
            $resources = $this->actingAs($user)->getJson("/api/projects/{$this->project->id}/resources")->assertOk()->json('data');
            $this->assertNotContains($this->localResource->id, array_column($resources, 'id'));

            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}")->assertNotFound();
            $this->actingAs($user)->putJson("/api/endpoints/{$this->localEndpoint->id}", ['name' => 'Mine now'])->assertNotFound();
            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}/dto")->assertNotFound();
            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}/examples")->assertNotFound();
            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}/history")->assertNotFound();
            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}/response-fields")->assertNotFound();
            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}/source-environments")->assertNotFound();
            $this->actingAs($user)->getJson("/api/resources/{$this->localResource->id}")->assertNotFound();
            $this->actingAs($user)->getJson("/api/resources/{$this->localResource->id}/fields")->assertNotFound();
            $this->actingAs($user)->getJson("/api/resources/{$this->localResource->id}/usages")->assertNotFound();
            $field = $this->localResource->fields()->firstOrFail();
            $this->actingAs($user)->deleteJson("/api/fields/{$field->id}")->assertNotFound();
        }
        $this->assertSame($this->localEndpoint->name, $this->localEndpoint->fresh()->name);
    }

    public function test_other_members_do_not_see_the_local_contract(): void
    {
        foreach ([...$this->others(), $this->owner] as $user) {
            $sources = $this->actingAs($user)->getJson("/api/projects/{$this->project->id}/source-environments")->assertOk()->json('data');
            $this->assertSame(['development'], array_column(array_column($sources['contracts'], 'environment'), 'name'));
            $this->assertSame(['GET /api/health'], array_column($sources['endpoints'], 'key'));
        }

        $localContract = IntegrationContract::where('environment_id', $this->local->id)->sole();
        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$localContract->id}")->assertNotFound();
        $this->assertTrue(IntegrationContract::whereKey($localContract->id)->exists());
    }

    public function test_variable_keys_of_a_local_environment_stay_private(): void
    {
        $development = Environment::where('project_id', $this->project->id)->where('name', 'development')->sole();

        $this->actingAs($this->alice)->postJson("/api/environments/{$this->local->id}/variables", ['key' => 'my_laptop_secret', 'value' => 'x'])->assertCreated();
        $this->assertFalse(EnvironmentVariable::where('environment_id', $development->id)->where('key', 'my_laptop_secret')->exists());

        // A shared key still reaches the local environment, which mirrors the shared key set.
        $this->actingAs($this->bob)->postJson("/api/environments/{$development->id}/variables", ['key' => 'api_key', 'value' => 'y'])->assertCreated();
        $this->assertTrue(EnvironmentVariable::where('environment_id', $this->local->id)->where('key', 'api_key')->exists());

        // A shared environment created later doesn't copy local keys either.
        $staging = $this->actingAs($this->bob)->postJson("/api/projects/{$this->project->id}/environments", ['name' => 'staging'])->assertCreated()->json('data.id');
        $this->assertSame(['api_key'], EnvironmentVariable::where('environment_id', $staging)->pluck('key')->all());
    }

    public function test_a_workflow_step_bound_to_a_local_only_endpoint_is_labelled_for_everyone(): void
    {
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->alice->id]);
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'endpoint_id' => $this->localEndpoint->id]);
        $shared = Endpoint::where('source_key', 'GET /api/health')->sole();
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'endpoint_id' => $shared->id, 'sort_order' => 1]);

        foreach ([$this->alice, ...$this->others()] as $user) {
            $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}")
                ->assertOk()
                ->assertJsonPath('data.steps.0.endpoint_private_to', 'Alice')
                ->assertJsonPath('data.steps.1.endpoint_private_to', null);
        }
    }

    public function test_removing_a_member_deletes_their_local_environment_rows_and_selection(): void
    {
        $member = ProjectMember::where('project_id', $this->project->id)->where('user_id', $this->alice->id)->sole();

        $this->actingAs($this->owner)->deleteJson("/api/members/{$member->id}")->assertNoContent();

        $this->assertFalse(Environment::whereKey($this->local->id)->exists());
        $this->assertFalse(IntegrationContract::where('environment_id', $this->local->id)->exists());
        $this->assertFalse(Endpoint::whereKey($this->localEndpoint->id)->exists());
        $this->assertFalse(Resource::whereKey($this->localResource->id)->exists());
        $this->assertSame(0, EnvironmentSelection::where('project_id', $this->project->id)->where('user_id', $this->alice->id)->count());
        $this->assertTrue(Endpoint::where('source_key', 'GET /api/health')->exists());
    }

    public function test_a_local_environment_keeps_its_name_and_local_is_reserved(): void
    {
        $this->actingAs($this->alice)->putJson("/api/environments/{$this->local->id}", ['name' => 'production'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
        $this->actingAs($this->alice)->putJson("/api/environments/{$this->local->id}", ['name' => 'local'])->assertOk();
        $this->assertSame('local', $this->local->fresh()->name);

        $this->actingAs($this->bob)->postJson("/api/projects/{$this->project->id}/environments", ['name' => 'local'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
        $development = Environment::where('project_id', $this->project->id)->where('name', 'development')->sole();
        $this->actingAs($this->bob)->putJson("/api/environments/{$development->id}", ['name' => 'local'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
        $this->assertSame('development', $development->fresh()->name);
    }

    public function test_the_owner_sees_their_local_only_endpoint_marked(): void
    {
        $endpoints = collect($this->actingAs($this->alice)->getJson("/api/projects/{$this->project->id}/endpoints")->json('data'))->keyBy('id');
        $this->assertTrue($endpoints[$this->localEndpoint->id]['is_local']);
        $this->assertFalse($endpoints->firstWhere('source.key', 'GET /api/health')['is_local']);
    }

    public function test_other_members_cannot_reach_local_dtos_examples_or_bulk_auth(): void
    {
        $dto = RequestDTO::factory()->create(['endpoint_id' => $this->localEndpoint->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $this->localEndpoint->id]);

        foreach ($this->others() as $user) {
            $dtos = $this->actingAs($user)->getJson("/api/projects/{$this->project->id}/dtos")->assertOk()->json('data');
            $this->assertNotContains($dto->id, array_column($dtos, 'id'));
            $this->actingAs($user)->getJson("/api/dtos/{$dto->id}/fields")->assertNotFound();
            $this->actingAs($user)->getJson("/api/endpoints/{$this->localEndpoint->id}/examples/{$example->id}")->assertNotFound();
        }
        $this->assertContains($dto->id, array_column($this->actingAs($this->alice)->getJson("/api/projects/{$this->project->id}/dtos")->json('data'), 'id'));

        $shared = Endpoint::where('source_key', 'GET /api/health')->sole();
        $this->actingAs($this->bob)->patchJson("/api/projects/{$this->project->id}/endpoints/bulk-auth", [
            'endpoint_ids' => [$shared->id, $this->localEndpoint->id],
            'auth_type' => 'none',
            'auth_config' => null,
        ])->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame('none', $shared->fresh()->auth_type->value);
        $this->assertNotSame('none', $this->localEndpoint->fresh()->auth_type->value);
    }

    public function test_shared_rows_cannot_link_another_members_local_rows(): void
    {
        $step = fn (string $endpointId) => ['label' => 'Branches', 'method' => 'GET', 'url' => '/api/v1/branches', 'sort_order' => 0, 'endpoint_id' => $endpointId];

        $this->actingAs($this->bob)->postJson("/api/projects/{$this->project->id}/scenario-suites", ['name' => 'Bob', 'steps' => [$step($this->localEndpoint->id)]])
            ->assertStatus(422);
        $suite = $this->actingAs($this->alice)->postJson("/api/projects/{$this->project->id}/scenario-suites", ['name' => 'Alice', 'steps' => [$step($this->localEndpoint->id)]])
            ->assertCreated()
            ->assertJsonPath('data.steps.0.endpoint_private_to', 'Alice')
            ->json('data.id');
        // A teammate can still save the suite with Alice's step in it.
        $this->actingAs($this->bob)->putJson("/api/scenario-suites/{$suite}", ['name' => 'Alice & Bob', 'steps' => [$step($this->localEndpoint->id)]])->assertOk();

        $shared = Endpoint::where('source_key', 'GET /api/health')->sole();
        $this->actingAs($this->alice)->putJson("/api/endpoints/{$shared->id}", ['resource_id' => $this->localResource->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
        $development = Environment::where('project_id', $this->project->id)->where('name', 'development')->sole();
        $this->actingAs($this->alice)->putJson("/api/environments/{$development->id}/auth-config", ['login_endpoint_id' => $this->localEndpoint->id])
            ->assertStatus(422);
    }

    public function test_a_shared_push_makes_an_inline_response_resource_shared(): void
    {
        $inline = ['/api/v1/regions' => ['get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
            'type' => 'object',
            'properties' => ['code' => ['type' => 'string']],
        ]]]]]]]];
        $spec = fn () => ['openapi' => '3.1.0', 'info' => ['title' => 'RX', 'version' => '1.0.0'], 'paths' => $inline];
        $this->push(self::ALICE_CODE, ['spec' => $spec()]);
        $endpoint = Endpoint::where('source_key', 'GET /api/v1/regions')->sole();
        $this->assertNotNull($endpoint->resource_id);
        $this->assertSame($this->alice->id, Resource::findOrFail($endpoint->resource_id)->local_owner_id);

        $this->push(self::PROJECT_CODE, ['environment' => 'development', 'override' => false, 'spec' => $spec()]);

        $this->assertNull($endpoint->fresh()->local_owner_id);
        $this->assertNull(Resource::findOrFail($endpoint->resource_id)->local_owner_id);
        $this->actingAs($this->bob)->getJson("/api/resources/{$endpoint->resource_id}")->assertOk();
    }

    public function test_deleting_an_account_deletes_its_local_work(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);

        $this->actingAs($admin)->deleteJson("/api/admin/users/{$this->alice->id}")->assertNoContent();

        $this->assertFalse(Resource::whereKey($this->localResource->id)->exists());
        $this->assertFalse(Endpoint::whereKey($this->localEndpoint->id)->exists());
        $this->assertFalse(Environment::whereKey($this->local->id)->exists());
        $this->assertSame(0, Field::where('fieldable_id', $this->localResource->id)->count());
    }
}
