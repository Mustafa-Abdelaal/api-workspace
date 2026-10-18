<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\IntegrationContract;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

// Each push source's stored contract (ADR 031 §6): GET /api/projects/{project}/source-environments,
// GET /api/endpoints/{endpoint}/source-environments and DELETE /api/integrations/{integration}/contracts/{contract}.
// None takes a body or query input, so there is no 422 tier.
class IntegrationContractControllerTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'pbi_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private const SHOW = 'GET /api/customers/{}';

    private const HEALTH = 'GET /api/health';

    private User $owner;

    private Project $project;

    private ProjectIntegration $integration;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = User::factory()->create();
        $this->project = $this->createOwnedProject($this->owner);
        $this->integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', self::TOKEN),
            'created_by' => $this->owner->id,
        ]);
    }

    private function addMember(Project $project, string $state = 'backend'): User
    {
        $user = User::factory()->create();
        ProjectMember::factory()->{$state}()->create(['project_id' => $project->id, 'user_id' => $user->id]);

        return $user;
    }

    /** Pushes the customer API to `$environment` (null: the Manual push); `$wallet` adds a field to
     *  CustomerResource, `$health` the health check. */
    private function push(?string $environment, bool $wallet = false, bool $health = false, array $source = []): TestResponse
    {
        $paths = [
            '/api/customers/{customer}' => ['get' => [
                'tags' => ['Customers'],
                'parameters' => [
                    ['name' => 'customer', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'integer']],
                    ['name' => 'include', 'in' => 'query', 'schema' => ['type' => 'string']],
                ],
                'responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => [
                    'type' => 'object',
                    'properties' => ['data' => ['$ref' => '#/components/schemas/CustomerResource'], 'meta' => ['type' => 'object']],
                    'required' => ['data'],
                ]]]]],
            ]],
        ];
        if ($health) {
            $paths['/api/health'] = ['get' => ['responses' => ['204' => ['description' => '']]]];
        }
        $customer = ['id' => ['type' => 'integer'], 'name' => ['type' => 'string']];
        if ($wallet) {
            $customer['wallet'] = ['type' => ['string', 'null']];
        }

        return $this->putJson('/api/integrations/rx/sync', [
            'environment' => $environment,
            'source' => $source ?: null,
            'spec' => [
                'openapi' => '3.1.0',
                'info' => ['title' => 'RX', 'version' => '1.0.0'],
                'paths' => $paths,
                'components' => ['schemas' => ['CustomerResource' => ['type' => 'object', 'properties' => $customer, 'required' => ['id']]]],
            ],
        ], ['Authorization' => 'Bearer '.self::TOKEN])->assertStatus(200);
    }

    private function contractOf(?string $environmentName): IntegrationContract
    {
        $environmentId = $environmentName === null
            ? null
            : Environment::where('project_id', $this->project->id)->get()->firstOrFail(fn (Environment $environment) => $environment->name === $environmentName)->id;

        return IntegrationContract::where('project_integration_id', $this->integration->id)->where('environment_id', $environmentId)->firstOrFail();
    }

    private function endpoint(string $key): Endpoint
    {
        return Endpoint::where('project_id', $this->project->id)->where('source_key', $key)->firstOrFail();
    }

    /** Another project whose integration stores a copy of `$contract` under its own production, so
     *  every endpoint key collides with this project's. */
    private function foreignCopyOf(IntegrationContract $contract): IntegrationContract
    {
        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        $otherIntegration = ProjectIntegration::factory()->create(['project_id' => $otherProject->id, 'key' => 'other', 'created_by' => $otherOwner->id]);

        return IntegrationContract::create([
            'project_integration_id' => $otherIntegration->id,
            'environment_id' => Environment::factory()->create(['project_id' => $otherProject->id, 'name' => 'production'])->id,
            'contract' => $contract->contract,
            'summary' => $contract->summary,
            'synced_at' => now()->addHour(),
        ]);
    }

    /** production, then development a minute later, which has `wallet` and the health check. */
    private function pushBoth(): void
    {
        $this->push('production', source: ['sha' => 'abc123', 'app_url' => 'https://rx.example.com']);
        $this->travel(1)->minutes();
        $this->push('development', wallet: true, health: true);
    }

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/source-environments
    // -------------------------------------------------------------------------

    public function test_any_member_reads_the_contracts_and_where_each_endpoint_is(): void
    {
        $this->pushBoth();
        $production = $this->contractOf('production');
        $development = $this->contractOf('development');
        $this->foreignCopyOf($development);
        $viewer = $this->addMember($this->project, 'qa');

        $response = $this->actingAs($viewer)->getJson("/api/projects/{$this->project->id}/source-environments")
            ->assertStatus(200)
            ->assertJsonCount(2, 'data.contracts')
            ->assertJsonPath('data.contracts.0.id', $development->id)
            ->assertJsonPath('data.contracts.0.environment.name', 'development')
            ->assertJsonPath('data.contracts.0.source', null)
            ->assertJsonPath('data.contracts.1.id', $production->id)
            ->assertJsonPath('data.contracts.1.environment', ['id' => $production->environment_id, 'name' => 'production'])
            ->assertJsonPath('data.contracts.1.source', ['sha' => 'abc123', 'app_url' => 'https://rx.example.com'])
            ->assertJsonPath('data.contracts.1.summary', ['added' => 1, 'changed' => 0, 'deleted' => 0, 'removed' => 0, 'unchanged' => 0, 'detached_steps' => 0]) // MySQL's JSON key order
            ->assertJsonMissingPath('data.contracts.0.contract');

        $endpoints = collect($response->json('data.endpoints'))->keyBy('key');
        $this->assertEqualsCanonicalizing([self::SHOW, self::HEALTH], $endpoints->keys()->all());
        $this->assertSame([$development->id], array_column($endpoints[self::HEALTH]['contracts'], 'id'));
        $show = collect($endpoints[self::SHOW]['contracts'])->pluck('compare_hash', 'id');
        $this->assertEqualsCanonicalizing([$development->id, $production->id], $show->keys()->all());
        $this->assertSame($production->contract['endpoints'][self::SHOW]['compare_hash'], $show[$production->id]);
        $this->assertNotSame($show[$production->id], $show[$development->id], 'wallet differs');
    }

    public function test_the_manual_push_is_a_contract_without_an_environment(): void
    {
        $this->push(null);

        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/source-environments")
            ->assertStatus(200)
            ->assertJsonCount(1, 'data.contracts')
            ->assertJsonPath('data.contracts.0.environment', null)
            ->assertJsonPath('data.endpoints.0.key', self::SHOW);
    }

    /** A contract can run to megabytes (a 348-endpoint push), and a MySQL sort carries the whole row,
     *  so a server with a small sort buffer fails the read with "Out of sort memory" (1038). */
    public function test_reading_the_contracts_never_sorts_them_in_the_database(): void
    {
        $this->pushBoth();
        DB::enableQueryLog();

        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/source-environments")->assertStatus(200);
        $this->actingAs($this->owner)->getJson('/api/endpoints/'.$this->endpoint(self::SHOW)->id.'/source-environments')->assertStatus(200);

        $reads = collect(DB::getQueryLog())->pluck('query')
            ->filter(fn (string $sql) => str_contains($sql, 'from `integration_contracts`'));
        $this->assertNotEmpty($reads);
        $this->assertSame([], $reads->filter(fn (string $sql) => str_contains($sql, 'order by'))->values()->all());
    }

    public function test_a_project_without_contracts_returns_empty_lists(): void
    {
        $this->actingAs($this->owner)->getJson("/api/projects/{$this->project->id}/source-environments")
            ->assertStatus(200)
            ->assertExactJson(['data' => ['contracts' => [], 'endpoints' => []]]);
    }

    public function test_reading_the_project_requires_authentication(): void
    {
        $this->getJson("/api/projects/{$this->project->id}/source-environments")->assertStatus(401);
    }

    public function test_a_non_member_cannot_read_the_project(): void
    {
        $this->push('production');

        $this->actingAs(User::factory()->create())->getJson("/api/projects/{$this->project->id}/source-environments")
            ->assertStatus(404);
    }

    // -------------------------------------------------------------------------
    // GET /api/endpoints/{endpoint}/source-environments
    // -------------------------------------------------------------------------

    public function test_a_member_reads_one_endpoint_in_each_contract_that_has_it(): void
    {
        $this->pushBoth();
        $this->foreignCopyOf($this->contractOf('development'));
        $viewer = $this->addMember($this->project, 'frontend');

        $this->actingAs($viewer)->getJson('/api/endpoints/'.$this->endpoint(self::SHOW)->id.'/source-environments')
            ->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $this->contractOf('development')->id)
            ->assertJsonPath('data.0.environment.name', 'development')
            ->assertJsonPath('data.0.compare_hash', $this->contractOf('development')->contract['endpoints'][self::SHOW]['compare_hash'])
            ->assertJsonPath('data.0.method', 'GET')
            ->assertJsonPath('data.0.path', '/api/customers/:customer')
            ->assertJsonPath('data.0.path_params', ['customer'])
            ->assertJsonPath('data.0.query_params', [['key' => 'include', 'required' => false]])
            ->assertJsonPath('data.0.request_fields', [])
            ->assertJsonPath('data.0.response_resource_key', 'schema:CustomerResource')
            ->assertJsonPath('data.0.response_shape', 'single')
            ->assertJsonPath('data.0.response_wrapped', true)
            ->assertJsonPath('data.0.response_fields', [['name' => 'meta', 'type' => 'object', 'required' => false, 'nullable' => false]])
            ->assertJsonPath('data.0.resource_fields', [
                ['name' => 'id', 'type' => 'integer', 'required' => true, 'nullable' => false],
                ['name' => 'name', 'type' => 'string', 'required' => false, 'nullable' => false],
                ['name' => 'wallet', 'type' => 'string', 'required' => false, 'nullable' => true],
            ])
            ->assertJsonPath('data.1.environment.name', 'production')
            ->assertJsonPath('data.1.source', ['sha' => 'abc123', 'app_url' => 'https://rx.example.com'])
            ->assertJsonCount(2, 'data.1.resource_fields');

        $this->actingAs($viewer)->getJson('/api/endpoints/'.$this->endpoint(self::HEALTH)->id.'/source-environments')
            ->assertStatus(200)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.environment.name', 'development')
            ->assertJsonPath('data.0.response_resource_key', null)
            ->assertJsonPath('data.0.resource_fields', []);
    }

    public function test_an_endpoint_no_import_made_has_no_contracts(): void
    {
        $this->push('production');
        $handMade = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)->getJson("/api/endpoints/{$handMade->id}/source-environments")
            ->assertStatus(200)
            ->assertExactJson(['data' => []]);
    }

    public function test_reading_an_endpoint_requires_authentication(): void
    {
        $this->push('production');

        $this->getJson('/api/endpoints/'.$this->endpoint(self::SHOW)->id.'/source-environments')->assertStatus(401);
    }

    public function test_a_non_member_cannot_read_an_endpoint(): void
    {
        $this->push('production');

        $this->actingAs(User::factory()->create())->getJson('/api/endpoints/'.$this->endpoint(self::SHOW)->id.'/source-environments')
            ->assertStatus(404);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/integrations/{integration}/contracts/{contract}
    // -------------------------------------------------------------------------

    public function test_the_owner_removes_a_contract_and_only_keys_no_other_contract_has_are_deleted(): void
    {
        $this->pushBoth();
        $development = $this->contractOf('development');

        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$development->id}")
            ->assertStatus(204);

        $this->assertModelMissing($development);
        $this->assertFalse(Endpoint::where('source_key', self::HEALTH)->exists(), 'only development had it (ADR 037 §5)');
        $this->assertNull($this->endpoint(self::SHOW)->source_removed_at, 'production still has it');
        $this->assertNotNull(Environment::find($development->environment_id), 'the environment stays');
    }

    public function test_every_synced_row_no_remaining_contract_has_is_deleted_but_hand_made_rows_stay(): void
    {
        $this->pushBoth();
        // A row no contract has, e.g. from a file import after the pushes, and a hand-made one.
        $orphan = Endpoint::factory()->create(['project_id' => $this->project->id, 'source_key' => 'GET /api/orphan']);
        $manual = Endpoint::factory()->create(['project_id' => $this->project->id]);

        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('development')->id}")
            ->assertStatus(204);

        $this->assertFalse(Endpoint::where('source_key', self::HEALTH)->exists());
        $this->assertNull($orphan->fresh());
        $this->assertModelExists($manual);
    }

    public function test_a_row_still_marked_removed_is_deleted(): void
    {
        $this->pushBoth();
        $this->push('production', health: true);
        // Marked "Removed from source" before sync deleted (ADR 037 §5).
        $this->endpoint(self::HEALTH)->update(['source_removed_at' => now()->subDay()]);
        $this->push('development', wallet: true);

        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}")
            ->assertStatus(204);

        $this->assertFalse(Endpoint::where('source_key', self::HEALTH)->exists());
    }

    public function test_removing_the_last_contract_deletes_nothing(): void
    {
        $this->push('production', health: true);

        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}")
            ->assertStatus(204);

        $this->assertSame(0, IntegrationContract::count());
        $this->assertSame(2, Endpoint::where('project_id', $this->project->id)->count());
    }

    public function test_allow_mass_delete_must_be_a_boolean(): void
    {
        $this->push('production');

        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}?allow_mass_delete=maybe")
            ->assertStatus(422)
            ->assertJsonValidationErrors('allow_mass_delete');
        $this->assertSame(1, IntegrationContract::count());
    }

    public function test_removing_a_contract_requires_authentication(): void
    {
        $this->push('production');

        $this->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}")
            ->assertStatus(401);
        $this->assertSame(1, IntegrationContract::count());
    }

    public function test_a_member_who_is_not_the_owner_cannot_remove_a_contract(): void
    {
        $this->push('production');
        $editor = $this->addMember($this->project, 'backend');

        $this->actingAs($editor)->deleteJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}")
            ->assertStatus(404);
        $this->assertSame(1, IntegrationContract::count());
    }

    public function test_a_contract_under_another_integration_is_not_found(): void
    {
        $this->push('production');
        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        $otherIntegration = ProjectIntegration::factory()->create(['project_id' => $otherProject->id, 'key' => 'other', 'created_by' => $otherOwner->id]);
        $foreign = $this->contractOf('production');

        // The other project's owner names their own integration with this project's contract.
        $this->actingAs($otherOwner)->deleteJson("/api/integrations/{$otherIntegration->id}/contracts/{$foreign->id}")
            ->assertStatus(404);
        // And this project's owner can't reach the other integration at all.
        $this->actingAs($this->owner)->deleteJson("/api/integrations/{$otherIntegration->id}/contracts/{$foreign->id}")
            ->assertStatus(404);
        $this->assertModelExists($foreign);
    }

    // -------------------------------------------------------------------------
    // GET /api/integrations/{integration}/contracts/{contract}/removal-preview
    // -------------------------------------------------------------------------

    public function test_the_owner_previews_what_removing_a_contract_deletes_and_nothing_changes(): void
    {
        $this->pushBoth();
        $development = $this->contractOf('development');

        $this->actingAs($this->owner)->getJson("/api/integrations/{$this->integration->id}/contracts/{$development->id}/removal-preview")
            ->assertStatus(200)
            ->assertJsonPath('data.deleted', [['key' => self::HEALTH, 'name' => $this->endpoint(self::HEALTH)->name]])
            ->assertJsonPath('data.detached_steps', [])
            ->assertJsonPath('data.synced', 2)
            ->assertJsonPath('data.mass_delete', false);

        $this->assertModelExists($development);
        $this->assertNotNull($this->endpoint(self::HEALTH));
    }

    public function test_previewing_a_removal_requires_authentication(): void
    {
        $this->push('production');

        $this->getJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}/removal-preview")
            ->assertStatus(401);
    }

    public function test_only_the_owner_previews_a_removal(): void
    {
        $this->push('production');
        $editor = $this->addMember($this->project, 'backend');

        $this->actingAs($editor)->getJson("/api/integrations/{$this->integration->id}/contracts/{$this->contractOf('production')->id}/removal-preview")
            ->assertStatus(404);
    }

    public function test_a_contract_under_another_integration_has_no_preview(): void
    {
        $this->push('production');
        $otherOwner = User::factory()->create();
        $otherProject = $this->createOwnedProject($otherOwner);
        $otherIntegration = ProjectIntegration::factory()->create(['project_id' => $otherProject->id, 'key' => 'other', 'created_by' => $otherOwner->id]);

        $this->actingAs($otherOwner)->getJson("/api/integrations/{$otherIntegration->id}/contracts/{$this->contractOf('production')->id}/removal-preview")
            ->assertStatus(404);
        $this->assertSame(1, IntegrationContract::count());
    }
}
