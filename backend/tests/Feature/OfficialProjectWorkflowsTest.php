<?php

namespace Tests\Feature;

use App\Enums\AuthType;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectIntegration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** The two starter Workflows in the official "Postboy API" project: seeded by the setup command
 *  after the first deploy push, once every endpoint they call exists as a shared endpoint. */
class OfficialProjectWorkflowsTest extends TestCase
{
    use RefreshDatabase;

    private function createOfficialProject(User $admin): Project
    {
        $this->artisan('postboy:official-project', ['--owner' => $admin->email])->assertSuccessful();

        return ProjectIntegration::query()->where('key', 'postboy')->firstOrFail()->project;
    }

    /** The endpoints the starter Workflows call, as the deploy push would sync them (`:param` style).
     *  @return array<string, Endpoint> keyed by `METHOD path` */
    private function syncEndpoints(Project $project): array
    {
        $endpoints = [];
        foreach ([
            ['POST', '/projects'],
            ['POST', '/projects/:project/integrations'],
            ['PUT', '/integrations/:key/sync'],
            ['GET', '/projects/:project/endpoints'],
            ['DELETE', '/projects/:project'],
        ] as [$method, $path]) {
            $endpoints[$method.' '.$path] = Endpoint::factory()->create([
                'project_id' => $project->id,
                'method' => $method,
                'path' => $path,
            ]);
        }

        return $endpoints;
    }

    /** Step bodies are stored with the JsonPreservingObjects cast, so a read back is a stdClass. */
    private function bodyAsArray(object $step): array
    {
        return json_decode((string) json_encode($step->body), true);
    }

    public function test_no_workflows_before_the_endpoints_are_synced(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);

        $this->assertSame(0, $project->scenarioSuites()->count());
        $this->assertDatabaseCount('scenario_suites', 0);

        // Setup did run — it now adds this variable — so the empty suite list is the endpoint
        // gating rule, not a command that silently did nothing.
        $this->assertDatabaseHas('project_variables', [
            'project_id' => $project->id,
            'key' => 'integrationKey',
            'value' => '',
            'is_secret' => false,
        ]);
    }

    public function test_a_rerun_after_the_push_creates_both_workflows_bound_to_the_endpoints(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $endpoints = $this->syncEndpoints($project);

        $this->createOfficialProject($admin);

        $suites = $project->scenarioSuites()->with('steps')->get()->keyBy('name');
        $this->assertCount(2, $suites);
        $connect = $suites->get('Connect a backend');
        $check = $suites->get('Check a spec before pushing');
        $this->assertNotNull($connect);
        $this->assertNotNull($check);

        $this->assertSame($admin->id, $connect->created_by);
        $this->assertSame('Creates a demo project, connects it, pushes a one-endpoint spec, then deletes it. Runs with your own login.', $connect->description);
        $this->assertSame([
            ['Create a project', 'POST', '/projects'],
            ['Add an integration', 'POST', '/projects/:project/integrations'],
            ['Dry-run push', 'PUT', '/integrations/:key/sync'],
            ['Push', 'PUT', '/integrations/:key/sync'],
            ['List the endpoints', 'GET', '/projects/:project/endpoints'],
            ['Delete the demo project', 'DELETE', '/projects/:project'],
        ], $connect->steps->map(fn ($step) => [$step->label, $step->method->value, $step->url])->all());

        $boundTo = [
            'POST /projects',
            'POST /projects/:project/integrations',
            'PUT /integrations/:key/sync',
            'PUT /integrations/:key/sync',
            'GET /projects/:project/endpoints',
            'DELETE /projects/:project',
        ];
        foreach ($connect->steps as $index => $step) {
            $this->assertSame($endpoints[$boundTo[$index]]->id, $step->endpoint_id);
            $this->assertTrue($step->blocking);
        }

        $this->assertSame(AuthType::Inherit, $connect->steps[0]->auth_type);
        $this->assertSame(['name' => 'My backend (demo)'], $this->bodyAsArray($connect->steps[0]));
        $this->assertEquals([['jsonPath' => 'data.id', 'variableKey' => 'newProjectId', 'scope' => 'workflow']], $connect->steps[0]->extract);
        $this->assertSame(['project' => '{{newProjectId}}'], $connect->steps[1]->path_params);
        // Integration keys are unique per instance, so the demo key comes from this run's project id.
        $this->assertSame('demo-{{newProjectId}}', $this->bodyAsArray($connect->steps[1])['key']);
        $this->assertEquals([
            ['jsonPath' => 'data.key', 'variableKey' => 'newIntegrationKey', 'scope' => 'workflow'],
            ['jsonPath' => 'data.token', 'variableKey' => 'newSyncCode', 'scope' => 'workflow'],
        ], $connect->steps[1]->extract);
        $this->assertSame(['key' => '{{newIntegrationKey}}'], $connect->steps[2]->path_params);
        $this->assertSame(AuthType::Bearer, $connect->steps[2]->auth_type);
        $this->assertSame(['token' => '{{newSyncCode}}'], $connect->steps[2]->auth_config);
        $dryRunBody = $this->bodyAsArray($connect->steps[2]);
        $this->assertTrue($dryRunBody['dry_run']);
        $this->assertSame('3.1.0', $dryRunBody['spec']['openapi']);
        $this->assertEquals([
            ['type' => 'status', 'operator' => 'eq', 'expected' => 200],
            ['type' => 'field', 'path' => 'data.status', 'operator' => 'eq', 'expected' => 'dry_run'],
            ['type' => 'field', 'path' => 'data.would_be_refused', 'operator' => 'eq', 'expected' => false],
        ], $connect->steps[2]->assertions['perThread']);
        $this->assertArrayNotHasKey('dry_run', $this->bodyAsArray($connect->steps[3]));
        $this->assertSame(['token' => '{{newSyncCode}}'], $connect->steps[3]->auth_config);
        $this->assertSame('applied', $connect->steps[3]->assertions['perThread'][1]['expected']);
        $this->assertSame(['project' => '{{newProjectId}}'], $connect->steps[4]->path_params);
        $this->assertEquals([
            'type' => 'arrayLength', 'path' => 'data', 'operator' => 'eq', 'expected' => 1,
        ], $connect->steps[4]->assertions['perThread'][1]);
        $this->assertSame(['project' => '{{newProjectId}}'], $connect->steps[5]->path_params);
        $this->assertSame(AuthType::Inherit, $connect->steps[5]->auth_type);
        $this->assertEquals([
            ['type' => 'status', 'operator' => 'eq', 'expected' => 204],
        ], $connect->steps[5]->assertions['perThread']);

        $this->assertSame($admin->id, $check->created_by);
        $this->assertSame('Dry run only: replace the spec in the step body with yours. Fill integrationKey and syncCode first.', $check->description);
        $this->assertCount(1, $check->steps);
        $step = $check->steps->first();
        $this->assertSame('Dry-run push', $step->label);
        $this->assertSame('PUT', $step->method->value);
        $this->assertSame('/integrations/:key/sync', $step->url);
        $this->assertSame($endpoints['PUT /integrations/:key/sync']->id, $step->endpoint_id);
        $this->assertSame(['key' => '{{integrationKey}}'], $step->path_params);
        $this->assertSame(AuthType::Bearer, $step->auth_type);
        $this->assertSame(['token' => '{{syncCode}}'], $step->auth_config);
        $this->assertTrue($this->bodyAsArray($step)['dry_run']);
        $this->assertEquals([
            ['type' => 'status', 'operator' => 'eq', 'expected' => 200],
            ['type' => 'field', 'path' => 'data.would_be_refused', 'operator' => 'eq', 'expected' => false],
            ['type' => 'field', 'path' => 'data.summary.added', 'operator' => 'exists'],
            ['type' => 'field', 'path' => 'data.summary.changed', 'operator' => 'exists'],
            ['type' => 'field', 'path' => 'data.summary.removed', 'operator' => 'exists'],
        ], $step->assertions['perThread']);
    }

    public function test_a_rerun_creates_nothing_twice_and_keeps_a_members_edit(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $this->syncEndpoints($project);
        $this->createOfficialProject($admin);

        $suite = $project->scenarioSuites()->where('name', 'Connect a backend')->sole();
        $step = $suite->steps()->orderBy('sort_order')->first();
        $step->update(['label' => 'Member renamed the step']);

        $this->createOfficialProject($admin);
        $this->createOfficialProject($admin);

        $this->assertSame(2, $project->scenarioSuites()->count());
        $this->assertSame('Member renamed the step', $step->refresh()->label);
        $this->assertSame(6, $suite->refresh()->steps()->count());
    }

    public function test_a_push_keeps_the_workflows(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $this->syncEndpoints($project);
        $this->createOfficialProject($admin);

        $integration = ProjectIntegration::query()->where('key', 'postboy')->firstOrFail();
        $token = $this->actingAs($admin)
            ->postJson("/api/integrations/{$integration->id}/rotate-token")
            ->assertOk()->json('data.token');
        $this->assertIsString($token);
        $this->app['auth']->forgetGuards();

        $this->putJson('/api/integrations/postboy/sync', [
            'source' => ['generator' => 'test'],
            'spec' => [
                'openapi' => '3.1.0',
                'info' => ['title' => 'Other backend', 'version' => '1.0.0'],
                'servers' => [['url' => '/']],
                'paths' => [
                    '/health' => ['get' => ['summary' => 'Health', 'responses' => ['200' => ['description' => 'Up.']]]],
                ],
                'components' => ['schemas' => []],
            ],
        ], ['Authorization' => "Bearer {$token}"])->assertOk()->assertJsonPath('data.status', 'applied');

        $suites = $project->scenarioSuites()->with('steps')->get()->keyBy('name');
        $this->assertCount(2, $suites);
        $this->assertCount(6, $suites->get('Connect a backend')->steps);
        $this->assertCount(1, $suites->get('Check a spec before pushing')->steps);
        $this->assertSame('Create a project', $suites->get('Connect a backend')->steps->first()->label);
        $this->assertSame('Dry-run push', $suites->get('Check a spec before pushing')->steps->first()->label);
    }

    public function test_a_view_only_member_can_read_the_workflows(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $viewer = User::factory()->create();
        $project = $this->createOfficialProject($admin);
        $this->syncEndpoints($project);
        // A rerun adds every existing account as a member; no admin grant is needed to read Workflows.
        $this->createOfficialProject($admin);

        $this->assertFalse($project->members()->where('user_id', $viewer->id)->sole()->canEdit());

        $names = collect($this->actingAs($viewer)
            ->getJson("/api/projects/{$project->id}/scenario-suites")
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->json('data'))->pluck('name')->all();

        $this->assertEqualsCanonicalizing(['Connect a backend', 'Check a spec before pushing'], $names);
    }

    public function test_a_workflow_is_not_seeded_while_the_delete_endpoint_is_missing(): void
    {
        $admin = User::factory()->create(['is_admin' => true]);
        $project = $this->createOfficialProject($admin);
        $endpoints = $this->syncEndpoints($project);
        $endpoints['DELETE /projects/:project']->delete();

        $this->createOfficialProject($admin);

        $this->assertSame(1, $project->scenarioSuites()->count());
        $this->assertSame('Check a spec before pushing', $project->scenarioSuites()->sole()->name);
    }
}
