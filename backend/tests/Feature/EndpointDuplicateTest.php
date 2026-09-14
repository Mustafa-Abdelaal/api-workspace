<?php

namespace Tests\Feature;

use App\Enums\AuthType;
use App\Enums\HttpMethod;
use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EndpointDuplicateTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // POST /api/endpoints/{endpoint}/duplicate
    // -------------------------------------------------------------------------

    public function test_duplicate_creates_copy_with_name_suffix(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'name' => 'Get Users',
            'method' => HttpMethod::GET,
            'path' => '/api/users',
            'description' => 'Lists all users',
            'auth_type' => AuthType::Bearer,
            'order' => 0,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'Get Users (copy)')
            ->assertJsonPath('data.method', 'GET')
            ->assertJsonPath('data.path', '/api/users')
            ->assertJsonPath('data.description', 'Lists all users')
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.auth_type', 'bearer');

        $this->assertDatabaseCount('endpoints', 2);
    }

    public function test_duplicate_copies_all_contract_links(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $folder = Folder::factory()->create(['project_id' => $project->id]);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'folder_id' => $folder->id,
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.folder_id', $folder->id);
    }

    public function test_duplicate_appends_to_end_of_order_in_same_folder(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Endpoint::factory()->create(['project_id' => $project->id, 'order' => 0, 'folder_id' => null]);
        $source = Endpoint::factory()->create(['project_id' => $project->id, 'order' => 1, 'folder_id' => null]);

        $response = $this->actingAs($user)
            ->postJson("/api/endpoints/{$source->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.order', 2);
    }

    public function test_duplicate_copies_query_params_headers_and_body(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'query_params' => [['key' => 'page', 'value' => '1', 'enabled' => true]],
            'headers' => [['key' => 'X-Tenant-Id', 'value' => 'acme', 'enabled' => true]],
            'path_params' => ['cart' => '42'],
            'body' => '{"name":"Ada"}',
            'body_mode' => 'form',
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonPath('data.query_params.0.key', 'page')
            ->assertJsonPath('data.headers.0.key', 'X-Tenant-Id')
            ->assertJsonPath('data.path_params.cart', '42')
            ->assertJsonPath('data.body', '{"name":"Ada"}')
            ->assertJsonPath('data.body_mode', 'form');
    }

    public function test_duplicate_returns_full_endpoint_resource_shape(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate");

        $response->assertStatus(201)
            ->assertJsonStructure([
                'data' => [
                    'id', 'project_id', 'folder_id', 'order',
                    'resource_id', 'request_schema_id',
                    'method', 'path', 'name', 'description',
                    'auth_type', 'auth_config',
                    'created_at', 'updated_at',
                ],
            ]);
    }

    public function test_duplicate_returns_404_for_another_users_endpoint(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(404);

        $this->assertDatabaseCount('endpoints', 1);
    }

    public function test_duplicate_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(404);

        $this->assertDatabaseCount('endpoints', 1);
    }

    public function test_duplicate_requires_authentication(): void
    {
        $project = Project::factory()->create();
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->postJson("/api/endpoints/{$endpoint->id}/duplicate")
            ->assertStatus(401);
    }
}
