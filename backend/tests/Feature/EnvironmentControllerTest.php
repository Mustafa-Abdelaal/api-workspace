<?php

namespace Tests\Feature;

use App\Models\Environment;
use App\Models\EnvironmentSelection;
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

    public function test_activate_selects_environment_for_the_caller(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $response = $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/activate");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $environment->id)
            ->assertJsonPath('data.is_active', true);
        $this->assertDatabaseHas('environment_selections', [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => $environment->id,
        ]);
    }

    public function test_activate_replaces_the_callers_previous_selection(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $previous = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Staging']);
        $target = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Production']);
        $this->select($previous, $user);

        $this->actingAs($user)
            ->postJson("/api/environments/{$target->id}/activate")
            ->assertStatus(200);

        $this->assertSame(1, EnvironmentSelection::query()->where('project_id', $project->id)->where('user_id', $user->id)->count());
        $this->assertDatabaseHas('environment_selections', ['user_id' => $user->id, 'environment_id' => $target->id]);

        $this->actingAs($user)
            ->getJson("/api/projects/{$project->id}/environments")
            ->assertStatus(200)
            ->assertJsonPath('data.0.name', 'Production')
            ->assertJsonPath('data.0.is_active', true)
            ->assertJsonPath('data.1.name', 'Staging')
            ->assertJsonPath('data.1.is_active', false);
    }

    public function test_activate_by_one_member_does_not_change_another_members_selection(): void
    {
        $owner = User::factory()->create();
        $teammate = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);
        $staging = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Staging']);
        $production = Environment::factory()->create(['project_id' => $project->id, 'name' => 'Production']);
        $this->select($staging, $owner);
        $this->select($staging, $teammate);

        $this->actingAs($teammate)
            ->postJson("/api/environments/{$production->id}/activate")
            ->assertStatus(200)
            ->assertJsonPath('data.is_active', true);

        $this->assertDatabaseHas('environment_selections', ['user_id' => $owner->id, 'environment_id' => $staging->id]);
        $this->assertDatabaseHas('environment_selections', ['user_id' => $teammate->id, 'environment_id' => $production->id]);

        // Each member reads their own selection as `is_active`, on the list and on one environment.
        $this->actingAs($owner)
            ->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('data.0.name', 'Production')
            ->assertJsonPath('data.0.is_active', false)
            ->assertJsonPath('data.1.name', 'Staging')
            ->assertJsonPath('data.1.is_active', true);
        $this->actingAs($owner)
            ->getJson("/api/environments/{$production->id}")
            ->assertJsonPath('data.is_active', false);
        $this->actingAs($teammate)
            ->getJson("/api/environments/{$production->id}")
            ->assertJsonPath('data.is_active', true);
    }

    public function test_activate_does_not_affect_the_callers_selection_in_other_projects(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $otherProject = $this->createOwnedProject($user);

        $env = Environment::factory()->create(['project_id' => $project->id]);
        $otherEnv = Environment::factory()->create(['project_id' => $otherProject->id]);
        $this->select($otherEnv, $user);

        $this->actingAs($user)
            ->postJson("/api/environments/{$env->id}/activate")
            ->assertStatus(200);

        $this->assertDatabaseHas('environment_selections', ['project_id' => $otherProject->id, 'user_id' => $user->id, 'environment_id' => $otherEnv->id]);
        $this->assertDatabaseHas('environment_selections', ['project_id' => $project->id, 'user_id' => $user->id, 'environment_id' => $env->id]);
    }

    public function test_activate_is_idempotent_when_already_selected(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $this->select($environment, $user);

        $this->actingAs($user)
            ->postJson("/api/environments/{$environment->id}/activate")
            ->assertStatus(200)
            ->assertJsonPath('data.is_active', true);

        $this->assertSame(1, EnvironmentSelection::query()->where('user_id', $user->id)->count());
    }

    /** The endpoint takes no input, so there is nothing to reject with 422: a body naming another
     *  member is ignored and the selection is still the caller's own. */
    public function test_activate_ignores_a_body_naming_another_member(): void
    {
        $owner = User::factory()->create();
        $teammate = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($owner)
            ->postJson("/api/environments/{$environment->id}/activate", ['user_id' => $teammate->id])
            ->assertStatus(200);

        $this->assertDatabaseHas('environment_selections', ['user_id' => $owner->id, 'environment_id' => $environment->id]);
        $this->assertDatabaseMissing('environment_selections', ['user_id' => $teammate->id]);
    }

    public function test_deleting_the_selected_environment_removes_the_selection(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $this->select($environment, $user);

        $this->actingAs($user)
            ->deleteJson("/api/environments/{$environment->id}")
            ->assertStatus(204);

        $this->assertDatabaseMissing('environment_selections', ['environment_id' => $environment->id]);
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

        $this->assertDatabaseCount('environment_selections', 0);
    }

    public function test_activate_requires_authentication(): void
    {
        $environment = Environment::factory()->create();

        $this->postJson("/api/environments/{$environment->id}/activate")->assertStatus(401);

        $this->assertDatabaseCount('environment_selections', 0);
    }

    // -------------------------------------------------------------------------
    // POST /api/projects/{project}/environments/deselect ("No Environment" as a selection)
    // -------------------------------------------------------------------------

    public function test_deselect_stores_an_explicit_none_selection_for_the_caller(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $this->select($environment, $user);

        $response = $this->actingAs($user)->postJson("/api/projects/{$project->id}/environments/deselect");

        $response->assertStatus(200)
            ->assertJsonPath('meta.no_environment_selected', true)
            ->assertJsonPath('data.0.is_active', false);
        $this->assertDatabaseHas('environment_selections', [
            'project_id' => $project->id,
            'user_id' => $user->id,
            'environment_id' => null,
        ]);
        $this->assertDatabaseCount('environment_selections', 1);
    }

    public function test_deselect_is_reported_by_the_environment_list(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('meta.no_environment_selected', false);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/environments/deselect")->assertStatus(200);

        $this->actingAs($user)->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('meta.no_environment_selected', true);
    }

    public function test_deselect_leaves_another_members_selection_untouched(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $teammate = User::factory()->create();
        ProjectMember::factory()->qa()->create(['project_id' => $project->id, 'user_id' => $teammate->id]);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $this->select($environment, $owner);
        $this->select($environment, $teammate);

        $this->actingAs($teammate)->postJson("/api/projects/{$project->id}/environments/deselect")->assertStatus(200);

        $this->assertDatabaseHas('environment_selections', ['user_id' => $owner->id, 'environment_id' => $environment->id]);
        $this->assertDatabaseHas('environment_selections', ['user_id' => $teammate->id, 'environment_id' => null]);
        $this->actingAs($owner)->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('meta.no_environment_selected', false)
            ->assertJsonPath('data.0.is_active', true);
    }

    public function test_activate_after_deselect_replaces_the_none_selection(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->postJson("/api/projects/{$project->id}/environments/deselect")->assertStatus(200);
        $this->actingAs($user)->postJson("/api/environments/{$environment->id}/activate")->assertStatus(200);

        $this->assertDatabaseCount('environment_selections', 1);
        $this->assertDatabaseHas('environment_selections', ['user_id' => $user->id, 'environment_id' => $environment->id]);
        $this->actingAs($user)->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('meta.no_environment_selected', false);
    }

    public function test_a_project_without_a_selection_row_is_not_none(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        Environment::factory()->create(['project_id' => $project->id]);

        $this->actingAs($user)->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('meta.no_environment_selected', false);
        $this->assertDatabaseCount('environment_selections', 0);
    }

    public function test_deleting_the_selected_environment_falls_back_to_never_chose(): void
    {
        $user = User::factory()->create();
        $project = $this->createOwnedProject($user);
        $environment = Environment::factory()->create(['project_id' => $project->id]);
        $this->select($environment, $user);
        $this->actingAs($user)->deleteJson("/api/environments/{$environment->id}")->assertStatus(204);

        $this->actingAs($user)->getJson("/api/projects/{$project->id}/environments")
            ->assertJsonPath('meta.no_environment_selected', false);
    }

    public function test_deselect_returns_404_for_another_users_project(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $project = Project::factory()->create(['created_by' => $other->id]);

        $this->actingAs($user)
            ->postJson("/api/projects/{$project->id}/environments/deselect")
            ->assertStatus(404);

        $this->assertDatabaseCount('environment_selections', 0);
    }

    public function test_deselect_requires_authentication(): void
    {
        $project = Project::factory()->create();

        $this->postJson("/api/projects/{$project->id}/environments/deselect")->assertStatus(401);

        $this->assertDatabaseCount('environment_selections', 0);
    }

    private function select(Environment $environment, User $user): void
    {
        EnvironmentSelection::query()->create([
            'project_id' => $environment->project_id,
            'user_id' => $user->id,
            'environment_id' => $environment->id,
        ]);
    }
}
