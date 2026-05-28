<?php

namespace Tests\Feature;

use App\Enums\HttpMethod;
use App\Models\Endpoint;
use App\Models\Folder;
use App\Models\Project;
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
        $project = Project::factory()->create(['created_by' => $user->id]);
        Endpoint::factory()->count(3)->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        Endpoint::factory()->count(2)->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/endpoints");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'resource_id', 'method', 'path', 'name', 'description', 'auth_required', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_endpoints_newest_first(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);

        $older = Endpoint::factory()->create(['project_id' => $project->id, 'created_at' => now()->subMinutes(5)]);
        $newer = Endpoint::factory()->create(['project_id' => $project->id, 'created_at' => now()]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/endpoints");

        $response->assertJsonPath('data.0.id', $newer->id)
            ->assertJsonPath('data.1.id', $older->id);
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
        $project = Project::factory()->create(['created_by' => $user->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'POST',
            'path' => '/api/users',
            'description' => 'Create a new user.',
            'auth_required' => true,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.resource_id', null)
            ->assertJsonPath('data.method', 'POST')
            ->assertJsonPath('data.path', '/api/users')
            ->assertJsonPath('data.name', null)
            ->assertJsonPath('data.description', 'Create a new user.')
            ->assertJsonPath('data.auth_required', true)
            ->assertJsonStructure(['data' => ['id', 'project_id', 'resource_id', 'method', 'path', 'name', 'description', 'auth_required', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('endpoints', [
            'project_id' => $project->id,
            'method' => 'POST',
            'path' => '/api/users',
            'auth_required' => true,
        ]);
    }

    public function test_store_persists_name_field(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'name' => 'List Users',
            'auth_required' => false,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.name', 'List Users');

        $this->assertDatabaseHas('endpoints', ['path' => '/api/users', 'name' => 'List Users']);
    }

    public function test_store_creates_endpoint_without_description(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_required' => false,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.description', null)
            ->assertJsonPath('data.auth_required', false);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_required' => false,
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
        $project = Project::factory()->create(['created_by' => $user->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method', 'path', 'auth_required']);
    }

    public function test_store_rejects_invalid_http_method(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'INVALID',
                'path' => '/api/users',
                'auth_required' => true,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method']);
    }

    public function test_store_accepts_all_valid_http_methods(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);

        foreach (HttpMethod::cases() as $method) {
            $this->actingAs($user)
                ->postJson("/api/projects/{$project->id}/endpoints", [
                    'method' => $method->value,
                    'path' => '/api/test',
                    'auth_required' => false,
                ])
                ->assertStatus(201)
                ->assertJsonPath('data.method', $method->value);
        }
    }

    // -------------------------------------------------------------------------
    // GET /api/endpoints/{endpoint}
    // -------------------------------------------------------------------------

    public function test_show_returns_endpoint_for_owner(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'method' => 'GET',
            'path' => '/api/items',
            'description' => null,
            'auth_required' => false,
        ]);

        $response = $this->actingAs($user)->getJson("/api/endpoints/{$endpoint->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $endpoint->id)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.resource_id', null)
            ->assertJsonPath('data.method', 'GET')
            ->assertJsonPath('data.path', '/api/items')
            ->assertJsonPath('data.description', null)
            ->assertJsonPath('data.auth_required', false);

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
        $project = Project::factory()->create(['created_by' => $user->id]);
        $endpoint = Endpoint::factory()->create([
            'project_id' => $project->id,
            'method' => 'GET',
            'auth_required' => false,
        ]);

        $response = $this->actingAs($user)->putJson("/api/endpoints/{$endpoint->id}", [
            'method' => 'DELETE',
            'path' => '/api/items/{id}',
            'auth_required' => true,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.method', 'DELETE')
            ->assertJsonPath('data.path', '/api/items/{id}')
            ->assertJsonPath('data.auth_required', true);

        $this->assertDatabaseHas('endpoints', [
            'id' => $endpoint->id,
            'method' => 'DELETE',
            'path' => '/api/items/{id}',
            'auth_required' => true,
        ]);
    }

    public function test_update_sets_and_clears_name(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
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

    public function test_update_requires_authentication(): void
    {
        $endpoint = Endpoint::factory()->create();

        $this->putJson("/api/endpoints/{$endpoint->id}", ['method' => 'GET'])->assertStatus(401);
    }

    public function test_update_rejects_invalid_http_method(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['method' => 'INVALID'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method']);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/endpoints/{endpoint}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_endpoint_for_owner(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
        $resource = Resource::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/users',
            'auth_required' => false,
            'resource_id' => $resource->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.resource_id', $resource->id);

        $this->assertDatabaseHas('endpoints', ['resource_id' => $resource->id]);
    }

    public function test_store_rejects_resource_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignResource = Resource::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/endpoints", [
                'method' => 'GET',
                'path' => '/api/users',
                'auth_required' => false,
                'resource_id' => $foreignResource->id,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resource_id']);
    }

    public function test_update_assigns_resource_to_endpoint(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
        $folder = Folder::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/items',
            'auth_required' => false,
            'folder_id' => $folder->id,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.folder_id', $folder->id);

        $this->assertDatabaseHas('endpoints', ['folder_id' => $folder->id]);
    }

    public function test_store_rejects_folder_id_from_different_project(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignFolder = Folder::factory()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/endpoints", [
            'method' => 'GET',
            'path' => '/api/items',
            'auth_required' => false,
            'folder_id' => $foreignFolder->id,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['folder_id']);
    }

    public function test_update_assigns_folder_to_endpoint(): void
    {
        $user = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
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
        $project = Project::factory()->create(['created_by' => $user->id]);
        $otherProject = Project::factory()->create(['created_by' => $user->id]);
        $foreignFolder = Folder::factory()->create(['project_id' => $otherProject->id]);
        $endpoint = Endpoint::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/endpoints/{$endpoint->id}", ['folder_id' => $foreignFolder->id])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['folder_id']);
    }
}
