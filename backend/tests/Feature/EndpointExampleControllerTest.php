<?php

namespace Tests\Feature;

use App\Models\Endpoint;
use App\Models\EndpointExample;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EndpointExampleControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/endpoints/{endpoint}/examples
    // -------------------------------------------------------------------------

    public function test_index_returns_examples_for_owned_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        EndpointExample::factory()->count(3)->create(['endpoint_id' => $endpoint->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        $otherEndpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);
        EndpointExample::factory()->count(2)->create(['endpoint_id' => $otherEndpoint->id]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/examples");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [[
                    'id', 'endpoint_id', 'name',
                    'request_method', 'request_url',
                    'request_headers', 'request_query_params', 'request_body',
                    'response_status_code', 'response_body', 'response_headers', 'response_body_text', 'order',
                    'created_at', 'updated_at',
                ]],
            ]);
    }

    public function test_index_returns_examples_ordered_by_order_column(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        EndpointExample::factory()->create(['endpoint_id' => $endpoint->id, 'name' => 'Third', 'order' => 2]);
        EndpointExample::factory()->create(['endpoint_id' => $endpoint->id, 'name' => 'First', 'order' => 0]);
        EndpointExample::factory()->create(['endpoint_id' => $endpoint->id, 'name' => 'Second', 'order' => 1]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}/examples");

        $response->assertStatus(200);
        $names = collect($response->json('data'))->pluck('name')->all();
        $this->assertSame(['First', 'Second', 'Third'], $names);
    }

    public function test_index_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}/examples")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->getJson("/api/endpoints/{$endpoint->id}/examples")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/endpoints/{endpoint}/examples
    // -------------------------------------------------------------------------

    public function test_store_creates_example_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $payload = [
            'name' => 'Happy Path',
            'request_headers' => ['Authorization' => 'Bearer token123'],
            'request_query_params' => ['page' => '1'],
            'request_body' => ['email' => 'user@example.com'],
            'response_status_code' => 200,
            'response_body' => ['id' => 1, 'email' => 'user@example.com'],
            'order' => 0,
        ];

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", $payload);

        $response->assertStatus(201)
            ->assertJsonPath('data.endpoint_id', $endpoint->id)
            ->assertJsonPath('data.name', 'Happy Path')
            ->assertJsonPath('data.response_status_code', 200)
            ->assertJsonPath('data.order', 0)
            ->assertJsonStructure(['data' => [
                'id', 'endpoint_id', 'name',
                'request_method', 'request_url',
                'request_headers', 'request_query_params', 'request_body',
                'response_status_code', 'response_body', 'order',
                'created_at', 'updated_at',
            ]]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('endpoint_examples', [
            'endpoint_id' => $endpoint->id,
            'name' => 'Happy Path',
            'response_status_code' => 200,
        ]);
    }

    public function test_an_example_made_through_the_api_is_never_a_generated_one(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        // Only an import writes `generated` (UX-sync-no-examples); the API ignores it.
        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", ['name' => 'Mine', 'generated' => true]);

        $response->assertStatus(201)->assertJsonPath('data.generated', false);
        $this->assertFalse(EndpointExample::findOrFail($response->json('data.id'))->generated);
    }

    public function test_store_persists_executed_request_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Executed Snapshot',
            'request_method' => 'POST',
            'request_url' => 'https://api.example.com/api/auth/login',
            'request_headers' => ['Authorization' => 'Bearer resolved-token'],
            'request_body' => ['email' => 'user@example.com'],
            'response_status_code' => 200,
            'response_body' => ['token' => 'abc123'],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.request_method', 'POST')
            ->assertJsonPath('data.request_url', 'https://api.example.com/api/auth/login');

        $this->assertDatabaseHas('endpoint_examples', [
            'endpoint_id' => $endpoint->id,
            'request_method' => 'POST',
            'request_url' => 'https://api.example.com/api/auth/login',
        ]);
    }

    public function test_store_allows_null_executed_request_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Minimal',
            'request_method' => null,
            'request_url' => null,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.request_method', null)
            ->assertJsonPath('data.request_url', null);
    }

    public function test_store_creates_example_with_null_json_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Minimal Example',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Minimal Example')
            ->assertJsonPath('data.request_method', null)
            ->assertJsonPath('data.request_url', null)
            ->assertJsonPath('data.request_headers', null)
            ->assertJsonPath('data.request_query_params', null)
            ->assertJsonPath('data.request_body', null)
            ->assertJsonPath('data.response_status_code', null)
            ->assertJsonPath('data.response_body', null);
    }

    public function test_store_persists_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $snapshot = [
            'dto' => [['name' => 'email', 'type' => 'string']],
            'resource' => [['name' => 'id', 'type' => 'string'], ['name' => 'email', 'type' => 'string']],
        ];

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'With Snapshot',
            'contract_snapshot' => $snapshot,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.contract_snapshot', $snapshot);

        $this->assertDatabaseHas('endpoint_examples', ['endpoint_id' => $endpoint->id, 'name' => 'With Snapshot']);
    }

    public function test_store_persists_the_response_half_of_the_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $snapshot = [
            'dto' => null,
            'resource' => [['name' => 'id', 'type' => 'string']],
            'response' => [
                'shape' => 'paginated',
                'wrapped' => true,
                'extra' => [['name' => 'message', 'type' => 'string']],
            ],
        ];

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Paginated Snapshot',
            'contract_snapshot' => $snapshot,
        ])->assertStatus(201);

        // The JSON column hands keys back in its own order, so compare by value, not key order.
        $this->assertEquals($snapshot, $response->json('data.contract_snapshot'));

        $stored = EndpointExample::query()->where('endpoint_id', $endpoint->id)->firstOrFail();
        $this->assertEquals($snapshot, $stored->contract_snapshot);
    }

    public function test_store_accepts_a_response_half_with_no_extra_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $snapshot = ['dto' => null, 'resource' => [], 'response' => ['shape' => 'single', 'wrapped' => false, 'extra' => []]];

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'No Extras',
            'contract_snapshot' => $snapshot,
        ])->assertStatus(201)
            ->assertJsonPath('data.contract_snapshot.response.extra', []);
    }

    public function test_store_rejects_an_invalid_response_half_of_the_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Bad Snapshot',
            'contract_snapshot' => [
                'resource' => [],
                'response' => ['shape' => 'cursor', 'wrapped' => 'yes', 'extra' => [['type' => 'string']]],
            ],
        ])->assertStatus(422)
            ->assertJsonValidationErrors([
                'contract_snapshot.response.shape',
                'contract_snapshot.response.wrapped',
                'contract_snapshot.response.extra.0.name',
            ]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Partial Snapshot',
            'contract_snapshot' => ['resource' => [], 'response' => ['shape' => 'single', 'wrapped' => true]],
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['contract_snapshot.response']);

        $this->assertDatabaseMissing('endpoint_examples', ['endpoint_id' => $endpoint->id]);
    }

    public function test_store_accepts_a_null_response_half_when_no_resource_is_linked(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'No Resource',
            'contract_snapshot' => ['dto' => [['name' => 'email', 'type' => 'string']], 'resource' => null, 'response' => null],
        ])->assertStatus(201)
            ->assertJsonPath('data.contract_snapshot.response', null);
    }

    public function test_update_accepts_a_null_response_half_when_no_resource_is_linked(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)->putJson("/api/examples/{$example->id}", [
            'contract_snapshot' => ['dto' => null, 'resource' => null, 'response' => null],
        ])->assertOk()
            ->assertJsonPath('data.contract_snapshot.response', null);
    }

    public function test_update_persists_the_response_half_of_the_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $snapshot = ['dto' => null, 'resource' => [], 'response' => ['shape' => 'list', 'wrapped' => true, 'extra' => []]];

        $this->actingAs($user)->putJson("/api/examples/{$example->id}", [
            'contract_snapshot' => $snapshot,
        ])->assertOk()
            ->assertJsonPath('data.contract_snapshot.response.shape', 'list');

        $this->assertEquals($snapshot, $example->fresh()?->contract_snapshot);
    }

    public function test_store_allows_null_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'No Snapshot',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.contract_snapshot', null);
    }

    public function test_store_rejects_malformed_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", [
                'name' => 'Bad Snapshot',
                'contract_snapshot' => ['dto' => [['name' => 'email']]],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['contract_snapshot.dto.0.type']);
    }

    public function test_store_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", ['name' => 'Test'])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->postJson("/api/endpoints/{$endpoint->id}/examples", ['name' => 'Test'])
            ->assertStatus(401);
    }

    public function test_store_requires_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_rejects_invalid_response_status_code(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", [
                'name' => 'Bad Status',
                'response_status_code' => 999,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['response_status_code']);
    }

    public function test_store_rejects_non_array_json_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", [
                'name' => 'Bad Fields',
                'request_headers' => 'not-an-array',
                'request_body' => 'not-an-array',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['request_headers', 'request_body']);
    }

    public function test_store_persists_response_headers_and_a_text_body(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Rate limited',
            'response_status_code' => 429,
            'response_headers' => ['Retry-After' => '30', 'Content-Type' => 'text/plain'],
            'response_body_text' => 'Too many requests, slow down.',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.response_headers', ['Retry-After' => '30', 'Content-Type' => 'text/plain'])
            ->assertJsonPath('data.response_body_text', 'Too many requests, slow down.')
            ->assertJsonPath('data.response_body', null);

        $example = EndpointExample::findOrFail($response->json('data.id'));
        $this->assertSame(['Retry-After' => '30', 'Content-Type' => 'text/plain'], $example->response_headers);
        $this->assertSame('Too many requests, slow down.', $example->response_body_text);
    }

    public function test_store_rejects_a_text_body_beside_a_json_body_and_non_string_header_values(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", [
                'name' => 'Both bodies',
                'response_body' => ['id' => 1],
                'response_body_text' => 'id=1',
                'response_headers' => ['X-Nested' => ['a' => 'b']],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['response_body_text', 'response_headers.X-Nested']);

        $this->assertDatabaseCount('endpoint_examples', 0);
    }

    public function test_store_keeps_only_the_text_body_beside_an_empty_json_body(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        // `prohibits` treats `[]` as absent, so the service keeps the example to one body.
        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Text',
            'response_body' => [],
            'response_body_text' => 'plain',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.response_body', null)
            ->assertJsonPath('data.response_body_text', 'plain');
        $this->assertNull(EndpointExample::findOrFail($response->json('data.id'))->response_body);
    }

    public function test_store_defaults_order_to_zero_when_omitted(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/examples", ['name' => 'No Order']);

        $response->assertStatus(201)
            ->assertJsonPath('data.order', 0);
    }

    // -------------------------------------------------------------------------
    // GET /api/examples/{example}
    // -------------------------------------------------------------------------

    public function test_show_returns_owned_example(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id, 'name' => 'Auth Example']);

        $this->actingAs($user)
            ->getJson("/api/examples/{$example->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $example->id)
            ->assertJsonPath('data.endpoint_id', $endpoint->id)
            ->assertJsonPath('data.name', 'Auth Example');
    }

    public function test_show_returns_404_for_another_users_example(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->getJson("/api/examples/{$example->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $example = EndpointExample::factory()->create();

        $this->getJson("/api/examples/{$example->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/examples/{example}
    // -------------------------------------------------------------------------

    public function test_update_renames_example(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id, 'name' => 'Old Name']);

        $response = $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", ['name' => 'New Name']);

        $response->assertStatus(200)
            ->assertJsonPath('data.name', 'New Name');

        $this->assertDatabaseHas('endpoint_examples', ['id' => $example->id, 'name' => 'New Name']);
    }

    public function test_update_patches_json_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create([
            'endpoint_id' => $endpoint->id,
            'response_status_code' => 200,
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", [
                'response_status_code' => 422,
                'response_body' => ['errors' => ['name' => ['required']]],
            ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.response_status_code', 422);

        $this->assertDatabaseHas('endpoint_examples', ['id' => $example->id, 'response_status_code' => 422]);
    }

    public function test_update_writing_one_kind_of_response_body_clears_the_other(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create([
            'endpoint_id' => $endpoint->id,
            'response_body' => ['id' => 1],
        ]);

        $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", ['response_body_text' => 'id,name'])
            ->assertStatus(200)
            ->assertJsonPath('data.response_body_text', 'id,name')
            ->assertJsonPath('data.response_body', null);
        $this->assertNull($example->fresh()?->response_body);

        $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", ['response_body' => ['id' => 2]])
            ->assertStatus(200)
            ->assertJsonPath('data.response_body', ['id' => 2])
            ->assertJsonPath('data.response_body_text', null);
        $this->assertNull($example->fresh()?->response_body_text);
    }

    public function test_update_rejects_a_text_body_beside_a_json_body_and_non_string_header_values(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id, 'response_body' => ['id' => 1]]);

        $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", [
                'response_body' => ['id' => 2],
                'response_body_text' => 'id=2',
                'response_headers' => ['X-Nested' => ['a' => 'b']],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['response_body_text', 'response_headers.X-Nested']);

        $this->assertEquals((object) ['id' => 1], $example->fresh()?->response_body);
        $this->assertNull($example->fresh()?->response_body_text);
    }

    public function test_store_keeps_empty_and_nested_json_objects_as_objects(): void
    {
        // UX-saved-empty-object-becomes-list: PHP decodes `{}` to `[]`, so a saved `{}` body
        // used to come back as `[]`. Objects stay objects; lists stay lists.
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/endpoints/{$endpoint->id}/examples", [
            'name' => 'Empty Bodies',
            'request_body' => new \stdClass,
            'response_body' => ['meta' => new \stdClass, 'tags' => [], 'items' => [new \stdClass]],
        ]);

        $response->assertStatus(201);
        $this->assertBodies($response->getContent(), '{}', '{"meta":{},"tags":[],"items":[{}]}');

        $id = $response->json('data.id');
        $this->assertBodies($this->actingAs($user)->getJson("/api/examples/{$id}")->assertOk()->getContent(), '{}', '{"meta":{},"tags":[],"items":[{}]}');
        $this->assertSame('{}', EndpointExample::query()->findOrFail($id)->getRawOriginal('request_body'));
    }

    public function test_update_keeps_empty_object_and_empty_list_bodies_apart(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $response = $this->actingAs($user)->putJson("/api/examples/{$example->id}", [
            'request_body' => [],
            'response_body' => ['data' => new \stdClass],
        ]);

        $response->assertOk();
        $this->assertBodies($response->getContent(), '[]', '{"data":{}}');
        $this->assertBodies($this->actingAs($user)->getJson("/api/examples/{$example->id}")->getContent(), '[]', '{"data":{}}');
    }

    public function test_update_writes_an_object_body_over_a_stored_empty_list(): void
    {
        // A row saved before the fix holds `[]` where the user meant `{}`. Re-saving `{}` must
        // count as a change, or the UPDATE leaves the column out and a reload shows `[]` again.
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create([
            'endpoint_id' => $endpoint->id,
            'request_body' => [],
            'response_body' => ['meta' => []],
        ]);

        $this->actingAs($user)->putJson("/api/examples/{$example->id}", [
            'request_body' => new \stdClass,
            'response_body' => ['meta' => new \stdClass],
        ])->assertOk();

        $this->assertBodies($this->actingAs($user)->getJson("/api/examples/{$example->id}")->getContent(), '{}', '{"meta":{}}');
        $fresh = $example->fresh();
        $this->assertNotNull($fresh);
        $this->assertSame('{}', $fresh->getRawOriginal('request_body'));
        $this->assertSame('{"meta": {}}', $fresh->getRawOriginal('response_body'));
    }

    /** Compare the bodies in the raw JSON, since `$response->json()` decodes `{}` to `[]` again. */
    private function assertBodies(string|false $content, string $requestBody, string $responseBody): void
    {
        $data = json_decode((string) $content)->data;
        $this->assertSame($requestBody, json_encode($data->request_body));
        $this->assertSame($responseBody, json_encode($data->response_body));
    }

    public function test_update_patches_contract_snapshot(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $snapshot = ['dto' => null, 'resource' => [['name' => 'id', 'type' => 'string']]];

        $response = $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", ['contract_snapshot' => $snapshot]);

        $response->assertStatus(200)
            ->assertJsonPath('data.contract_snapshot', $snapshot);
    }

    public function test_update_returns_404_for_another_users_example(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $example = EndpointExample::factory()->create();

        $this->putJson("/api/examples/{$example->id}", ['name' => 'Test'])->assertStatus(401);
    }

    public function test_update_rejects_empty_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->putJson("/api/examples/{$example->id}", ['name' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/examples/{example}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_example_and_returns_204(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/examples/{$example->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('endpoint_examples', ['id' => $example->id]);
    }

    public function test_destroy_does_not_delete_parent_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/examples/{$example->id}")
            ->assertStatus(204);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id]);
    }

    public function test_destroy_returns_404_for_another_users_example(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);
        $example = EndpointExample::factory()->create(['endpoint_id' => $endpoint->id]);

        $this->actingAs($user)
            ->deleteJson("/api/examples/{$example->id}")
            ->assertStatus(404);
    }

    public function test_destroy_requires_authentication(): void
    {
        $example = EndpointExample::factory()->create();

        $this->deleteJson("/api/examples/{$example->id}")->assertStatus(401);
    }
}
