<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\EnvironmentAuthConfig;
use App\Models\EnvironmentSelection;
use App\Models\EnvironmentVariable;
use App\Models\IntegrationContract;
use App\Models\IntegrationUserToken;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\ProjectMember;
use App\Models\Resource;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;
use App\Models\VariableOverride;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Local environments expire 24 hours after their last push (ADR 037 §4, F23): every personal push
 *  records `last_pushed_at`, and the hourly `environments:prune-local` deletes each local environment
 *  idle for 24 hours or more, with everything that hangs off it, through the sync delete path. */
class LocalEnvironmentExpiryTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'pbi_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private const PERSONAL = 'pbu_0123456789abcdefghijklmnopqrstuvwxyzABCD';

    private User $owner;

    private User $member;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo(now()->startOfSecond());
        $this->owner = User::factory()->create(['name' => 'Olivia']);
        $this->member = User::factory()->create(['name' => 'Bea']);
        $this->project = $this->createOwnedProject($this->owner);
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $this->member->id]);
        $integration = ProjectIntegration::factory()->create([
            'project_id' => $this->project->id,
            'key' => 'rx',
            'token_hash' => hash('sha256', self::TOKEN),
            'created_by' => $this->owner->id,
        ]);
        IntegrationUserToken::factory()->create(['project_integration_id' => $integration->id, 'user_id' => $this->member->id, 'token_hash' => hash('sha256', self::PERSONAL)]);
    }

    private function push(array $paths, string $token = self::PERSONAL, array $body = []): TestResponse
    {
        return $this->putJson('/api/integrations/rx/sync', [
            ...$body,
            'spec' => [
                'openapi' => '3.1.0',
                'info' => ['title' => 'RX', 'version' => '1.0.0'],
                'paths' => $paths,
                'components' => ['schemas' => [
                    'MineResource' => ['type' => 'object', 'properties' => ['id' => ['type' => 'integer']]],
                ]],
            ],
        ], ['Authorization' => 'Bearer '.$token]);
    }

    /** A shared endpoint the project code pushes, and a local-only one with a Resource only it uses. */
    private function pushBoth(): void
    {
        $this->push(['/api/shared' => ['get' => ['responses' => ['204' => ['description' => '']]]]], self::TOKEN, ['environment' => 'production'])
            ->assertStatus(200);
        $this->push([
            '/api/shared' => ['get' => ['responses' => ['204' => ['description' => '']]]],
            '/api/mine' => ['get' => ['responses' => ['200' => ['description' => '', 'content' => ['application/json' => ['schema' => ['$ref' => '#/components/schemas/MineResource']]]]]]],
        ])->assertStatus(200);
    }

    private function localEnvironment(): ?Environment
    {
        return Environment::where('project_id', $this->project->id)->where('owner_id', $this->member->id)->first();
    }

    private function endpoint(string $key): ?Endpoint
    {
        return Endpoint::where('project_id', $this->project->id)->where('source_key', $key)->first();
    }

    private function prune(int $expected): void
    {
        $this->artisan('environments:prune-local')
            ->expectsOutput("Deleted {$expected} expired local ".($expected === 1 ? 'environment' : 'environments').'.')
            ->assertSuccessful();
    }

    public function test_every_personal_push_records_when_it_landed_and_the_environment_says_when_it_expires(): void
    {
        $this->pushBoth();
        $this->assertEquals(now(), $this->localEnvironment()->last_pushed_at);

        $this->travel(5)->hours();
        $this->push(['/api/mine' => ['get' => ['responses' => ['204' => ['description' => '']]]]])->assertStatus(200);
        $this->assertEquals(now(), $this->localEnvironment()->last_pushed_at);

        $this->actingAs($this->member)->getJson("/api/projects/{$this->project->id}/environments")
            ->assertStatus(200)
            ->assertJsonPath('data.0.name', 'local')
            ->assertJsonPath('data.0.expires_at', now()->addHours(24)->toJSON())
            ->assertJsonPath('data.1.name', 'production')
            ->assertJsonPath('data.1.expires_at', null);
    }

    public function test_a_dry_run_does_not_restart_the_clock(): void
    {
        $this->pushBoth();
        $pushedAt = now()->copy();

        $this->travel(5)->hours();
        $this->push(['/api/mine' => ['get' => ['responses' => ['204' => ['description' => '']]]]], body: ['dry_run' => true])
            ->assertStatus(200)
            ->assertJsonPath('data.status', 'dry_run');

        $this->assertEquals($pushedAt, $this->localEnvironment()->last_pushed_at);
    }

    public function test_a_local_environment_idle_for_25_hours_is_deleted_with_everything_that_hangs_off_it(): void
    {
        $this->pushBoth();
        $local = $this->localEnvironment();
        $mine = $this->endpoint('GET /api/mine');
        $shared = $this->endpoint('GET /api/shared');
        $this->assertSame($this->member->id, $mine->local_owner_id);
        $mineResource = Resource::where('project_id', $this->project->id)->where('source_key', 'schema:MineResource')->firstOrFail();
        $this->assertSame($this->member->id, $mineResource->local_owner_id);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $local->id]);
        $auth = EnvironmentAuthConfig::factory()->create(['environment_id' => $local->id]);
        $override = VariableOverride::factory()->create(['project_id' => $this->project->id, 'user_id' => $this->member->id, 'environment_id' => $local->id]);
        $everywhere = VariableOverride::factory()->create(['project_id' => $this->project->id, 'user_id' => $this->member->id, 'environment_id' => null, 'key' => 'everywhere']);
        $this->actingAs($this->member)->postJson("/api/environments/{$local->id}/activate")->assertStatus(200);
        $production = Environment::where('project_id', $this->project->id)->where('name', 'production')->firstOrFail();
        $this->actingAs($this->owner)->postJson("/api/environments/{$production->id}/activate")->assertStatus(200);
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->member->id]);
        $step = ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'endpoint_id' => $mine->id, 'method' => 'GET', 'url' => '/api/mine']);

        $this->travel(25)->hours();
        $this->prune(1);

        $this->assertModelMissing($local);
        $this->assertModelMissing($variable);
        $this->assertModelMissing($auth);
        $this->assertModelMissing($override);
        $this->assertModelExists($everywhere);
        $this->assertFalse(IntegrationContract::where('environment_id', $local->id)->exists());
        $this->assertFalse(EnvironmentSelection::where('user_id', $this->member->id)->where('project_id', $this->project->id)->exists());
        $this->assertModelMissing($mine);
        $this->assertModelMissing($mineResource);
        $this->assertSame([null, 'GET /api/mine'], [$step->fresh()->endpoint_id, $step->fresh()->detached_from]);

        // Shared work, and another member's selection of a shared environment, stay.
        $this->assertModelExists($shared);
        $this->assertModelExists($production);
        $this->assertTrue(EnvironmentSelection::where('user_id', $this->owner->id)->where('environment_id', $production->id)->exists());
        $this->assertTrue(IntegrationContract::where('environment_id', $production->id)->exists());
        $this->assertModelExists($this->member->fresh());

        // The member falls back to no selection.
        $this->actingAs($this->member)->getJson("/api/projects/{$this->project->id}/environments")
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.is_active', false);
    }

    public function test_a_local_environment_idle_for_23_hours_is_kept(): void
    {
        $this->pushBoth();

        $this->travel(23)->hours();
        $this->prune(0);

        $this->assertNotNull($this->localEnvironment());
        $this->assertNotNull($this->endpoint('GET /api/mine'));
    }

    public function test_a_push_restarts_the_24_hours(): void
    {
        $this->pushBoth();

        $this->travel(20)->hours();
        $this->push(['/api/mine' => ['get' => ['responses' => ['204' => ['description' => '']]]]])->assertStatus(200);
        $this->travel(10)->hours();
        $this->prune(0);
        $this->assertNotNull($this->localEnvironment());

        $this->travel(14)->hours();
        $this->prune(1);
        $this->assertNull($this->localEnvironment());
        $this->assertNull($this->endpoint('GET /api/mine'));
    }

    public function test_only_the_expired_environment_goes_not_another_members_or_the_same_members_in_another_project(): void
    {
        $this->pushBoth();
        $this->travel(20)->hours();

        // Another member pushed recently; the same member's local environment in another project too.
        $other = User::factory()->create();
        ProjectMember::factory()->backend()->create(['project_id' => $this->project->id, 'user_id' => $other->id]);
        $otherLocal = Environment::factory()->create(['project_id' => $this->project->id, 'owner_id' => $other->id, 'name' => 'local', 'last_pushed_at' => now()]);
        $otherMine = Endpoint::factory()->create(['project_id' => $this->project->id, 'source_key' => 'GET /api/theirs', 'source_hash' => 'h', 'local_owner_id' => $other->id]);
        $secondProject = $this->createOwnedProject($this->owner);
        ProjectMember::factory()->backend()->create(['project_id' => $secondProject->id, 'user_id' => $this->member->id]);
        $elsewhere = Environment::factory()->create(['project_id' => $secondProject->id, 'owner_id' => $this->member->id, 'name' => 'local', 'last_pushed_at' => now()]);
        $elsewhereMine = Endpoint::factory()->create(['project_id' => $secondProject->id, 'source_key' => 'GET /api/mine', 'source_hash' => 'h', 'local_owner_id' => $this->member->id]);

        $this->travel(5)->hours();
        $this->prune(1);

        $this->assertNull($this->localEnvironment());
        $this->assertNull($this->endpoint('GET /api/mine'));
        $this->assertModelExists($otherLocal);
        $this->assertModelExists($otherMine);
        $this->assertModelExists($elsewhere);
        $this->assertModelExists($elsewhereMine);
    }

    public function test_a_push_after_25_hours_saves_it_from_the_next_purge(): void
    {
        $this->pushBoth();

        $this->travel(25)->hours();
        $this->push(['/api/mine' => ['get' => ['responses' => ['204' => ['description' => '']]]]])->assertStatus(200);
        $this->prune(0);

        $this->assertNotNull($this->localEnvironment());
        $this->assertNotNull($this->endpoint('GET /api/mine'));
    }

    public function test_a_local_only_resource_a_shared_row_still_uses_becomes_shared(): void
    {
        $this->pushBoth();
        $mineResource = Resource::where('project_id', $this->project->id)->where('source_key', 'schema:MineResource')->firstOrFail();
        // A person linked the shared endpoint to the member's local-only Resource by hand.
        $this->endpoint('GET /api/shared')->update(['resource_id' => $mineResource->id]);

        $this->travel(25)->hours();
        $this->prune(1);

        $this->assertNull($this->endpoint('GET /api/mine'));
        $this->assertNull($mineResource->fresh()->local_owner_id);
        $this->assertSame($mineResource->id, $this->endpoint('GET /api/shared')->resource_id);
    }

    public function test_deleting_your_own_local_environment_deletes_your_local_only_rows(): void
    {
        $this->pushBoth();
        $local = $this->localEnvironment();
        $mine = $this->endpoint('GET /api/mine');
        $mineResource = Resource::where('project_id', $this->project->id)->where('source_key', 'schema:MineResource')->firstOrFail();
        $suite = ScenarioSuite::factory()->create(['project_id' => $this->project->id, 'created_by' => $this->member->id]);
        $step = ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'endpoint_id' => $mine->id, 'method' => 'GET', 'url' => '/api/mine']);

        $this->actingAs($this->member)->deleteJson("/api/environments/{$local->id}")->assertStatus(204);

        $this->assertModelMissing($local);
        $this->assertModelMissing($mine);
        $this->assertModelMissing($mineResource);
        $this->assertSame([null, 'GET /api/mine'], [$step->fresh()->endpoint_id, $step->fresh()->detached_from]);
        $this->assertNotNull($this->endpoint('GET /api/shared'));
    }

    public function test_deleting_a_shared_environment_deletes_no_endpoint(): void
    {
        $this->pushBoth();
        $production = Environment::where('project_id', $this->project->id)->where('name', 'production')->firstOrFail();

        $this->actingAs($this->owner)->deleteJson("/api/environments/{$production->id}")->assertStatus(204);

        $this->assertNotNull($this->endpoint('GET /api/shared'));
        $this->assertNotNull($this->endpoint('GET /api/mine'));
    }

    public function test_a_shared_environment_is_never_deleted_however_long_it_is_idle(): void
    {
        $shared = Environment::factory()->create(['project_id' => $this->project->id, 'name' => 'staging']);
        $variable = EnvironmentVariable::factory()->create(['environment_id' => $shared->id]);

        $this->travel(400)->days();
        $this->prune(0);

        $this->assertModelExists($shared);
        $this->assertModelExists($variable);
    }

    public function test_a_local_environment_that_never_recorded_a_push_expires_24_hours_after_it_was_made(): void
    {
        $local = Environment::factory()->create(['project_id' => $this->project->id, 'owner_id' => $this->member->id, 'name' => 'local']);

        $this->travel(23)->hours();
        $this->prune(0);
        $this->travel(2)->hours();
        $this->prune(1);

        $this->assertModelMissing($local);
    }

    public function test_the_purge_is_scheduled_hourly(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn (Event $event) => str_contains((string) $event->command, 'environments:prune-local'));

        $this->assertNotNull($event);
        $this->assertSame('0 * * * *', $event->expression);
    }
}
