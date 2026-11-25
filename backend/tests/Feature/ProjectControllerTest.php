<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects
    // -------------------------------------------------------------------------

    public function test_index_returns_only_authenticated_users_projects(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();

        $this->createOwnedProject($user);
        $this->createOwnedProject($user);
        $this->createOwnedProject($other);
        $this->createOwnedProject($other);
        $this->createOwnedProject($other);

        $response = $this->actingAs($user)->getJson('/api/projects');

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data')
            ->assertJsonStructure([
                'data' => [['id', 'name', 'description', 'base_url', 'default_auth_type', 'my_role', 'member_count', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_includes_my_role_and_member_count(): void
    {
        $user = User::factory()->create();
        $this->createOwnedProject($user);

        $response = $this->actingAs($user)->getJson('/api/projects');

        $response->assertJsonPath('data.0.my_role', 'owner')
            ->assertJsonPath('data.0.member_count', 1);
    }

    public function test_index_gives_each_project_its_owners_name_not_the_viewers(): void
    {
        $owner = User::factory()->create(['name' => 'Sara Ali']);
        $member = User::factory()->create(['name' => 'Omar Nabil']);
        $shared = $this->createOwnedProject($owner, ['name' => 'Bookshop']);
        ProjectMember::factory()->backend()->create(['project_id' => $shared->id, 'user_id' => $member->id]);
        $own = $this->createOwnedProject($member, ['name' => 'Bookshop']);

        $response = $this->actingAs($member)->getJson('/api/projects')->assertStatus(200);

        $names = collect($response->json('data'))->pluck('owner_name', 'id');
        $this->assertSame('Sara Ali', $names[$shared->id]);
        $this->assertSame('Omar Nabil', $names[$own->id]);
    }

    public function test_index_returns_projects_newest_first(): void
    {
        $user = User::factory()->create();

        $older = $this->createOwnedProject($user, ['created_at' => now()->subMinutes(5)]);
        $newer = $this->createOwnedProject($user, ['created_at' => now()]);

        $response = $this->actingAs($user)->getJson('/api/projects');

        $response->assertStatus(200)
            ->assertJsonPath('data.0.id', $newer->id)
            ->assertJsonPath('data.1.id', $older->id);
    }

    public function test_index_requires_authentication(): void
    {
        $this->getJson('/api/projects')->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects
    // -------------------------------------------------------------------------

    public function test_store_creates_project_and_returns_201(): void
    {
        $user = User::factory()->create(['name' => 'Sara Ali']);

        $response = $this->actingAs($user)->postJson('/api/projects', [
            'name' => 'Acme API',
            'description' => 'Main workspace for Acme.',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.owner_name', 'Sara Ali')
            ->assertJsonPath('data.name', 'Acme API')
            ->assertJsonPath('data.description', 'Main workspace for Acme.')
            ->assertJsonPath('data.my_role', 'owner')
            ->assertJsonPath('data.member_count', 1)
            ->assertJsonStructure(['data' => ['id', 'name', 'description', 'base_url', 'default_auth_type', 'my_role', 'member_count', 'created_at', 'updated_at']]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('projects', ['name' => 'Acme API', 'created_by' => $user->id]);
        $this->assertDatabaseHas('project_members', ['user_id' => $user->id, 'role' => 'owner']);
    }

    public function test_store_seeds_default_headers_on_creation(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/projects', ['name' => 'Seeded Project']);

        $response->assertStatus(201);

        $projectId = $response->json('data.id');
        $this->assertDatabaseHas('project_default_headers', ['project_id' => $projectId, 'key' => 'Content-Type', 'value' => 'application/json']);
        $this->assertDatabaseHas('project_default_headers', ['project_id' => $projectId, 'key' => 'Accept', 'value' => 'application/json']);
    }

    public function test_store_seeds_development_and_production_environments_on_creation(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/projects', ['name' => 'Seeded Project']);

        $response->assertStatus(201);

        $projectId = $response->json('data.id');
        $this->assertDatabaseHas('environments', ['project_id' => $projectId, 'name' => 'development']);
        $this->assertDatabaseHas('environments', ['project_id' => $projectId, 'name' => 'production']);
    }

    public function test_store_accepts_base_url_and_default_auth_type(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/projects', [
            'name' => 'Auth Project',
            'base_url' => 'https://api.example.com',
            'default_auth_type' => 'bearer',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.base_url', 'https://api.example.com')
            ->assertJsonPath('data.default_auth_type', 'bearer');
    }

    public function test_store_starts_the_project_with_everything_else_and_its_default_login(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/projects', ['name' => 'Plain'])
            ->assertStatus(201)
            ->assertJsonPath('data.default_auth_type', 'none')
            ->assertJsonPath('data.default_auth_config', null);

        // ADR 039 §1, §10: the default area and its Default login hold what Default Auth held.
        $login = Project::findOrFail($response->json('data.id'))->defaultAuthLogin;
        $this->assertSame(['Default', 'Everything else', true, 'token'], [$login->name, $login->authArea->name, $login->authArea->is_default, $login->token_variable_key]);
    }

    public function test_store_accepts_oauth2_default_auth(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/projects', [
            'name' => 'OAuth2 Project',
            'default_auth_type' => 'oauth2',
            'default_auth_config' => ['grant_type' => 'client_credentials', 'token_url' => 'https://auth.test/token', 'client_id' => 'app'],
        ])
            ->assertStatus(201)
            ->assertJsonPath('data.default_auth_type', 'oauth2')
            ->assertJsonPath('data.default_auth_config.token_url', 'https://auth.test/token');
    }

    public function test_store_creates_project_without_description(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/projects', [
            'name' => 'Minimal Project',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.description', null);
    }

    public function test_store_requires_authentication(): void
    {
        $this->postJson('/api/projects', ['name' => 'X'])->assertStatus(401);
    }

    public function test_store_rejects_missing_name(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/projects', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_rejects_name_exceeding_max_length(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/projects', ['name' => str_repeat('a', 256)])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_store_rejects_non_string_name(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/projects', ['name' => ['array', 'value']])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}
    // -------------------------------------------------------------------------

    public function test_show_returns_project_for_owner(): void
    {
        $user = User::factory()->create(['name' => 'Sara Ali']);
        $project = $this->createOwnedProject($user, ['name' => 'My Project', 'description' => null]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $project->id)
            ->assertJsonPath('data.owner_name', 'Sara Ali')
            ->assertJsonPath('data.name', 'My Project')
            ->assertJsonPath('data.description', null)
            ->assertJsonPath('data.my_role', 'owner')
            ->assertJsonStructure(['data' => ['id', 'name', 'description', 'base_url', 'default_auth_type', 'my_role', 'member_count', 'created_at', 'updated_at']]);

        $this->assertNotNull($response->json('data.created_at'));
        $this->assertNotNull($response->json('data.updated_at'));
    }

    public function test_show_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/projects/{project}
    // -------------------------------------------------------------------------

    public function test_update_modifies_project_for_owner(): void
    {
        $user = User::factory()->create(['name' => 'Sara Ali']);
        $project = $this->createOwnedProject($user, ['name' => 'Old Name']);

        $response = $this->actingAs($user)->putJson("/api/projects/{$project->id}", [
            'name' => 'New Name',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.name', 'New Name')
            ->assertJsonPath('data.owner_name', 'Sara Ali');

        $this->assertDatabaseHas('projects', ['id' => $project->id, 'name' => 'New Name']);
    }

    public function test_update_accepts_oauth2_default_auth(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $config = [
            'grant_type' => 'client_credentials',
            'token_url' => '{{base}}/oauth/token',
            'client_id' => 'app-client',
            'client_secret' => '{{client_secret}}',
            'client_auth' => 'basic',
            'scope' => 'read write',
            'token_variable' => 'oauth2_access_token',
            'scheme' => 'Bearer',
        ];

        $this->actingAs($user)->putJson("/api/projects/{$project->id}", [
            'default_auth_type' => 'oauth2',
            'default_auth_config' => $config,
        ])
            ->assertStatus(200)
            ->assertJsonPath('data.default_auth_type', 'oauth2')
            ->assertJsonPath('data.default_auth_config', $config);

        $this->assertSame('oauth2', $project->fresh()->default_auth_type->value);
    }

    public function test_update_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->putJson("/api/projects/{$project->id}", ['name' => 'Hijack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->putJson("/api/projects/{$project->id}", ['name' => 'X'])->assertStatus(401);
    }

    public function test_update_rejects_empty_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->putJson("/api/projects/{$project->id}", ['name' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    public function test_update_can_null_out_description(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user, ['description' => 'Some existing description.']);

        $response = $this->actingAs($user)->putJson("/api/projects/{$project->id}", [
            'description' => null,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.description', null);

        $this->assertDatabaseHas('projects', ['id' => $project->id, 'description' => null]);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/projects/{project}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_project_for_owner(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->deleteJson("/api/projects/{$project->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('projects', ['id' => $project->id]);
    }

    public function test_destroy_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = $this->createOwnedProject($other);

        $this->actingAs($user)
            ->deleteJson("/api/projects/{$project->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('projects', ['id' => $project->id]);
    }

    public function test_destroy_returns_404_for_non_owner_member(): void
    {
        $owner = User::factory()->create();
        $member = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->backend()->create([
            'project_id' => $project->id,
            'user_id' => $member->id,
        ]);

        $this->actingAs($member)
            ->deleteJson("/api/projects/{$project->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('projects', ['id' => $project->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->deleteJson("/api/projects/{$project->id}")->assertStatus(401);
    }

    public function test_destroy_cascades_from_user_deletion(): void
    {
        $user = User::factory()->create();
        Project::factory()->count(2)->create(['created_by' => $user->id]);

        $this->assertDatabaseCount('projects', 2);

        $user->delete();

        $this->assertDatabaseCount('projects', 0);
    }
}
