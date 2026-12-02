<?php

namespace Tests\Feature;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\Resource;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EndpointControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/endpoints
    // -------------------------------------------------------------------------

    public function test_index_returns_endpoints_for_owned_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Endpoint::factory()->count(3)->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        Endpoint::factory()->count(2)->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/endpoints");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'folder_id', 'order', 'resource_id', 'request_schema_id', 'method', 'path', 'name', 'description', 'auth_type', 'auth_config', 'query_params', 'headers', 'path_params', 'body', 'body_mode', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_endpoints_ordered_by_order_then_created_at(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $second = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 1, 'created_at' => now()->subMinutes(5)]);
        $first = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 0, 'created_at' => now()]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/endpoints");

        $response->assertJsonPath('data.0.id', $first->id)
            ->assertJsonPath('data.1.id', $second->id);
    }

    public function test_index_exposes_order_field(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Endpoint::factory()->create(['project_id' => $project->id, 'order' => 3]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/endpoints");

        $response->assertStatus(200)->assertJsonPath('data.0.order', 3);
    }

    public function test_index_exposes_source_on_imported_endpoints_and_null_on_hand_made_ones(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $manual = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 0]);
        $imported = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 1, 'source_key' => 'GET /users/{}', 'source_hash' => str_repeat('a', 64)]);
        $removed = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 2, 'source_key' => 'DELETE /users/{}', 'source_hash' => str_repeat('b', 64), 'source_removed_at' => '2026-09-30 12:00:00']);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/endpoints");

        $response->assertStatus(200)
            ->assertJsonPath('data.0.id', $manual->id)
            ->assertJsonPath('data.0.source', null)
            ->assertJsonPath('data.1.id', $imported->id)
            ->assertJsonPath('data.1.source', ['key' => 'GET /users/{}', 'removed_at' => null])
            ->assertJsonPath('data.2.id', $removed->id)
            ->assertJsonPath('data.2.source.key', 'DELETE /users/{}');
        $this->assertStringStartsWith('2026-09-30T12:00:00', $response->json('data.2.source.removed_at'));
        $this->assertArrayNotHasKey('hash', $response->json('data.1.source'));
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/endpoints")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/endpoints")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/endpoints
    // -------------------------------------------------------------------------

    public function test_store_creates_endpoint_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/users',
            'description' => 'Create a new user.',
            'auth_type' => 'bearer',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.resource_id', null)
            ->assertJsonPath('data.method', 'POST')
            ->assertJsonPath('data.path', '/api/users')
            ->assertJsonPath('data.name', null)
            ->assertJsonPath('data.description', 'Create a new user.')
            ->assertJsonPath('data.auth_type', 'bearer')
            ->assertJsonPath('data.auth_config', null)
            ->assertJsonStructure(['data' => ['id', 'project_id', 'folder_id', 'order', 'resource_id', 'request_schema_id', 'method', 'path', 'name', 'description', 'auth_type', 'auth_config', 'query_params', 'headers', 'path_params', 'body', 'body_mode', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('endpoints', [
            'project_id' => $project->id,
            'method' => 'POST',
            'path' => '/api/users',
            'auth_type' => 'bearer',
        ]);
    }

    public function test_store_creates_endpoint_with_auth_config(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'bearer',
            'auth_config' => ['type' => 'bearer', 'tokenVariable' => 'access_token'],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.auth_type', 'bearer')
            ->assertJsonPath('data.auth_config.tokenVariable', 'access_token');

        $this->assertDatabaseHas('endpoints', ['path' => '/api/users', 'auth_type' => 'bearer']);
    }

    public function test_store_creates_endpoint_with_none_auth(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/public',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.auth_type', 'none')
            ->assertJsonPath('data.auth_config', null);
    }

    public function test_store_persists_query_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $params = [
            ['key' => 'page', 'value' => '1', 'enabled' => true],
            ['key' => 'per_page', 'value' => '20', 'enabled' => false],
        ];

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
            'query_params' => $params,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.query_params.0.key', 'page')
            ->assertJsonPath('data.query_params.0.value', '1')
            ->assertJsonPath('data.query_params.0.enabled', true)
            ->assertJsonPath('data.query_params.1.key', 'per_page')
            ->assertJsonPath('data.query_params.1.enabled', false);
    }

    public function test_store_defaults_query_params_to_null(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.query_params', null);
    }

    public function test_store_persists_headers(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $headers = [
            ['key' => 'X-Tenant-Id', 'value' => 'acme', 'enabled' => true],
            ['key' => 'Idempotency-Key', 'value' => '{{run_id}}', 'enabled' => false],
        ];

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
            'headers' => $headers,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.headers.0.key', 'X-Tenant-Id')
            ->assertJsonPath('data.headers.0.value', 'acme')
            ->assertJsonPath('data.headers.0.enabled', true)
            ->assertJsonPath('data.headers.1.key', 'Idempotency-Key')
            ->assertJsonPath('data.headers.1.enabled', false);
    }

    public function test_store_normalizes_null_header_key_or_value_to_empty_string(): void
    {
        // A null key/value used to crash the frontend's interpolation the moment this
        // endpoint's tab was opened (`interpolate()` called `.replace()` on null) —
        // nothing rejects this shape, so it's normalized to '' instead (matches the
        // request's global ConvertEmptyStringsToNull middleware already turning a
        // client-sent '' into null before this point, so rejecting null outright would
        // also reject an ordinary freshly-added, not-yet-filled-in header row).
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
            'headers' => [['key' => null, 'value' => null, 'enabled' => true]],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.headers.0.key', '')
            ->assertJsonPath('data.headers.0.value', '');
    }

    public function test_store_normalizes_null_query_param_key_or_value_to_empty_string(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
            'query_params' => [['key' => null, 'value' => null, 'enabled' => true]],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.query_params.0.key', '')
            ->assertJsonPath('data.query_params.0.value', '');
    }

    public function test_store_and_update_accept_the_multipart_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $rows = '[{"key":"avatar","type":"file","file_name":"face.png","enabled":true}]';

        $id = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/avatars',
            'auth_type' => 'none',
            'body' => $rows,
            'body_mode' => 'multipart',
        ])->assertStatus(201)->assertJsonPath('data.body_mode', 'multipart')->json('data.id');

        $this->actingAs($user)->putJson("/api/endpoints/{$id}", ['body_mode' => 'raw'])
            ->assertStatus(200)->assertJsonPath('data.body_mode', 'raw');
        $this->actingAs($user)->putJson("/api/endpoints/{$id}", ['body_mode' => 'multipart'])
            ->assertStatus(200)->assertJsonPath('data.body_mode', 'multipart')->assertJsonPath('data.body', $rows);

        $this->actingAs($user)->putJson("/api/endpoints/{$id}", ['body_mode' => 'graphql'])->assertStatus(422);
    }

    public function test_update_accepts_the_binary_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $body = '{"file_name":"report.pdf"}';

        $id = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/reports',
            'auth_type' => 'none',
            'body' => $body,
            'body_mode' => 'binary',
        ])->assertStatus(201)->assertJsonPath('data.body_mode', 'binary')->json('data.id');

        $this->actingAs($user)->putJson("/api/endpoints/{$id}", ['body_mode' => 'binary'])
            ->assertStatus(200)->assertJsonPath('data.body_mode', 'binary')->assertJsonPath('data.body', $body);
    }

    public function test_store_persists_body_and_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/users',
            'auth_type' => 'none',
            'body' => '{"name":"Ada"}',
            'body_mode' => 'form',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.body', '{"name":"Ada"}')
            ->assertJsonPath('data.body_mode', 'form');
    }

    public function test_store_defaults_body_to_null(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.body', null)
            ->assertJsonPath('data.body_mode', null);
    }

    public function test_store_rejects_invalid_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/users',
            'auth_type' => 'none',
            'body_mode' => 'not-a-real-mode',
        ])->assertStatus(422);
    }

    public function test_store_defaults_headers_to_null(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.headers', null);
    }

    public function test_store_persists_name_field(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'name' => 'List Users',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'List Users');

        $this->assertDatabaseHas('endpoints', ['path' => '/api/users', 'name' => 'List Users']);
    }

    public function test_store_creates_endpoint_without_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.description', null)
            ->assertJsonPath('data.auth_type', 'none');
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ])->assertStatus(404);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);

        $this->actingAs($qa)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ])->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/endpoints", [])->assertStatus(401);
    }

    public function test_store_rejects_missing_required_fields(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method', 'path', 'auth_type']);
    }

    public function test_store_rejects_invalid_http_method(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'INVALID',
                'path' => '/api/users',
                'auth_type' => 'none',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method']);
    }

    public function test_store_rejects_invalid_auth_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users',
                'auth_type' => 'digest',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['auth_type']);
    }

    public function test_store_accepts_all_valid_http_methods(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        foreach (HttpMethod::cases() as $method) {
            $this->actingAs($user)
                ->postJson("/api/projects/{$project->id}/endpoints", [
                    'method' => $method->value,
                    'path' => '/api/test',
                    'auth_type' => 'none',
                ])
                ->assertStatus(201)
                ->assertJsonPath('data.method', $method->value);
        }
    }

    public function test_store_accepts_all_valid_auth_types(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        foreach (AuthType::cases() as $authType) {
            $this->actingAs($user)
                ->postJson("/api/projects/{$project->id}/endpoints", [
                    'method' => 'GET',
                    'path' => '/api/test',
                    'auth_type' => $authType->value,
                ])
                ->assertStatus(201)
                ->assertJsonPath('data.auth_type', $authType->value);
        }
    }

    // -------------------------------------------------------------------------
    // GET /api/endpoints/{endpoint}
    // -------------------------------------------------------------------------

    public function test_show_returns_endpoint_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'method' => 'GET',
            'path' => '/api/items',
            'description' => null,
            'auth_type' => AuthType::None,
        ]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $endpoint->id)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.resource_id', null)
            ->assertJsonPath('data.method', 'GET')
            ->assertJsonPath('data.path', '/api/items')
            ->assertJsonPath('data.description', null)
            ->assertJsonPath('data.auth_type', 'none')
            ->assertJsonPath('data.auth_config', null);

        $this->assertNotNull($response->json('data.created_at'));
        $this->assertNotNull($response->json('data.updated_at'));
    }

    public function test_show_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/endpoints/{$endpoint->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->getJson("/api/endpoints/{$endpoint->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/endpoints/{endpoint}
    // -------------------------------------------------------------------------

    public function test_update_modifies_endpoint_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'method' => 'GET',
            'auth_type' => AuthType::None,
        ]);

        $response = $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'method' => 'DELETE',
            'path' => '/api/items/{id}',
            'auth_type' => 'bearer',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.method', 'DELETE')
            ->assertJsonPath('data.path', '/api/items/{id}')
            ->assertJsonPath('data.auth_type', 'bearer');

        $this->assertDatabaseHas('endpoints', [
            'id' => $endpoint->id,
            'method' => 'DELETE',
            'path' => '/api/items/{id}',
            'auth_type' => 'bearer',
        ]);
    }

    public function test_update_sets_and_clears_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'name' => null]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['name' => 'Get Item'])
            ->assertStatus(200)
            ->assertJsonPath('data.name', 'Get Item');

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'name' => 'Get Item']);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['name' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.name', null);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'name' => null]);
    }

    public function test_update_can_null_out_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'description' => 'Old description.',
        ]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['description' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.description', null);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'description' => null]);
    }

    public function test_update_sets_auth_config(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'auth_type' => AuthType::None]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", [
                'auth_type' => 'bearer',
                'auth_config' => ['type' => 'bearer', 'tokenVariable' => 'my_token'],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.auth_type', 'bearer')
            ->assertJsonPath('data.auth_config.tokenVariable', 'my_token');
    }

    public function test_store_persists_path_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/v1/pos/cart/:cart/items',
            'auth_type' => 'none',
            'path_params' => ['cart' => '{{cartId}}'],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.path_params.cart', '{{cartId}}');
    }

    public function test_store_defaults_path_params_to_null(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.path_params', null);
    }

    public function test_store_normalizes_empty_path_param_value_to_empty_string(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users/:id',
            'auth_type' => 'none',
            'path_params' => ['id' => ''],
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.path_params.id', '');
    }

    public function test_store_rejects_non_array_path_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users/:id',
                'auth_type' => 'none',
                'path_params' => 'not-an-array',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['path_params']);
    }

    public function test_store_rejects_non_string_path_param_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users/:id',
                'auth_type' => 'none',
                'path_params' => ['id' => ['nested' => 'value']],
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['path_params.id']);
    }

    public function test_update_sets_path_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['path' => '/api/users/:id', 'path_params' => ['id' => '42']])
            ->assertStatus(200)
            ->assertJsonPath('data.path_params.id', '42');
    }

    public function test_update_rejects_non_array_path_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['path_params' => 'not-an-array'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['path_params']);
    }

    public function test_update_sets_query_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $params = [
            ['key' => 'sort', 'value' => 'name', 'enabled' => true],
        ];

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['query_params' => $params])
            ->assertStatus(200)
            ->assertJsonPath('data.query_params.0.key', 'sort')
            ->assertJsonPath('data.query_params.0.value', 'name')
            ->assertJsonPath('data.query_params.0.enabled', true);
    }

    public function test_update_clears_query_params(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'query_params' => [['key' => 'page', 'value' => '1', 'enabled' => true]],
        ]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['query_params' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.query_params', null);
    }

    public function test_update_sets_headers(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $headers = [
            ['key' => 'Accept', 'value' => 'application/vnd.myapi.v2+json', 'enabled' => true],
        ];

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['headers' => $headers])
            ->assertStatus(200)
            ->assertJsonPath('data.headers.0.key', 'Accept')
            ->assertJsonPath('data.headers.0.value', 'application/vnd.myapi.v2+json')
            ->assertJsonPath('data.headers.0.enabled', true);
    }

    public function test_update_sets_body_and_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", [
                'body' => 'name=Ada&role=admin',
                'body_mode' => 'urlencoded',
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.body', 'name=Ada&role=admin')
            ->assertJsonPath('data.body_mode', 'urlencoded');
    }

    public function test_update_clears_body_and_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'body' => '{"name":"Ada"}',
            'body_mode' => 'form',
        ]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['body' => null, 'body_mode' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.body', null)
            ->assertJsonPath('data.body_mode', null);
    }

    public function test_update_rejects_invalid_body_mode(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['body_mode' => 'not-a-real-mode'])
            ->assertStatus(422);
    }

    public function test_update_leaves_body_untouched_when_omitted(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'body' => '{"name":"Ada"}',
            'body_mode' => 'form',
        ]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['path' => '/api/users/updated'])
            ->assertStatus(200)
            ->assertJsonPath('data.body', '{"name":"Ada"}')
            ->assertJsonPath('data.body_mode', 'form');
    }

    public function test_update_clears_headers(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'headers' => [['key' => 'X-Tenant-Id', 'value' => 'acme', 'enabled' => true]],
        ]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['headers' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.headers', null);
    }

    public function test_update_normalizes_null_header_key_or_value_to_empty_string(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", [
                'headers' => [['key' => null, 'value' => null, 'enabled' => true]],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.headers.0.key', '')
            ->assertJsonPath('data.headers.0.value', '');
    }

    public function test_update_normalizes_null_query_param_key_or_value_to_empty_string(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", [
                'query_params' => [['key' => null, 'value' => null, 'enabled' => true]],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.query_params.0.key', '')
            ->assertJsonPath('data.query_params.0.value', '');
    }

    public function test_update_preserves_a_normal_blank_header_row_sent_as_empty_strings(): void
    {
        // Regression guard: a first backend-hardening attempt rejected `null` outright,
        // which also rejected this — an ordinary "just clicked Add Header, haven't typed
        // anything yet" row, because Laravel's global ConvertEmptyStringsToNull
        // middleware turns the '' this sends into null before validation ever sees it.
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", [
                'headers' => [['key' => '', 'value' => '', 'enabled' => true]],
            ])
            ->assertStatus(200)
            ->assertJsonPath('data.headers.0.key', '')
            ->assertJsonPath('data.headers.0.value', '');
    }

    public function test_update_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['method' => 'GET'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->putJson("/api/endpoints/{$endpoint->id}", ['method' => 'GET'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->putJson("/api/endpoints/{$endpoint->id}", ['method' => 'GET'])->assertStatus(401);
    }

    public function test_update_rejects_invalid_http_method(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['method' => 'INVALID'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method']);
    }

    public function test_update_rejects_invalid_auth_type(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['auth_type' => 'digest'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['auth_type']);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/endpoints/{endpoint}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_endpoint_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/endpoints/{$endpoint->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('endpoints', ['id' => $endpoint->id]);
    }

    public function test_destroy_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/endpoints/{$endpoint->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id]);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/endpoints/{$endpoint->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->deleteJson("/api/endpoints/{$endpoint->id}")->assertStatus(401);
    }

    public function test_destroy_cascades_from_project_deletion(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        Endpoint::factory()->count(3)->create(['project_id' => $project->id]);

        $this->assertDatabaseCount('endpoints', 3);

        $project->delete();

        $this->assertDatabaseCount('endpoints', 0);
    }

    // -------------------------------------------------------------------------
    // resource_id assignment
    // -------------------------------------------------------------------------

    public function test_store_with_resource_id_assigns_resource(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_type' => 'none',
            'resource_id' => $resource->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.resource_id', $resource->id);

        $this->assertDatabaseHas('endpoints', ['resource_id' => $resource->id]);
    }

    public function test_store_rejects_resource_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignResource = Resource::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users',
                'auth_type' => 'none',
                'resource_id' => $foreignResource->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
    }

    public function test_update_assigns_resource_to_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'resource_id' => null]);

        $response = $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'resource_id' => $resource->id,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.resource_id', $resource->id);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'resource_id' => $resource->id]);
    }

    public function test_update_can_clear_resource_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $resource = Resource::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'resource_id' => $resource->id]);

        $response = $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'resource_id' => null,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.resource_id', null);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'resource_id' => null]);
    }

    public function test_update_rejects_resource_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignResource = Resource::factory()->create(['project_id' => $otherProject->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['resource_id' => $foreignResource->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
    }

    // folder_id assignment

    public function test_store_with_folder_id_assigns_folder(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/items',
            'auth_type' => 'none',
            'folder_id' => $folder->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.folder_id', $folder->id);

        $this->assertDatabaseHas('endpoints', ['folder_id' => $folder->id]);
    }

    public function test_store_rejects_folder_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignFolder = Folder::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/items',
            'auth_type' => 'none',
            'folder_id' => $foreignFolder->id,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['folder_id']);
    }

    public function test_update_assigns_folder_to_endpoint(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'folder_id' => null]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['folder_id' => $folder->id])
            ->assertStatus(200)
            ->assertJsonPath('data.folder_id', $folder->id);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'folder_id' => $folder->id]);
    }

    public function test_update_can_clear_folder_id(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'folder_id' => $folder->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['folder_id' => null])
            ->assertStatus(200)
            ->assertJsonPath('data.folder_id', null);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'folder_id' => null]);
    }

    public function test_update_rejects_folder_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignFolder = Folder::factory()->create(['project_id' => $otherProject->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['folder_id' => $foreignFolder->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['folder_id']);
    }

    // -------------------------------------------------------------------------
    // PATCH order field — 4-tier coverage
    // -------------------------------------------------------------------------

    public function test_update_order_persists_new_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 0]);

        $this->actingAs($user)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['order' => 5])
            ->assertStatus(200)
            ->assertJsonPath('data.order', 5);

        $this->assertDatabaseHas('endpoints', ['id' => $endpoint->id, 'order' => 5]);
    }

    public function test_update_order_requires_authentication(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->patchJson("/api/endpoints/{$endpoint->id}", ['order' => 2])
            ->assertStatus(401);
    }

    public function test_update_order_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $otherProject = $this->createOwnedProject($other);
        $endpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['order' => 2])
            ->assertStatus(404);
    }

    public function test_update_order_rejects_negative_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->patchJson("/api/endpoints/{$endpoint->id}", ['order' => -1])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['order']);
    }
}
