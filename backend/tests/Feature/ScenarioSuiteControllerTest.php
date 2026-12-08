<?php

namespace Tests\Feature;

use App\Models\AuthArea;
use App\Models\AuthLogin;
use App\Models\Endpoint;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\ScenarioRun;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ScenarioSuiteControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/scenario-suites
    // -------------------------------------------------------------------------

    public function test_index_returns_suites_for_owned_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ScenarioSuite::factory()->count(3)->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $other = User::factory()->create();
        $otherProject = $this->createOwnedProject($other);
        ScenarioSuite::factory()->count(2)->create(['project_id' => $otherProject->id, 'created_by' => $other->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/scenario-suites");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'created_by', 'name', 'description', 'thread_count', 'delay_ms', 'steps', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/scenario-suites")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/scenario-suites")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/scenario-suites
    // -------------------------------------------------------------------------

    public function test_store_creates_suite_without_steps_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Coupon Race',
            'description' => 'Tests duplicate coupon redemption',
            'thread_count' => 50,
            'delay_ms' => 0,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.created_by', $user->id)
            ->assertJsonPath('data.name', 'Coupon Race')
            ->assertJsonPath('data.description', 'Tests duplicate coupon redemption')
            ->assertJsonPath('data.thread_count', 50)
            ->assertJsonPath('data.delay_ms', 0)
            ->assertJsonPath('data.steps', [])
            ->assertJsonStructure(['data' => ['id', 'project_id', 'created_by', 'name', 'description', 'thread_count', 'delay_ms', 'steps', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('scenario_suites', [
            'project_id' => $project->id,
            'created_by' => $user->id,
            'name' => 'Coupon Race',
            'thread_count' => 50,
        ]);
    }

    public function test_store_creates_suite_with_inline_steps(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Registration Flood',
            'thread_count' => 10,
            'steps' => [
                [
                    'label' => 'Register User',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/register',
                    'body' => ['email' => 'test@example.com', 'password' => 'secret'],
                    'sort_order' => 0,
                ],
                [
                    'label' => 'Login User',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/login',
                    'sort_order' => 1,
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Registration Flood')
            ->assertJsonCount(2, 'data.steps')
            ->assertJsonPath('data.steps.0.label', 'Register User')
            ->assertJsonPath('data.steps.0.method', 'POST')
            ->assertJsonPath('data.steps.1.label', 'Login User')
            ->assertJsonPath('data.steps.1.sort_order', 1);

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suiteId,
            'label' => 'Register User',
            'method' => 'POST',
        ]);
        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suiteId,
            'label' => 'Login User',
        ]);
    }

    public function test_store_accepts_array_step_body(): void
    {
        // 2026-08-17 audit F-O4 — a step body is legitimately a JSON array for a bulk endpoint
        // (`POST /orders/bulk` taking `[{...},{...}]`); confirms the existing `array` validation
        // rule (which never distinguished object vs. array) round-trips one end-to-end.
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Bulk Import Race',
            'steps' => [
                [
                    'label' => 'Bulk Create Orders',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/orders/bulk',
                    'body' => [['sku' => 'A1'], ['sku' => 'B2']],
                    'sort_order' => 0,
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.body', [['sku' => 'A1'], ['sku' => 'B2']]);
    }

    public function test_store_and_update_keep_a_form_data_step_with_file_rows_as_names_only(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $parts = [
            ['key' => 'note', 'type' => 'text', 'value' => 'hello', 'enabled' => true],
            ['key' => 'avatar', 'type' => 'file', 'file_name' => 'me.png', 'enabled' => true],
            // No file chosen yet: the empty name arrives as null (the request pipeline converts '' to null).
            ['key' => 'draft', 'type' => 'file', 'file_name' => '', 'enabled' => false],
        ];
        $stored = [...$parts];
        $stored[2]['file_name'] = null;

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Upload',
            'steps' => [[
                'label' => 'Upload avatar', 'method' => 'POST', 'url' => 'https://api.example.com/avatar',
                'body_mode' => 'multipart', 'body' => $parts,
            ]],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.body_mode', 'multipart');
        // The JSON column may reorder an object's keys; the parts and their values are what must hold.
        $this->assertEquals($stored, $response->json('data.steps.0.body'));
        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', ['scenario_suite_id' => $suiteId, 'body_mode' => 'multipart']);

        $moved = [['key' => 'avatar', 'type' => 'file', 'file_name' => 'you.png', 'enabled' => true]];
        $updated = $this->actingAs($user)->putJson("/api/scenario-suites/{$suiteId}", [
            'steps' => [[
                'label' => 'Upload avatar', 'method' => 'POST', 'url' => 'https://api.example.com/avatar',
                'body_mode' => 'multipart', 'body' => $moved,
            ]],
        ])->assertOk();
        $this->assertEquals($moved, $updated->json('data.steps.0.body'));
    }

    public function test_store_accepts_a_form_data_text_row_with_an_empty_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        // The empty value `''` arrives as null (the request pipeline converts it before validation).
        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Optional field',
            'steps' => [[
                'label' => 'Send', 'method' => 'POST', 'url' => 'https://api.example.com/x',
                'body_mode' => 'multipart',
                'body' => [['key' => 'note', 'type' => 'text', 'value' => '', 'enabled' => true]],
            ]],
        ]);

        $response->assertStatus(201);
        $this->assertEquals(
            [['key' => 'note', 'type' => 'text', 'value' => null, 'enabled' => true]],
            $response->json('data.steps.0.body'),
        );
    }

    public function test_store_keeps_a_binary_step_as_a_file_name_only(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Binary',
            'steps' => [
                ['label' => 'Put file', 'method' => 'PUT', 'url' => 'https://api.example.com/f', 'body_mode' => 'binary', 'body' => ['file_name' => 'report.pdf']],
                ['label' => 'Nothing chosen', 'method' => 'PUT', 'url' => 'https://api.example.com/f', 'body_mode' => 'binary', 'body' => null],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.body_mode', 'binary')
            ->assertJsonPath('data.steps.0.body', ['file_name' => 'report.pdf'])
            ->assertJsonPath('data.steps.1.body', null);
    }

    public function test_a_step_without_a_body_mode_keeps_its_json_body_and_reads_null(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Plain',
            'steps' => [
                ['label' => 'Raw', 'method' => 'POST', 'url' => 'https://api.example.com/x', 'body' => ['key' => 5, 'type' => ['a' => 1]]],
                ['label' => 'Form', 'method' => 'POST', 'url' => 'https://api.example.com/x', 'body_mode' => 'form', 'body' => ['file_name' => 'x', 'value' => 'y']],
            ],
        ])->assertStatus(201)
            ->assertJsonPath('data.steps.0.body_mode', null)
            ->assertJsonPath('data.steps.0.body', ['key' => 5, 'type' => ['a' => 1]])
            ->assertJsonPath('data.steps.1.body_mode', 'form');
    }

    /** @return array<string, array{0: string, 1: mixed}> */
    public static function badStepFileBodies(): array
    {
        $part = ['key' => 'f', 'type' => 'file', 'file_name' => 'a.png', 'enabled' => true];

        return [
            'unknown mode' => ['gzip', null],
            'multipart as an object' => ['multipart', ['key' => 'f']],
            'multipart part not an object' => ['multipart', ['text']],
            'multipart part without a key' => ['multipart', [['type' => 'text', 'value' => 'v']]],
            'multipart part of an unknown type' => ['multipart', [['key' => 'f', 'type' => 'blob']]],
            'multipart file with content' => ['multipart', [[...$part, 'value' => 'AAAA']]],
            'multipart file with a path field' => ['multipart', [[...$part, 'path' => '/etc/passwd']]],
            'multipart file name not text' => ['multipart', [[...$part, 'file_name' => ['a']]]],
            'multipart file name too long' => ['multipart', [[...$part, 'file_name' => str_repeat('a', 256)]]],
            'multipart text with a file name' => ['multipart', [['key' => 'f', 'type' => 'text', 'value' => 'v', 'file_name' => 'a.png']]],
            'multipart enabled not a boolean' => ['multipart', [[...$part, 'enabled' => 'yes']]],
            'binary with content' => ['binary', ['file_name' => 'a.bin', 'content' => 'AAAA']],
            'binary as a list' => ['binary', [['file_name' => 'a.bin']]],
            'binary file name not text' => ['binary', ['file_name' => 5]],
        ];
    }

    #[DataProvider('badStepFileBodies')]
    public function test_store_and_update_reject_a_step_body_that_does_not_fit_its_mode(string $mode, mixed $body): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $step = ['label' => 'Upload', 'method' => 'POST', 'url' => 'https://api.example.com/u', 'body_mode' => $mode, 'body' => $body];
        $field = $mode === 'gzip' ? 'steps.0.body_mode' : 'steps.0.body';

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", ['name' => 'Bad', 'steps' => [$step]])
            ->assertStatus(422)
            ->assertJsonValidationErrors([$field]);

        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $this->actingAs($user)
            ->putJson("/api/scenario-suites/{$suite->id}", ['steps' => [$step]])
            ->assertStatus(422)
            ->assertJsonValidationErrors([$field]);
        $this->assertDatabaseCount('scenario_steps', 0);
    }

    public function test_duplicate_copies_a_steps_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioStep::factory()->create([
            'scenario_suite_id' => $suite->id,
            'body_mode' => 'multipart',
            'body' => [['key' => 'avatar', 'type' => 'file', 'file_name' => 'me.png', 'enabled' => true]],
        ]);

        $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.steps.0.body_mode', 'multipart')
            ->assertJsonPath('data.steps.0.body.0.file_name', 'me.png');
    }

    public function test_step_bodies_keep_empty_and_nested_json_objects_as_objects(): void
    {
        // UX-saved-empty-object-becomes-list: PHP decodes `{}` to `[]`, so a saved `{}` step body
        // came back as `[]` and the Workflow run then sent `[]`. Objects stay objects; lists stay lists.
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $step = fn (string $label, mixed $body): array => ['label' => $label, 'method' => 'POST', 'url' => 'https://api.example.com/x', 'body' => $body];

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Empty Bodies',
            'steps' => [
                $step('Empty object', new \stdClass),
                $step('Nested', ['ids' => [], 'meta' => new \stdClass]),
                $step('Empty list', []),
            ],
        ]);

        $response->assertStatus(201);
        $expected = ['{}', '{"ids":[],"meta":{}}', '[]'];
        $this->assertStepBodies($response->getContent(), $expected);

        $suiteId = $response->json('data.id');
        $this->assertStepBodies($this->actingAs($user)->getJson("/api/scenario-suites/{$suiteId}")->assertOk()->getContent(), $expected);

        $updated = $this->actingAs($user)->putJson("/api/scenario-suites/{$suiteId}", [
            'steps' => [$step('Replaced', ['data' => new \stdClass])],
        ]);
        $updated->assertOk();
        $this->assertStepBodies($updated->getContent(), ['{"data":{}}']);

        $copy = $this->actingAs($user)->postJson("/api/scenario-suites/{$suiteId}/duplicate");
        $copy->assertStatus(201);
        $this->assertStepBodies($copy->getContent(), ['{"data":{}}']);
    }

    /**
     * Compare step bodies in the raw JSON, since `$response->json()` decodes `{}` to `[]` again.
     *
     * @param  list<string>  $expected
     */
    private function assertStepBodies(string|false $content, array $expected): void
    {
        $steps = json_decode((string) $content)->data->steps;
        $this->assertSame($expected, array_map(fn (object $step): string => (string) json_encode($step->body), $steps));
    }

    public function test_store_applies_default_thread_count_and_delay(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Minimal Suite',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.thread_count', 1)
            ->assertJsonPath('data.delay_ms', 0);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/scenario-suites", ['name' => 'Test'])
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_store_requires_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_rejects_thread_count_above_50(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Too Many Threads',
                'thread_count' => 51,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['thread_count']);
    }

    public function test_store_rejects_step_with_invalid_method(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Method',
                'steps' => [
                    ['label' => 'Step', 'method' => 'INVALID', 'url' => 'https://example.com'],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.method']);
    }

    public function test_store_rejects_step_missing_required_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Missing Fields',
                'steps' => [
                    ['label' => 'Step'],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.method', 'steps.0.url']);
    }

    public function test_store_creates_suite_with_valid_step_assertions(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Coupon Race',
            'thread_count' => 50,
            'steps' => [
                [
                    'label' => 'Redeem Coupon',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/coupons/redeem',
                    'assertions' => [
                        'perThread' => [
                            ['type' => 'status', 'operator' => 'eq', 'expected' => 201],
                        ],
                        'batch' => [
                            [
                                'type' => 'statusDistribution',
                                'rules' => [
                                    ['status' => 201, 'count' => ['operator' => 'eq', 'expected' => 1]],
                                    ['status' => 422, 'count' => ['operator' => 'eq', 'expected' => 49]],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.assertions.perThread.0.type', 'status')
            ->assertJsonPath('data.steps.0.assertions.batch.0.rules.1.count.expected', 49);

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', ['scenario_suite_id' => $suiteId, 'label' => 'Redeem Coupon']);
    }

    public function test_store_rejects_step_assertion_with_invalid_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Assertion',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'assertions' => [
                            'perThread' => [
                                ['type' => 'not-a-real-type', 'operator' => 'eq', 'expected' => 200],
                            ],
                        ],
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.assertions.perThread.0.type']);
    }

    public function test_store_rejects_batch_assertion_missing_count(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Batch Assertion',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'assertions' => [
                            'batch' => [
                                ['type' => 'statusDistribution', 'rules' => [['status' => 201]]],
                            ],
                        ],
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.assertions.batch.0.rules.0.count']);
    }

    public function test_store_creates_suite_with_valid_step_extract(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Coupon Race',
            'thread_count' => 50,
            'steps' => [
                [
                    'label' => 'Redeem Coupon',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/coupons/redeem',
                    'extract' => [
                        ['jsonPath' => 'data.token', 'variableKey' => 'couponToken'],
                    ],
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.extract.0.jsonPath', 'data.token')
            ->assertJsonPath('data.steps.0.extract.0.variableKey', 'couponToken');

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', ['scenario_suite_id' => $suiteId, 'label' => 'Redeem Coupon']);
    }

    public function test_store_rejects_step_extract_missing_variable_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Extract',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'extract' => [
                            ['jsonPath' => 'data.token'],
                        ],
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.extract.0.variableKey']);
    }

    public function test_store_rejects_step_extract_missing_json_path(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Extract',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'extract' => [
                            ['variableKey' => 'couponToken'],
                        ],
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.extract.0.jsonPath']);
    }

    public function test_store_creates_suite_with_valid_step_extract_scope(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Login Flow',
            'steps' => [
                [
                    'label' => 'Login',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/login',
                    'extract' => [
                        ['jsonPath' => 'data.token', 'variableKey' => 'authToken', 'scope' => 'env'],
                    ],
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.extract.0.scope', 'env');
    }

    public function test_store_creates_suite_with_workflow_scoped_extract(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Login Flow',
            'steps' => [
                [
                    'label' => 'Login',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/login',
                    'extract' => [
                        ['jsonPath' => 'data.token', 'variableKey' => 'authToken', 'scope' => 'workflow'],
                        ['jsonPath' => 'data.id', 'variableKey' => 'userId', 'scope' => 'project'],
                    ],
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.extract.0.scope', 'workflow')
            ->assertJsonPath('data.steps.0.extract.1.scope', 'project');

        $step = ScenarioStep::where('scenario_suite_id', $response->json('data.id'))->firstOrFail();
        $this->assertEquals([
            ['jsonPath' => 'data.token', 'variableKey' => 'authToken', 'scope' => 'workflow'],
            ['jsonPath' => 'data.id', 'variableKey' => 'userId', 'scope' => 'project'],
        ], $step->extract);
    }

    public function test_update_keeps_legacy_extract_scope_beside_workflow_scope(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [
                [
                    'label' => 'Login',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/login',
                    'extract' => [
                        ['jsonPath' => 'data.token', 'variableKey' => 'authToken', 'scope' => 'env'],
                        ['jsonPath' => 'data.id', 'variableKey' => 'orderId', 'scope' => 'workflow'],
                    ],
                ],
            ],
        ])
            ->assertOk()
            ->assertJsonPath('data.steps.0.extract.0.scope', 'env')
            ->assertJsonPath('data.steps.0.extract.1.scope', 'workflow');
    }

    public function test_store_rejects_step_extract_with_invalid_scope(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Extract Scope',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'extract' => [
                            ['jsonPath' => 'data.token', 'variableKey' => 'authToken', 'scope' => 'not-a-scope'],
                        ],
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.extract.0.scope']);
    }

    public function test_store_creates_suite_with_step_level_thread_count_and_delay_ms_override(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Setup Then Race',
            'thread_count' => 1,
            'steps' => [
                ['label' => 'Register', 'method' => 'POST', 'url' => 'https://api.example.com/register'],
                [
                    'label' => 'Redeem Coupon',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/coupons/redeem',
                    'thread_count' => 50,
                    'delay_ms' => 100,
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.thread_count', null)
            ->assertJsonPath('data.steps.0.delay_ms', null)
            ->assertJsonPath('data.steps.1.thread_count', 50)
            ->assertJsonPath('data.steps.1.delay_ms', 100);

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suiteId,
            'label' => 'Redeem Coupon',
            'thread_count' => 50,
            'delay_ms' => 100,
        ]);
    }

    public function test_store_rejects_step_thread_count_above_50(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Too Many Threads',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'thread_count' => 51,
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.thread_count']);
    }

    public function test_store_rejects_step_thread_count_below_1(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Zero Threads',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'thread_count' => 0,
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.thread_count']);
    }

    public function test_store_creates_suite_with_step_level_blocking_false(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Setup With Idempotent Register',
            'steps' => [
                [
                    'label' => 'Register',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/register',
                    'blocking' => false,
                ],
                ['label' => 'Login', 'method' => 'POST', 'url' => 'https://api.example.com/login'],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.blocking', false)
            ->assertJsonPath('data.steps.1.blocking', true);

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suiteId,
            'label' => 'Register',
            'blocking' => false,
        ]);
    }

    public function test_store_rejects_step_blocking_with_non_boolean(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Blocking Value',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'blocking' => 'not-a-bool',
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.blocking']);
    }

    public function test_store_creates_suite_with_a_skipped_step_and_enables_steps_by_default(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Checkout',
            'steps' => [
                ['label' => 'Seed cart', 'method' => 'POST', 'url' => 'https://api.example.com/cart', 'enabled' => false],
                ['label' => 'Checkout', 'method' => 'POST', 'url' => 'https://api.example.com/checkout'],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.enabled', false)
            ->assertJsonPath('data.steps.1.enabled', true);

        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $response->json('data.id'),
            'label' => 'Seed cart',
            'enabled' => false,
        ]);
    }

    public function test_store_rejects_step_enabled_with_non_boolean(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Enabled Value',
                'steps' => [
                    ['label' => 'Step', 'method' => 'GET', 'url' => 'https://example.com', 'enabled' => 'sometimes'],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.enabled']);
    }

    public function test_store_creates_suite_with_step_path_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Cart Flow',
            'steps' => [
                ['label' => 'Create Cart', 'method' => 'POST', 'url' => 'https://api.example.com/cart'],
                [
                    'label' => 'Add Item',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/cart/:cart/items',
                    'path_params' => ['cart' => '{{cartId}}'],
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.path_params', null)
            ->assertJsonPath('data.steps.1.path_params.cart', '{{cartId}}');
    }

    public function test_store_rejects_step_path_params_with_non_array(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Path Params',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com/cart/:cart',
                        'path_params' => 'not-an-array',
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.path_params']);
    }

    public function test_store_creates_suite_with_step_referencing_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Endpoint-Backed Suite',
            'steps' => [
                [
                    'endpoint_id' => $endpoint->id,
                    'label' => 'Register',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/register',
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.endpoint_id', $endpoint->id);

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suiteId,
            'endpoint_id' => $endpoint->id,
        ]);
    }

    public function test_store_rejects_step_endpoint_id_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $other = User::factory()->create();
        $otherProject = $this->createOwnedProject($other);
        $foreignEndpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Cross-Tenant Endpoint Reference',
                'steps' => [
                    [
                        'endpoint_id' => $foreignEndpoint->id,
                        'label' => 'Register',
                        'method' => 'POST',
                        'url' => 'https://api.example.com/register',
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['0.endpoint_id']);
    }

    public function test_store_creates_suite_with_valid_step_auth(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Authenticated Chain',
            'steps' => [
                [
                    'label' => 'Redeem Coupon',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/coupons/redeem',
                    'auth_type' => 'bearer',
                    'auth_config' => ['type' => 'bearer', 'token' => '{{authToken}}'],
                ],
            ],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.steps.0.auth_type', 'bearer')
            ->assertJsonPath('data.steps.0.auth_config.token', '{{authToken}}');

        $suiteId = $response->json('data.id');
        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suiteId,
            'label' => 'Redeem Coupon',
            'auth_type' => 'bearer',
        ]);
    }

    public function test_store_rejects_step_with_invalid_auth_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/scenario-suites", [
                'name' => 'Bad Auth Type',
                'steps' => [
                    [
                        'label' => 'Step',
                        'method' => 'GET',
                        'url' => 'https://example.com',
                        'auth_type' => 'not-a-type',
                    ],
                ],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['steps.0.auth_type']);
    }

    public function test_update_syncs_step_referencing_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [
                [
                    'endpoint_id' => $endpoint->id,
                    'label' => 'Login',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/login',
                ],
            ],
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.steps.0.endpoint_id', $endpoint->id);
    }

    public function test_update_syncs_step_auth(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $response = $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [
                [
                    'label' => 'Redeem Coupon',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/coupons/redeem',
                    'auth_type' => 'basic',
                    'auth_config' => ['type' => 'basic', 'username' => '{{user}}', 'password' => '{{pass}}'],
                ],
            ],
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.steps.0.auth_type', 'basic')
            ->assertJsonPath('data.steps.0.auth_config.username', '{{user}}');
    }

    public function test_update_syncs_step_blocking(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $response = $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [
                [
                    'label' => 'Register',
                    'method' => 'POST',
                    'url' => 'https://api.example.com/register',
                    'blocking' => false,
                ],
            ],
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.steps.0.blocking', false);

        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suite->id,
            'label' => 'Register',
            'blocking' => false,
        ]);
    }

    public function test_update_syncs_step_enabled(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'label' => 'Register']);

        $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [
                ['label' => 'Register', 'method' => 'POST', 'url' => 'https://api.example.com/register', 'enabled' => false],
            ],
        ])->assertStatus(200)->assertJsonPath('data.steps.0.enabled', false);

        $this->assertDatabaseHas('scenario_steps', [
            'scenario_suite_id' => $suite->id,
            'label' => 'Register',
            'enabled' => false,
        ]);
    }

    // "Run as" (ADR 039 §7)

    public function test_store_and_update_save_a_steps_run_as_login(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $login = AuthLogin::factory()->create([
            'auth_area_id' => AuthArea::factory()->create(['project_id' => $project->id])->id,
            'name' => 'Buyer',
        ]);
        $step = ['label' => 'Pay', 'method' => 'POST', 'url' => 'https://api.example.com/pay'];

        $created = $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Checkout',
            'steps' => [[...$step, 'auth_login_id' => $login->id], $step],
        ])->assertStatus(201)
            ->assertJsonPath('data.steps.0.auth_login_id', $login->id)
            ->assertJsonPath('data.steps.1.auth_login_id', null);

        $suiteId = $created->json('data.id');
        $this->assertDatabaseHas('scenario_steps', ['scenario_suite_id' => $suiteId, 'label' => 'Pay', 'auth_login_id' => $login->id]);

        // Clearing it on the next save returns the step to the runner's active login.
        $this->actingAs($user)->putJson("/api/scenario-suites/{$suiteId}", [
            'steps' => [[...$step, 'auth_login_id' => null]],
        ])->assertStatus(200)->assertJsonPath('data.steps.0.auth_login_id', null);
        $this->assertDatabaseMissing('scenario_steps', ['scenario_suite_id' => $suiteId, 'auth_login_id' => $login->id]);
    }

    public function test_store_rejects_a_run_as_login_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $other = User::factory()->create();
        $otherProject = $this->createOwnedProject($other);
        $foreignLogin = AuthLogin::factory()->create([
            'auth_area_id' => AuthArea::factory()->create(['project_id' => $otherProject->id])->id,
        ]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/scenario-suites", [
            'name' => 'Cross-Tenant Login',
            'steps' => [['label' => 'Pay', 'method' => 'POST', 'url' => 'https://api.example.com/pay', 'auth_login_id' => $foreignLogin->id]],
        ])->assertStatus(422)->assertJsonValidationErrors(['0.auth_login_id']);

        $this->assertDatabaseCount('scenario_steps', 0);
    }

    public function test_update_rejects_a_run_as_login_from_another_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $foreignLogin = AuthLogin::factory()->create([
            'auth_area_id' => AuthArea::factory()->create(['project_id' => $this->createOwnedProject(User::factory()->create())->id])->id,
        ]);

        $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [['label' => 'Pay', 'method' => 'POST', 'url' => 'https://api.example.com/pay', 'auth_login_id' => $foreignLogin->id]],
        ])->assertStatus(422)->assertJsonValidationErrors(['0.auth_login_id']);
    }

    public function test_deleting_a_login_clears_the_steps_run_as_and_duplicate_copies_it(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $login = AuthLogin::factory()->create([
            'auth_area_id' => AuthArea::factory()->create(['project_id' => $project->id])->id,
        ]);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id, 'auth_login_id' => $login->id]);

        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.steps.0.auth_login_id', $login->id);

        $login->delete();

        $this->assertDatabaseMissing('scenario_steps', ['auth_login_id' => $login->id]);
        $this->assertDatabaseCount('scenario_steps', 2);
    }

    // -------------------------------------------------------------------------
    // GET /api/scenario-suites/{suite}
    // -------------------------------------------------------------------------

    public function test_show_returns_suite_with_steps(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioStep::factory()->count(2)->create(['scenario_suite_id' => $suite->id]);

        $response = $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $suite->id)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonCount(2, 'data.steps');
    }

    public function test_show_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/scenario-suites/{$suite->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();

        $this->getJson("/api/scenario-suites/{$suite->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/scenario-suites/{suite}
    // -------------------------------------------------------------------------

    public function test_update_renames_suite(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create([
            'project_id' => $project->id,
            'created_by' => $user->id,
            'name' => 'Old Name',
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/scenario-suites/{$suite->id}", ['name' => 'New Name']);

        $response->assertStatus(200)
            ->assertJsonPath('data.name', 'New Name');

        $this->assertDatabaseHas('scenario_suites', ['id' => $suite->id, 'name' => 'New Name']);
    }

    public function test_update_updates_thread_count(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create([
            'project_id' => $project->id,
            'created_by' => $user->id,
            'thread_count' => 5,
        ]);

        $this->actingAs($user)
            ->putJson("/api/scenario-suites/{$suite->id}", ['thread_count' => 20])
            ->assertStatus(200)
            ->assertJsonPath('data.thread_count', 20);

        $this->assertDatabaseHas('scenario_suites', ['id' => $suite->id, 'thread_count' => 20]);
    }

    public function test_update_syncs_steps_when_provided(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioStep::factory()->count(3)->create(['scenario_suite_id' => $suite->id]);

        $response = $this->actingAs($user)->putJson("/api/scenario-suites/{$suite->id}", [
            'steps' => [
                ['label' => 'Only Step', 'method' => 'GET', 'url' => 'https://example.com/health'],
            ],
        ]);

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data.steps')
            ->assertJsonPath('data.steps.0.label', 'Only Step');

        $this->assertDatabaseCount('scenario_steps', 1);
    }

    public function test_update_preserves_steps_when_not_provided(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        ScenarioStep::factory()->count(2)->create(['scenario_suite_id' => $suite->id]);

        $this->actingAs($user)
            ->putJson("/api/scenario-suites/{$suite->id}", ['name' => 'Updated Name'])
            ->assertStatus(200)
            ->assertJsonCount(2, 'data.steps');
    }

    public function test_update_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->putJson("/api/scenario-suites/{$suite->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();

        $this->putJson("/api/scenario-suites/{$suite->id}", ['name' => 'Test'])->assertStatus(401);
    }

    public function test_update_rejects_thread_count_above_50(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $this->actingAs($user)
            ->putJson("/api/scenario-suites/{$suite->id}", ['thread_count' => 99])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['thread_count']);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/scenario-suites/{suite}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_suite_and_returns_204(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $this->actingAs($user)
            ->deleteJson("/api/scenario-suites/{$suite->id}")
            ->assertStatus(204);

        $this->assertSoftDeleted($suite);
        $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}")->assertStatus(404);
        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/scenario-suites")
            ->assertStatus(200)
            ->assertJsonCount(0, 'data');
        $this->actingAs($user)->getJson("/api/scenario-suites/{$suite->id}/runs")->assertStatus(404);
    }

    public function test_destroy_keeps_steps_and_runs_until_pruned(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $step = ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id]);
        $run = ScenarioRun::factory()->create(['scenario_suite_id' => $suite->id, 'created_by' => $user->id]);

        $this->actingAs($user)
            ->deleteJson("/api/scenario-suites/{$suite->id}")
            ->assertStatus(204);

        $this->assertModelExists($step);
        $this->assertModelExists($run);
        $this->actingAs($user)->getJson("/api/scenario-runs/{$run->id}")->assertStatus(404);
    }

    // -------------------------------------------------------------------------
    // POST /api/scenario-suites/{suite}/restore
    // -------------------------------------------------------------------------

    public function test_restore_brings_back_a_deleted_suite_with_its_id_steps_and_run_history(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id, 'name' => 'Checkout']);
        $step = ScenarioStep::factory()->create(['scenario_suite_id' => $suite->id]);
        $run = ScenarioRun::factory()->create(['scenario_suite_id' => $suite->id, 'created_by' => $user->id]);
        $this->actingAs($user)->deleteJson("/api/scenario-suites/{$suite->id}")->assertStatus(204);

        $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/restore")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $suite->id)
            ->assertJsonPath('data.name', 'Checkout')
            ->assertJsonPath('data.steps.0.id', $step->id);

        $this->assertNotSoftDeleted($suite);
        $this->actingAs($user)
            ->getJson("/api/scenario-suites/{$suite->id}/runs")
            ->assertStatus(200)
            ->assertJsonPath('data.0.id', $run->id);
    }

    public function test_a_read_only_qa_member_can_restore_a_deleted_workflow(): void
    {
        // ADR 025: Workflows are member-level, so restoring is too.
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $qa = User::factory()->create();
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $owner->id]);
        $suite->delete();

        $this->actingAs($qa)->postJson("/api/scenario-suites/{$suite->id}/restore")->assertStatus(200);
        $this->assertNotSoftDeleted($suite);
    }

    public function test_restore_returns_404_for_a_suite_that_is_not_deleted(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);

        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/restore")->assertStatus(404);
    }

    public function test_restore_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);
        $suite->delete();

        $this->actingAs($user)->postJson("/api/scenario-suites/{$suite->id}/restore")->assertStatus(404);
        $this->assertSoftDeleted($suite);
    }

    public function test_restore_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();
        $suite->delete();

        $this->postJson("/api/scenario-suites/{$suite->id}/restore")->assertStatus(401);
    }

    public function test_prune_deletes_suites_deleted_over_a_day_ago_with_their_steps_and_runs(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $old = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $oldStep = ScenarioStep::factory()->create(['scenario_suite_id' => $old->id]);
        $oldRun = ScenarioRun::factory()->create(['scenario_suite_id' => $old->id, 'created_by' => $user->id]);
        $recent = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $live = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $this->travelTo(now()->subHours(25), fn () => $old->delete());
        $recent->delete();

        $this->artisan('scenario-suites:prune-deleted')
            ->expectsOutput('Deleted 1 Workflow for good.')
            ->assertSuccessful();

        $this->assertModelMissing($old);
        $this->assertModelMissing($oldStep);
        $this->assertModelMissing($oldRun);
        $this->assertSoftDeleted($recent);
        $this->assertNotSoftDeleted($live);
        $this->actingAs($user)->postJson("/api/scenario-suites/{$old->id}/restore")->assertStatus(404);
    }

    public function test_destroy_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->deleteJson("/api/scenario-suites/{$suite->id}")
            ->assertStatus(404);
    }

    public function test_destroy_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();

        $this->deleteJson("/api/scenario-suites/{$suite->id}")->assertStatus(401);
    }

    public function test_a_read_only_qa_member_can_create_update_duplicate_and_delete_workflows(): void
    {
        // ADR 025: Workflows are member-level, so a member without edit rights keeps them.
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $qa = User::factory()->create();
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $ownersSuite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $owner->id, 'name' => 'Owner race']);

        $created = $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/scenario-suites", ['name' => 'QA race'])
            ->assertStatus(201)
            ->assertJsonPath('data.created_by', $qa->id)
            ->json('data.id');

        $this->actingAs($qa)
            ->putJson("/api/scenario-suites/{$ownersSuite->id}", ['name' => 'Owner race, edited by QA'])
            ->assertStatus(200);
        $this->assertDatabaseHas('scenario_suites', ['id' => $ownersSuite->id, 'name' => 'Owner race, edited by QA']);

        $this->actingAs($qa)
            ->postJson("/api/scenario-suites/{$ownersSuite->id}/duplicate")
            ->assertStatus(201)
            ->assertJsonPath('data.name', 'Owner race, edited by QA (copy)');

        $this->actingAs($qa)->deleteJson("/api/scenario-suites/{$ownersSuite->id}")->assertStatus(204);
        $this->actingAs($qa)->deleteJson("/api/scenario-suites/{$created}")->assertStatus(204);
        $this->assertSoftDeleted('scenario_suites', ['id' => $ownersSuite->id]);
        $this->assertSoftDeleted('scenario_suites', ['id' => $created]);
    }

    // -------------------------------------------------------------------------
    // POST /api/scenario-suites/{suite}/duplicate
    // -------------------------------------------------------------------------

    public function test_duplicate_creates_copy_with_name_suffix(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $suite = ScenarioSuite::factory()->create([
            'project_id' => $project->id,
            'created_by' => $user->id,
            'name' => 'Coupon Race',
            'description' => 'Tests duplicate coupon redemption',
            'thread_count' => 50,
            'delay_ms' => 10,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Coupon Race (copy)')
            ->assertJsonPath('data.description', 'Tests duplicate coupon redemption')
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.created_by', $user->id)
            ->assertJsonPath('data.thread_count', 50)
            ->assertJsonPath('data.delay_ms', 10);

        $this->assertDatabaseCount('scenario_suites', 2);
    }

    public function test_duplicate_copies_all_steps_verbatim(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $user->id]);
        $step = ScenarioStep::factory()->create([
            'scenario_suite_id' => $suite->id,
            'endpoint_id' => $endpoint->id,
            'sort_order' => 0,
            'label' => 'Redeem Coupon',
            'method' => 'POST',
            'url' => '{{baseUrl}}/concurrency-fixtures/{{fixtureId}}/claim',
            'headers' => ['Authorization' => 'Bearer {{authToken}}'],
            'body' => ['code' => 'SAVE10'],
            'assertions' => ['perThread' => [['type' => 'status', 'operator' => 'eq', 'expected' => 201]]],
            'extract' => [['jsonPath' => 'data.id', 'variableKey' => 'fixtureId', 'scope' => 'env']],
            'thread_count' => 50,
            'delay_ms' => 0,
            'auth_type' => 'bearer',
            'auth_config' => ['token' => '{{authToken}}'],
            'enabled' => false,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/duplicate");

        $response->assertStatus(201)->assertJsonCount(1, 'data.steps');

        $copiedStep = $response->json('data.steps.0');
        $this->assertNotEquals($step->id, $copiedStep['id']);
        $this->assertSame($endpoint->id, $copiedStep['endpoint_id']);
        $this->assertSame('Redeem Coupon', $copiedStep['label']);
        $this->assertSame('POST', $copiedStep['method']);
        $this->assertSame('{{baseUrl}}/concurrency-fixtures/{{fixtureId}}/claim', $copiedStep['url']);
        $this->assertSame(['Authorization' => 'Bearer {{authToken}}'], $copiedStep['headers']);
        $this->assertSame(['code' => 'SAVE10'], $copiedStep['body']);
        $this->assertEquals(['perThread' => [['type' => 'status', 'operator' => 'eq', 'expected' => 201]]], $copiedStep['assertions']);
        $this->assertEquals([['jsonPath' => 'data.id', 'variableKey' => 'fixtureId', 'scope' => 'env']], $copiedStep['extract']);
        $this->assertSame(50, $copiedStep['thread_count']);
        $this->assertSame(0, $copiedStep['delay_ms']);
        $this->assertSame('bearer', $copiedStep['auth_type']);
        $this->assertSame(['token' => '{{authToken}}'], $copiedStep['auth_config']);
        $this->assertFalse($copiedStep['enabled']);

        $this->assertDatabaseCount('scenario_steps', 2);
    }

    public function test_duplicate_returns_404_for_another_users_suite(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);
        $suite = ScenarioSuite::factory()->create(['project_id' => $project->id, 'created_by' => $other->id]);

        $this->actingAs($user)
            ->postJson("/api/scenario-suites/{$suite->id}/duplicate")
            ->assertStatus(404);

        $this->assertDatabaseCount('scenario_suites', 1);
    }

    public function test_duplicate_requires_authentication(): void
    {
        $suite = ScenarioSuite::factory()->create();

        $this->postJson("/api/scenario-suites/{$suite->id}/duplicate")->assertStatus(401);
    }
}
