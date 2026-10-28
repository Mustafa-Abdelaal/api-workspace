<?php

namespace Tests\Feature;

use App\Models\ScenarioRun;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ScenarioRunControllerTest extends TestCase
{
    use RefreshDatabase;

    private function validRunPayload(): array
    {
        return [
            'started_at' => now()->subSeconds(2)->toISOString(),
            'finished_at' => now()->toISOString(),
            'passed' => true,
            'thread_variables' => ['couponToken' => 'abc123'],
            'steps' => [
                [
                    'stepId' => '01H0000000000000000000STEP',
                    'label' => 'Redeem Coupon',
                    'threads' => [
                        [
                            'threadIndex' => 0,
                            'status' => 'success',
                            'responseStatus' => 201,
                            'durationMs' => 42.5,
                            'responseBody' => '{"data":{"id":"01H..."}}',
                            'firedAtMs' => 123.4,
                        ],
                        [
                            'threadIndex' => 1,
                            'status' => 'error',
                            'responseStatus' => 422,
                            'durationMs' => 38.1,
                            'responseBody' => '{"message":"already redeemed"}',
                            'firedAtMs' => 123.5,
                        ],
                    ],
                    'assertionResults' => [
                        'perThread' => [
                            [['pass' => true, 'label' => 'status eq 201']],
                            [['pass' => true, 'label' => 'status eq 422']],
                        ],
                        'batch' => [
                            ['pass' => true, 'label' => '1×201, 1×422'],
                        ],
                    ],
                ],
            ],
        ];
    }

    // -------------------------------------------------------------------------
    // GET /api/scenario-suites/{suite}/runs
    // -------------------------------------------------------------------------

    public function test_index_returns_runs_for_owned_suite(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioRun::factory()->count(2)->create(['scenario_suite_id' => $suite->id, 'created_by' => $user->id]);

        $response = $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}/runs");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'scenario_suite_id', 'created_by', 'passed', 'started_at', 'finished_at', 'steps', 'thread_variables', 'created_at']],
            ]);
    }

    public function test_index_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/scenario-suites/{$suite->id}/runs")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();

        $this->getJson("/api/scenario-suites/{$suite->id}/runs")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/scenario-suites/{suite}/runs
    // -------------------------------------------------------------------------

    public function test_store_persists_run_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $response = $this->actingAs($user)->postJson(
            "/api/scenario-suites/{$suite->id}/runs",
            $this->validRunPayload()
        );

        $response->assertStatus(201)
            ->assertJsonPath('data.scenario_suite_id', $suite->id)
            ->assertJsonPath('data.created_by', $user->id)
            ->assertJsonPath('data.passed', true)
            ->assertJsonPath('data.thread_variables.couponToken', 'abc123')
            ->assertJsonCount(1, 'data.steps')
            ->assertJsonPath('data.steps.0.label', 'Redeem Coupon');

        $this->assertDatabaseHas('scenario_runs', [
            'scenario_suite_id' => $suite->id,
            'created_by' => $user->id,
            'passed' => true,
        ]);
    }

    public function test_store_persists_step_blocking_flag_in_steps_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $payload = $this->validRunPayload();
        $payload['steps'][0]['blocking'] = false;

        $response = $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.blocking', false);

        $runId = $response->json('data.id');
        $this->actingAs($user)
            ->getJson("/api/scenario-runs/{$runId}")
            ->assertJsonPath('data.steps.0.blocking', false);
    }

    public function test_store_keeps_the_endpoint_a_detached_step_came_from(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $payload = $this->validRunPayload();
        $payload['steps'][0]['detachedFrom'] = 'DELETE /v1/reasons/:id';

        // Client-written, so History marks the step detached (ADR 037 §6.4).
        $runId = $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(201)
            ->json('data.id');
        $this->actingAs($user)->getJson("/api/scenario-runs/{$runId}")
            ->assertJsonPath('data.steps.0.detachedFrom', 'DELETE /v1/reasons/:id');

        $payload['steps'][0]['detachedFrom'] = ['not', 'a', 'string'];
        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.detachedFrom']);
    }

    public function test_store_keeps_the_login_each_step_sent_with(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $payload = $this->validRunPayload();
        $payload['steps'][0]['loginName'] = 'Buyer';

        // Client-written (ADR 039 §7): a reopened run in Workflow History still names each step's login.
        $runId = $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(201)
            ->assertJsonPath('data.steps.0.loginName', 'Buyer')
            ->json('data.id');
        $this->actingAs($user)->getJson("/api/scenario-runs/{$runId}")
            ->assertJsonPath('data.steps.0.loginName', 'Buyer');
        $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}/runs")
            ->assertJsonPath('data.0.steps.0.loginName', 'Buyer');

        $payload['steps'][0]['loginName'] = str_repeat('a', 256);
        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.loginName']);
    }

    public function test_store_keeps_the_request_line_each_step_sent(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $payload = $this->validRunPayload();
        $payload['steps'][0]['request'] = ['method' => 'POST', 'url' => 'https://api.example.com/coupons/redeem?api_key=[redacted]'];

        // Client-written, so a failed step can show what was sent (UX-workflow-failed-step-no-response).
        $runId = $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(201)
            ->json('data.id');
        $this->actingAs($user)->getJson("/api/scenario-runs/{$runId}")
            ->assertJsonPath('data.steps.0.request.method', 'POST')
            ->assertJsonPath('data.steps.0.request.url', 'https://api.example.com/coupons/redeem?api_key=[redacted]');

        $payload['steps'][0]['request'] = ['method' => 'POST'];
        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.request.url']);
    }

    public function test_store_records_the_environment_and_returns_the_runner(): void
    {
        $user = User::factory()->create(['name' => 'Alice']);
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $runId = $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/runs", [...$this->validRunPayload(), 'environment_name' => 'staging'])
            ->assertStatus(201)
            ->assertJsonPath('data.environment_name', 'staging')
            ->assertJsonPath('data.created_by_name', 'Alice')
            ->json('data.id');

        $this->actingAs($user)->getJson("/api/scenario-runs/{$runId}")
            ->assertJsonPath('data.environment_name', 'staging')
            ->assertJsonPath('data.created_by_name', 'Alice');
        $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}/runs")
            ->assertJsonPath('data.0.environment_name', 'staging')
            ->assertJsonPath('data.0.created_by_name', 'Alice');

        // A run without an environment (none selected, or recorded before F21) reads null.
        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", $this->validRunPayload())
            ->assertStatus(201)
            ->assertJsonPath('data.environment_name', null);
        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/runs", [...$this->validRunPayload(), 'environment_name' => str_repeat('x', 256)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['environment_name']);
    }

    public function test_store_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();

        $this->postJson("/api/scenario-suites/{$suite->id}/runs", $this->validRunPayload())
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/runs", $this->validRunPayload())
            ->assertStatus(404);
    }

    public function test_store_requires_steps(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/runs", [
                'started_at' => now()->subSeconds(1)->toISOString(),
                'finished_at' => now()->toISOString(),
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps']);
    }

    public function test_store_rejects_thread_with_invalid_status(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $payload = $this->validRunPayload();
        $payload['steps'][0]['threads'][0]['status'] = 'bogus';

        $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/runs", $payload)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.threads.0.status']);
    }

    // -------------------------------------------------------------------------
    // GET /api/scenario-runs/{run}
    // -------------------------------------------------------------------------

    public function test_show_returns_run_detail(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $run = ScenarioRun::factory()->create(['scenario_suite_id' => $suite->id, 'created_by' => $user->id]);

        $this->actingAs($user)
            ->getJson("/api/scenario-runs/{$run->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $run->id);
    }

    public function test_show_returns_404_for_another_users_run(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);
        $run = ScenarioRun::factory()->create(['scenario_suite_id' => $suite->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/scenario-runs/{$run->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $run = ScenarioRun::factory()->create();

        $this->getJson("/api/scenario-runs/{$run->id}")->assertStatus(401);
    }
}
