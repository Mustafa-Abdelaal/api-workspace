<?php

namespace Tests\Feature;

use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EnvironmentControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/environments
    // -------------------------------------------------------------------------

    public function test_index_returns_environments_for_owned_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Environment::factory()->count(3)->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        Environment::factory()->count(2)->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/environments");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.project_id', $project->id)
            ->assertJsonStructure([
                'data' => [[
                    'id', 'project_id', 'name', 'is_active', 'created_at', 'updated_at',
                ]],
            ]);
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/environments")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/environments")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/environments
    // -------------------------------------------------------------------------

    public function test_store_creates_environment_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/environments", [
            'name' => 'Staging',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.name', 'Staging')
            ->assertJsonPath('data.is_active', false)
            ->assertJsonStructure(['data' => [
                'id', 'project_id', 'name', 'is_active', 'created_at', 'updated_at',
            ]]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('environments', ['project_id' => $project->id, 'name' => 'Staging']);
    }

    public function test_store_defaults_is_active_to_false(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'Local']);

        $response->assertStatus(201)->assertJsonPath('data.is_active', false);
    }

    public function test_store_seeds_variable_keys_from_sibling_environments_with_empty_values(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $dev = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Development']);
        EnvironmentVariable::factory()->create(['environment_id' => $dev->id, 'key' => 'baseUrl', 'value' => 'https://dev.example.com']);
        EnvironmentVariable::factory()->create(['environment_id' => $dev->id, 'key' => 'token', 'value' => 'secret']);

        $response = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'Staging']);

        $response->assertStatus(201);
        $newEnvironmentId = $response->json('data.id');

        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $newEnvironmentId,
            'key' => 'baseUrl',
            'value' => null,
        ]);
        $this->assertDatabaseHas('environment_variables', [
            'environment_id' => $newEnvironmentId,
            'key' => 'token',
            'value' => null,
        ]);
    }

    public function test_store_does_not_duplicate_keys_shared_across_multiple_siblings(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $dev = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Development']);
        $prod = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Production']);
        EnvironmentVariable::factory()->create(['environment_id' => $dev->id, 'key' => 'baseUrl', 'value' => 'https://dev.example.com']);
        EnvironmentVariable::factory()->create(['environment_id' => $prod->id, 'key' => 'baseUrl', 'value' => 'https://prod.example.com']);

        $response = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'Staging']);

        $newEnvironmentId = $response->json('data.id');

        $this->assertEquals(1, EnvironmentVariable::query()
            ->where('environment_id', $newEnvironmentId)
            ->where('key', 'baseUrl')
            ->count());
    }

    public function test_store_creates_no_variables_when_project_has_no_existing_ones(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Environment::factory()->create(['project_id' => $project->id, 'name' => 'Development']);

        $response = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'Staging']);

        $newEnvironmentId = $response->json('data.id');

        $this->assertEquals(0, EnvironmentVariable::query()
            ->where('environment_id', $newEnvironmentId)
            ->count());
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'Staging'])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/environments", ['name' => 'Local'])
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/environments", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_store_requires_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // GET /api/environments/{environment}
    // -------------------------------------------------------------------------

    public function test_show_returns_owned_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Production']);

        $this->actingAs($user)
            ->getJson("/api/environments/{$environment->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $environment->id)
            ->assertJsonPath('data.name', 'Production');
    }

    public function test_show_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/environments/{$environment->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->getJson("/api/environments/{$environment->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/environments/{environment}
    // -------------------------------------------------------------------------

    public function test_update_renames_environment(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Old Name']);

        $response = $this->actingAs($user)
            ->putJson("/api/environments/{$environment->id}", ['name' => 'New Name']);

        $response->assertStatus(200)->assertJsonPath('data.name', 'New Name');
        $this->assertDatabaseHas('environments', ['id' => $environment->id, 'name' => 'New Name']);
    }

    public function test_update_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/environments/{$environment->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->putJson("/api/environments/{$environment->id}", ['name' => 'Hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->putJson("/api/environments/{$environment->id}", ['name' => 'X'])->assertStatus(401);
    }

    public function test_update_rejects_empty_name(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/environments/{$environment->id}", ['name' => ''])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name']);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/environments/{environment}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_environment_and_returns_204(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/environments/{$environment->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('environments', ['id' => $environment->id]);
    }

    public function test_destroy_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/environments/{$environment->id}")
            ->assertStatus(404);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/environments/{$environment->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('environments', ['id' => $environment->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->deleteJson("/api/environments/{$environment->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/environments/{environment}/activate
    // -------------------------------------------------------------------------

    public function test_activate_sets_environment_to_active(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id, 'is_active' => false]);

        $response = $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/activate");

        $response->assertStatus(200)->assertJsonPath('data.is_active', true);
        $this->assertDatabaseHas('environments', ['id' => $environment->id, 'is_active' => true]);
    }

    public function test_activate_deactivates_all_sibling_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $active = Environment::factory()->active()->create(['project_id' => $project->id]);
        $target = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$target->id}/activate")
            ->assertStatus(200);

        $this->assertDatabaseHas('environments', ['id' => $active->id, 'is_active' => false]);
        $this->assertDatabaseHas('environments', ['id' => $target->id, 'is_active' => true]);
    }

    public function test_activate_does_not_affect_other_projects_environments(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = $this->createOwnedProject($user);

        $env = Environment::factory()->create(['project_id' => $project->id]);
        $otherEnv = Environment::factory()->active()->create(['project_id' => $otherProject->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$env->id}/activate")
            ->assertStatus(200);

        $this->assertDatabaseHas('environments', ['id' => $otherEnv->id, 'is_active' => true]);
    }

    public function test_activate_is_idempotent_when_already_active(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->active()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/activate")
            ->assertStatus(200)
            ->assertJsonPath('data.is_active', true);

        $this->assertDatabaseHas('environments', ['id' => $environment->id, 'is_active' => true]);
    }

    public function test_activate_returns_404_for_another_users_environment(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/activate")
            ->assertStatus(404);
    }

    public function test_activate_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->postJson("/api/environments/{$environment->id}/activate")->assertStatus(401);
    }
}
