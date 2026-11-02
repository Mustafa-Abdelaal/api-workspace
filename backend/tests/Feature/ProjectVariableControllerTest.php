<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\ProjectVariable;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectVariableControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // GET /api/projects/{project}/variables
    // -------------------------------------------------------------------------

    public function test_index_returns_variables_for_owned_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectVariable::factory()->count(3)->create(['project_id' => $project->id]);

        $other = User::factory()->create();
        $otherProject = Project::factory()->create(['created_by' => $other->id]);
        ProjectVariable::factory()->count(2)->create(['project_id' => $otherProject->id]);

        $response = $this->actingAs($user)->getJson("/api/projects/{$project->id}/variables");

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.project_id', $project->id)
            ->assertJsonStructure([
                'data' => [['id', 'project_id', 'key', 'value', 'created_at', 'updated_at']],
            ]);
    }

    public function test_index_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/variables")
            ->assertStatus(404);
    }

    public function test_index_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->getJson("/api/projects/{$project->id}/variables")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/variables
    // -------------------------------------------------------------------------

    public function test_store_creates_variable_and_returns_201(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/variables", [
            'key' => 'default_timeout',
            'value' => '30',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.project_id', $project->id)
            ->assertJsonPath('data.key', 'default_timeout')
            ->assertJsonPath('data.value', '30')
            ->assertJsonStructure(['data' => [
                'id', 'project_id', 'key', 'value', 'created_at', 'updated_at',
            ]]);

        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{26}$/i', $response->json('data.id'));
        $this->assertDatabaseHas('project_variables', [
            'project_id' => $project->id,
            'key' => 'default_timeout',
        ]);
    }

    public function test_store_allows_null_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/variables", [
            'key' => 'api_secret',
            'value' => null,
        ]);

        $response->assertStatus(201)->assertJsonPath('data.value', null);
    }

    public function test_store_rejects_duplicate_key_in_same_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectVariable::factory()->create(['project_id' => $project->id, 'key' => 'base_url']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://other.example.com',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_store_allows_same_key_in_different_projects(): void
    {
        $user = User::factory()->create();
        $projectA = $this->createOwnedProject($user);
        $projectB = $this->createOwnedProject($user);
        ProjectVariable::factory()->create(['project_id' => $projectA->id, 'key' => 'base_url']);

        $this->actingAs($user)
            ->postJson("/api/projects/{$projectB->id}/variables", [
                'key' => 'base_url',
                'value' => 'https://other.example.com',
            ])
            ->assertStatus(201);
    }

    public function test_store_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variables", ['key' => 'base_url', 'value' => 'x'])
            ->assertStatus(404);
    }

    public function test_store_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/variables", ['key' => 'k', 'value' => 'v'])
            ->assertStatus(401);
    }

    public function test_store_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);

        $this->actingAs($qa)
            ->postJson("/api/projects/{$project->id}/variables", ['key' => 'hack', 'value' => 'x'])
            ->assertStatus(404);
    }

    public function test_store_requires_key(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variables", ['value' => 'x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    // -------------------------------------------------------------------------
    // GET /api/project-variables/{variable}
    // -------------------------------------------------------------------------

    public function test_show_returns_owned_variable(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id, 'key' => 'timeout']);

        $this->actingAs($user)
            ->getJson("/api/project-variables/{$variable->id}")
            ->assertStatus(200)
            ->assertJsonPath('data.id', $variable->id)
            ->assertJsonPath('data.key', 'timeout');
    }

    public function test_show_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->getJson("/api/project-variables/{$variable->id}")
            ->assertStatus(404);
    }

    public function test_show_requires_authentication(): void
    {
        $variable = ProjectVariable::factory()->create();

        $this->getJson("/api/project-variables/{$variable->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // PUT /api/project-variables/{variable}
    // -------------------------------------------------------------------------

    public function test_update_changes_value(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $variable = ProjectVariable::factory()->create([
            'project_id' => $project->id,
            'key' => 'base_url',
            'value' => 'https://old.example.com',
        ]);

        $response = $this->actingAs($user)
            ->putJson("/api/project-variables/{$variable->id}", ['value' => 'https://new.example.com']);

        $response->assertStatus(200)->assertJsonPath('data.value', 'https://new.example.com');
        $this->assertDatabaseHas('project_variables', ['id' => $variable->id, 'value' => 'https://new.example.com']);
    }

    public function test_update_rejects_duplicate_key_in_same_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        ProjectVariable::factory()->create(['project_id' => $project->id, 'key' => 'existing_key']);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id, 'key' => 'other_key']);

        $this->actingAs($user)
            ->putJson("/api/project-variables/{$variable->id}", ['key' => 'existing_key'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['key']);
    }

    public function test_update_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->putJson("/api/project-variables/{$variable->id}", ['value' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_returns_404_for_frontend_role(): void
    {
        $owner = User::factory()->create();
        $frontend = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->frontend()->create(['project_id' => $project->id, 'user_id' => $frontend->id]);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($frontend)
            ->putJson("/api/project-variables/{$variable->id}", ['value' => 'hack'])
            ->assertStatus(404);
    }

    public function test_update_requires_authentication(): void
    {
        $variable = ProjectVariable::factory()->create();

        $this->putJson("/api/project-variables/{$variable->id}", ['value' => 'x'])->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // DELETE /api/project-variables/{variable}
    // -------------------------------------------------------------------------

    public function test_destroy_deletes_variable_and_returns_204(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/project-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('project_variables', ['id' => $variable->id]);
    }

    public function test_destroy_does_not_delete_parent_project(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/project-variables/{$variable->id}")
            ->assertStatus(204);

        $this->assertDatabaseHas('projects', ['id' => $project->id]);
    }

    public function test_destroy_returns_404_for_another_users_variable(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)
            ->deleteJson("/api/project-variables/{$variable->id}")
            ->assertStatus(404);
    }

    public function test_destroy_returns_404_for_qa_role(): void
    {
        $owner = User::factory()->create();
        $qa = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $qa->id]);
        $variable = ProjectVariable::factory()->create(['project_id' => $project->id]);

        $this->actingAs($qa)
            ->deleteJson("/api/project-variables/{$variable->id}")
            ->assertStatus(404);

        $this->assertDatabaseHas('project_variables', ['id' => $variable->id]);
    }

    public function test_destroy_requires_authentication(): void
    {
        $variable = ProjectVariable::factory()->create();

        $this->deleteJson("/api/project-variables/{$variable->id}")->assertStatus(401);
    }

    // -------------------------------------------------------------------------
    // Secret switch (VAR-SECRET-FLAG)
    // -------------------------------------------------------------------------

    public function test_secret_flag_is_null_by_default_stored_when_sent_and_updatable(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variables", ['key' => 'keyword', 'value' => 'x'])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', null);

        $id = $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variables", ['key' => 'pin', 'value' => '1', 'is_secret' => true])
            ->assertStatus(201)
            ->assertJsonPath('data.is_secret', true)
            ->json('data.id');
        $this->assertDatabaseHas('project_variables', ['id' => $id, 'is_secret' => true]);

        $this->actingAs($user)
            ->putJson("/api/project-variables/{$id}", ['is_secret' => false])
            ->assertStatus(200)
            ->assertJsonPath('data.is_secret', false);
        $this->assertDatabaseHas('project_variables', ['id' => $id, 'is_secret' => false, 'value' => '1']);
    }

    public function test_secret_flag_must_be_a_boolean(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/variables", ['key' => 'pin', 'is_secret' => 'maybe'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['is_secret']);
    }
}
